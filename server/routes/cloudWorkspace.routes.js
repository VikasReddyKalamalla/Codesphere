const express = require('express');
const router = express.Router();
const WorkspaceCloud = require('../models/WorkspaceCloud');
const path = require('path');
const { protect } = require('../middlewares/auth.middleware');

router.use(protect);

const assertCloudWorkspaceOwner = async (workspaceId, user) => {
  const ws = await safeDbQuery(WorkspaceCloud.findById(workspaceId), null);
  if (!ws) return { found: false, ws: null };
  const isOwner = String(ws.studentId) === String(user._id);
  const isAdmin = user.role === 'admin';
  if (!isOwner && !isAdmin) {
    const err = new Error('Not authorized to access this cloud workspace');
    err.statusCode = 403;
    throw err;
  }
  return { found: true, ws };
};
const loadService = (relPath) => {
  const candidates = [
    path.resolve(__dirname, '../services/workspace-service/src/services', relPath),
    path.resolve(__dirname, '../../services/workspace-service/src/services', relPath),
    path.resolve('/services/workspace-service/src/services', relPath),
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch (e) {
      if (e.code !== 'MODULE_NOT_FOUND') throw e;
    }
  }
  return require(candidates[0]);
};

const containerManager = loadService('containerManager');
const templateService = loadService('templateService');
const snapshotService = loadService('snapshotService');
const gitService = loadService('gitService');
const envManager = loadService('envManager');
const telemetryService = loadService('telemetryService');
const extensionMarketplaceService = loadService('extensionMarketplaceService');
const aiTutorEngine = loadService('aiTutorContextEngine');
const analyticsTracker = loadService('analyticsTracker');
const eventBus = loadService('workspaceEventBus');
const workspaceAgent = loadService('workspaceAgent');


/**
 * Fast DB Query Helper to prevent Mongoose buffering timeouts when offline
 */
async function safeDbQuery(dbPromise, fallbackValue = null, timeoutMs = 1000) {
  try {
    return await Promise.race([
      dbPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('db_timeout')), timeoutMs))
    ]);
  } catch (e) {
    return fallbackValue;
  }
}

/**
 * POST /api/cloud-workspace/create
 */
