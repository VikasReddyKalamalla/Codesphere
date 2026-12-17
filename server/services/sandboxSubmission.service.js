const SandboxSubmission = require('../models/SandboxSubmission');
const SandboxProject    = require('../models/SandboxProject');
const { getPagination }  = require('../utils/pagination');

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

// ─── SUBMIT PROJECT ───────────────────────────────────────────────────────────
const submitProject = async (projectId, body, userId) => {
  const { submissionType, githubUrl, zipFileUrl, liveDemoUrl, codeLanguage, codeContent, notes } = body;

  const project = await SandboxProject.findById(projectId);
  if (!project) throw createError('Sandbox project not found', 404);

  // Validate submission type and URL/code
  if (submissionType === 'github' && !githubUrl) {
    throw createError('GitHub URL is required for GitHub submissions', 400);
  }
  if (submissionType === 'zip' && !zipFileUrl) {
    throw createError('ZIP file URL is required for ZIP submissions', 400);
  }
  if (submissionType === 'live_demo' && !liveDemoUrl) {
    throw createError('Live demo URL is required for live demo submissions', 400);
  }
  if (submissionType === 'code' && !codeContent) {
    throw createError('Code content is required for code submissions', 400);
  }

  // Check for existing submission
  let submission = await SandboxSubmission.findOne({ projectId, userId });

  if (submission) {
    // Update existing submission
    submission.submissionType = submissionType;
    submission.githubUrl      = githubUrl || '';
    submission.zipFileUrl     = zipFileUrl || '';
    submission.liveDemoUrl    = liveDemoUrl || '';
    submission.codeLanguage   = codeLanguage || '';
    submission.codeContent    = codeContent || '';
    submission.notes          = notes || '';
    submission.status         = 'pending';
    submission.submittedAt    = new Date();
    await submission.save();
  } else {
    // Create new submission
    submission = await SandboxSubmission.create({
      projectId,
      userId,
      submissionType,
      githubUrl:    githubUrl || '',
      zipFileUrl:   zipFileUrl || '',
      liveDemoUrl:  liveDemoUrl || '',
      codeLanguage: codeLanguage || '',
      codeContent:  codeContent || '',
      notes:        notes || '',
    });
  }

  return submission;
};

// ─── UPDATE SUBMISSION ────────────────────────────────────────────────────────
const updateSubmission = async (submissionId, body, userId) => {
  const submission = await SandboxSubmission.findById(submissionId);
  if (!submission) throw createError('Submission not found', 404);

  if (submission.userId.toString() !== userId.toString()) {
    throw createError('You can only update your own submissions', 403);
  }

  const nextType = body.submissionType !== undefined ? body.submissionType : submission.submissionType;
  const nextGithub = body.githubUrl !== undefined ? body.githubUrl : submission.githubUrl;
  const nextZip = body.zipFileUrl !== undefined ? body.zipFileUrl : submission.zipFileUrl;
  const nextDemo = body.liveDemoUrl !== undefined ? body.liveDemoUrl : submission.liveDemoUrl;
  const nextCode = body.codeContent !== undefined ? body.codeContent : submission.codeContent;

  if (nextType === 'github' && !nextGithub) throw createError('GitHub URL is required for GitHub submissions', 400);
  if (nextType === 'zip' && !nextZip) throw createError('ZIP file URL is required for ZIP submissions', 400);
  if (nextType === 'live_demo' && !nextDemo) throw createError('Live demo URL is required for live demo submissions', 400);
  if (nextType === 'code' && !nextCode) throw createError('Code content is required for code submissions', 400);

  submission.submissionType = nextType;
  submission.githubUrl      = nextGithub;
  submission.zipFileUrl     = nextZip;
  submission.liveDemoUrl    = nextDemo;
  if (body.codeLanguage !== undefined) submission.codeLanguage = body.codeLanguage;
  submission.codeContent    = nextCode;
  if (body.notes !== undefined) submission.notes = body.notes;
  submission.status         = 'pending';
  submission.submittedAt    = new Date();
  await submission.save();

  return submission;
};

// ─── DELETE SUBMISSION ────────────────────────────────────────────────────────
const deleteSubmission = async (submissionId, userId, userRole) => {
  const submission = await SandboxSubmission.findById(submissionId);
  if (!submission) throw createError('Submission not found', 404);

  if (submission.userId.toString() !== userId.toString() && userRole !== 'admin') {
    throw createError('You can only delete your own submissions', 403);
  }

  await submission.deleteOne();
};