router.post('/create', async (req, res) => {
  try {
    const studentId = req.user._id;
    const { workspaceId: requestedId, title, language = 'javascript', templateType = 'node_express', plan = 'free', mode = 'learning', lessonId = null, courseId = null } = req.body;
    
    const wsTitle = title || `${templateType.toUpperCase().replace('_', ' ')} Workspace`;
    const storagePath = path.join('workspaces', String(studentId), `ws_${Date.now()}`);

    let workspaceDoc = null;
    if (requestedId && /^[0-9a-fA-F]{24}$/.test(String(requestedId))) {
      workspaceDoc = await safeDbQuery(
        WorkspaceCloud.findOne({ _id: requestedId, studentId }),
        null
      );
    }

    if (!workspaceDoc) {
      workspaceDoc = await safeDbQuery(
        WorkspaceCloud.create({
          studentId,
          courseId,
          lessonId,
          title: wsTitle,
          language,
          templateType,
          plan,
          mode,
          status: 'provisioning',
          storagePath
        }),
        null
      );
    }

    if (!workspaceDoc) {
      workspaceDoc = {
        _id: `ws_${Date.now()}`,
        studentId,
        courseId,
        lessonId,
        title: wsTitle,
        language,
        templateType,
        plan,
        mode,
        status: 'provisioning',
        storagePath,
        save: async () => workspaceDoc
      };
    }

    const workspaceId = workspaceDoc._id.toString();

    templateService.copyTemplateFiles(studentId, workspaceId, templateType);

    const wsInfo = await containerManager.createOrStartWorkspaceContainer(studentId, workspaceId, language, plan);
    workspaceAgent.startAgentForWorkspace(workspaceId, wsInfo.containerName);

    workspaceDoc.status = 'running';
    workspaceDoc.containerId = wsInfo.containerName;
    workspaceDoc.port = wsInfo.port;
    if (typeof workspaceDoc.save === 'function') await safeDbQuery(workspaceDoc.save(), null, 500);

    eventBus.emit('workspace.created', { workspaceId, studentId });

    return res.status(200).json({
      success: true,
      data: {
        workspace: workspaceDoc,
        runtime: wsInfo,
        proxyUrl: `/workspace-proxy/${workspaceId}/`
      }
    });
  } catch (err) {
    console.error('[CloudWorkspaceRoute] Create error:', err?.message || String(err));
    return res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/cloud-workspace/student-workspaces
 */
router.get('/student-workspaces', async (req, res) => {
  try {
    const studentId = req.user._id;
    const workspaces = await safeDbQuery(
      WorkspaceCloud.find({ studentId }).sort({ updatedAt: -1 }),
      []
    );

    return res.status(200).json({
      success: true,
      count: workspaces.length,
      data: workspaces
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/cloud-workspace/:workspaceId/mode
 */
router.post('/:workspaceId/mode', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { mode, timerMinutes = 60 } = req.body;
    const { found } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const expiresAt = mode === 'exam' ? new Date(Date.now() + timerMinutes * 60 * 1000) : null;

    const workspaceDoc = await safeDbQuery(
      WorkspaceCloud.findByIdAndUpdate(
        workspaceId,
        {
          mode,
          'examConfig.timerMinutes': timerMinutes,
          'examConfig.expiresAt': expiresAt
        },
        { new: true }
      ),
      null
    );

    return res.status(200).json({ success: true, data: workspaceDoc });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/cloud-workspace/:workspaceId/analytics
 */
router.get('/:workspaceId/analytics', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { found, ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    return res.status(200).json({
      success: true,
      data: workspaceDoc.analytics || {
        compileCount: 0,
        runtimeErrors: 0,
        timeSpentSeconds: 0,
        filesCreatedCount: 0,
        hintsUsedCount: 0,
        aiMessagesCount: 0,
        testPassRate: 0
      }
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/cloud-workspace/:workspaceId/ai-tutor (and /ai-chat alias)
 */
const handleAiTutor = async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { prompt, action, codeSnippet, errorLog, lessonTitle, lessonObjectives } = req.body;

    const { ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user).catch(() => ({ ws: null }));
    const studentMode = workspaceDoc?.mode || 'learning';

    const tutorContext = aiTutorEngine.assembleTutorContext({
      lessonTitle: lessonTitle || workspaceDoc?.title,
      lessonObjectives,
      codeSnippet,
      errorLog,
      studentMode
    });

    const aiMessage = aiTutorEngine.generateTutorResponse({ prompt, action, context: tutorContext });

    if (studentMode === 'learning') {
      analyticsTracker.trackWorkspaceEvent(workspaceId, 'ai_message');
    }

    return res.status(200).json({ success: true, data: aiMessage });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};
router.post('/:workspaceId/ai-tutor', handleAiTutor);
router.post('/:workspaceId/ai-chat', handleAiTutor);

/**
 * POST /api/cloud-workspace/:workspaceId/annotation
 */
router.post('/:workspaceId/annotation', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    if (req.user.role !== 'instructor' && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only instructors or admins can add annotations' });
    }
    const { file, line, comment, instructorName = req.user.fullName || 'Instructor' } = req.body;

    const workspaceDoc = await safeDbQuery(
      WorkspaceCloud.findByIdAndUpdate(
        workspaceId,
        {
          $push: {
            instructorAnnotations: { file, line, comment, instructorName, createdAt: new Date() }
          }
        },
        { new: true }
      ),
      null
    );
    if (!workspaceDoc) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    return res.status(200).json({ success: true, data: workspaceDoc.instructorAnnotations || [] });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/cloud-workspace/:workspaceId/telemetry
 */
router.get('/:workspaceId/telemetry', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { found } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const runtime = containerManager.getWorkspaceStatus(workspaceId);
    const telemetry = await telemetryService.getContainerTelemetry(runtime?.containerName);

    return res.status(200).json({ success: true, data: telemetry });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/cloud-workspace/:workspaceId/ports
 */
router.get('/:workspaceId/ports', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { found } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const labeledPorts = await containerManager.scanExposedPreviewPortsWithLabels(workspaceId);

    return res.status(200).json({
      success: true,
      data: { workspaceId, ports: labeledPorts }
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * GET & POST /api/cloud-workspace/:workspaceId/env
 */
router.get('/:workspaceId/env', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { found, ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const envVars = envManager.readEnvFile(workspaceDoc.studentId, workspaceId);
    return res.status(200).json({ success: true, data: envVars });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

router.post('/:workspaceId/env', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { envVars = [] } = req.body;
    const { found, ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const result = envManager.syncEnvFile(workspaceDoc.studentId, workspaceId, envVars);
    workspaceDoc.environmentVars = envVars;
    await safeDbQuery(workspaceDoc.save(), null, 500);

    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/cloud-workspace/marketplace/extensions
 */
router.get('/marketplace/extensions', (req, res) => {
  const approved = extensionMarketplaceService.getApprovedExtensions();
  return res.status(200).json({ success: true, data: approved });
});

/**
 * POST /api/cloud-workspace/:workspaceId/auto-heal
 */
router.post('/:workspaceId/auto-heal', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { found, ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const wsInfo = await containerManager.autoHealWorkspaceContainer(
      workspaceDoc.studentId,
      workspaceId,
      workspaceDoc.language || 'javascript',
      workspaceDoc.plan || 'free'
    );
    return res.status(200).json({ success: true, data: wsInfo });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/cloud-workspace/:workspaceId
 */
router.get('/:workspaceId', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { found, ws: workspace } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) {
      return res.status(404).json({ success: false, message: 'Cloud workspace not found' });
    }

    const runtime = containerManager.getWorkspaceStatus(workspaceId);

    return res.status(200).json({
      success: true,
      data: {
        workspace,
        runtime,
        proxyUrl: `/workspace-proxy/${workspaceId}/`
      }
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * DELETE /api/cloud-workspace/:workspaceId
 */
router.delete('/:workspaceId', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { found, ws } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    await containerManager.stopWorkspaceContainer(workspaceId).catch(() => {});
    await WorkspaceCloud.findByIdAndDelete(ws._id);

    return res.status(200).json({ success: true, message: 'Cloud workspace deleted' });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/cloud-workspace/start
 */
router.post('/start', async (req, res) => {
  try {
    const { workspaceId } = req.body;
    if (!workspaceId) return res.status(400).json({ success: false, message: 'workspaceId is required' });

    const { found, ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const wsInfo = await containerManager.createOrStartWorkspaceContainer(
      workspaceDoc.studentId,
      workspaceId,
      workspaceDoc.language || 'javascript',
      workspaceDoc.plan || 'free'
    );

    workspaceDoc.status = 'running';
    workspaceDoc.port = wsInfo.port;
    workspaceDoc.lastOpened = new Date();
    await safeDbQuery(workspaceDoc.save(), null, 500);

    return res.status(200).json({
      success: true,
      data: {
        runtime: wsInfo,
        proxyUrl: `/workspace-proxy/${workspaceId}/`
      }
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/cloud-workspace/stop
 */
router.post('/stop', async (req, res) => {
  try {
    const { workspaceId } = req.body;
    if (!workspaceId) return res.status(400).json({ success: false, message: 'workspaceId is required' });

    const { found } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const result = await containerManager.stopWorkspaceContainer(workspaceId);
    await safeDbQuery(WorkspaceCloud.findByIdAndUpdate(workspaceId, { status: 'stopped' }), null);

    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/cloud-workspace/:workspaceId/snapshot
 */
router.post('/:workspaceId/snapshot', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { title = 'Checkpoint' } = req.body;
    const { found, ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const snap = await snapshotService.saveSnapshot(workspaceDoc.studentId, workspaceId, title);
    workspaceDoc.snapshots.push(snap);
    await safeDbQuery(workspaceDoc.save(), null, 500);

    return res.status(200).json({ success: true, data: snap });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/cloud-workspace/:workspaceId/restore-snapshot
 */
router.post('/:workspaceId/restore-snapshot', async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { snapshotId } = req.body;
    const { found, ws: workspaceDoc } = await assertCloudWorkspaceOwner(workspaceId, req.user);
    if (!found) return res.status(404).json({ success: false, message: 'Cloud workspace not found' });

    const result = await snapshotService.restoreSnapshot(workspaceDoc.studentId, workspaceId, snapshotId);

    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

module.exports = router;