// ─── GET SUBMISSIONS FOR PROJECT (instructor/admin) ──────────────────────────
const getProjectSubmissions = async (projectId, userId, userRole, query) => {
  const project = await SandboxProject.findById(projectId);
  if (!project) throw createError('Sandbox project not found', 404);

  // Only instructor or admin can view all submissions
  if (project.instructor.toString() !== userId.toString() && userRole !== 'admin') {
    throw createError('You are not authorized to view submissions for this project', 403);
  }

  const { page = 1, limit = 20, status } = query;

  const filter = { projectId };
  if (status) filter.status = status;

  const total = await SandboxSubmission.countDocuments(filter);
  const { skip, ...meta } = getPagination(page, limit, total);

  const submissions = await SandboxSubmission.find(filter)
    .populate('userId', 'fullName avatar email')
    .populate('reviewedBy', 'fullName avatar')
    .sort({ submittedAt: -1 })
    .skip(skip)
    .limit(meta.limit);

  return { ...meta, submissions };
};

// ─── GET MY SUBMISSIONS ──────────────────────────────────────────────────────
const getMySubmissions = async (userId) => {
  return SandboxSubmission.find({ userId })
    .populate({
      path:   'projectId',
      select: 'title thumbnail instructor',
      populate: { path: 'instructor', select: 'fullName avatar' },
    })
    .populate('reviewedBy', 'fullName avatar')
    .sort({ submittedAt: -1 });
};

// ─── REVIEW SUBMISSION (instructor/admin) ────────────────────────────────────
const reviewSubmission = async (submissionId, reviewData, reviewerId, userRole) => {
  const { status, reviewNotes } = reviewData;

  const submission = await SandboxSubmission.findById(submissionId).populate('projectId');
  if (!submission) throw createError('Submission not found', 404);

  const project = submission.projectId;

  if (project && project.instructor.toString() !== reviewerId.toString() && userRole !== 'admin') {
    throw createError('Only the project instructor can review submissions', 403);
  }
  if (!project && userRole !== 'admin') {
    throw createError('Only admins can review orphaned submissions', 403);
  }

  if (!['approved', 'rejected'].includes(status)) {
    throw createError('Review status must be either approved or rejected', 400);
  }

  submission.status      = status;
  submission.reviewNotes = reviewNotes || '';
  submission.reviewedBy  = reviewerId;
  submission.reviewedAt  = new Date();
  await submission.save();

  return submission.populate('reviewedBy', 'fullName avatar');
};

// ─── AUTOMATED HIDDEN TEST CASE VALIDATION WORKER ────────────────────────────────
const judge0Service = require('./judge0.service');
const { getIO }      = require('./socket.service');

/**
 * Evaluates submission code against hidden test cases and emits real-time Socket.io feedback.
 */
const evaluateHiddenTestCasesWorker = async (submissionId, code, language, testCases = []) => {
  const submission = await SandboxSubmission.findById(submissionId);
  if (!submission) return;

  const io = getIO();
  let passedCount = 0;
  const results = [];

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    
    // Emit progress via socket if socket server initialized
    if (io) {
      io.to(`user_${submission.userId}`).emit('submission_eval_progress', {
        submissionId,
        testCaseIndex: i + 1,
        totalTestCases: testCases.length,
        status: 'evaluating',
      });
    }

    const execResult = await judge0Service.executeCode(code, language, tc.input);
    const passed = execResult.success && execResult.output.trim() === tc.expectedOutput.trim();

    if (passed) passedCount++;

    results.push({
      testCaseIndex: i + 1,
      passed,
      timeTaken: execResult.executionTime,
      memory: execResult.memory,
      error: execResult.error || null,
    });
  }

  const allPassed = passedCount === testCases.length;
  submission.status = allPassed ? 'approved' : 'rejected';
  submission.reviewNotes = `Automated Evaluation: ${passedCount}/${testCases.length} Test Cases Passed.`;
  await submission.save();

  // Emit final evaluation complete event
  if (io) {
    io.to(`user_${submission.userId}`).emit('submission_eval_completed', {
      submissionId,
      status: submission.status,
      passedCount,
      totalTestCases: testCases.length,
      results,
    });
  }

  return { status: submission.status, passedCount, totalTestCases: testCases.length, results };
};

module.exports = {
  submitProject,
  updateSubmission,
  deleteSubmission,
  getProjectSubmissions,
  getMySubmissions,
  reviewSubmission,
  evaluateHiddenTestCasesWorker,
};
