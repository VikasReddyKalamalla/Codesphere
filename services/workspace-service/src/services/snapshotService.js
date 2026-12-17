const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const util = require('util');
const execFilePromise = util.promisify(execFile);

const WORKSPACES_DIR = path.resolve(__dirname, '../../../../workspaces');
const SNAPSHOTS_DIR = path.resolve(__dirname, '../../../../snapshots');

const assertSafeSegment = (val, label) => {
  const clean = String(val || '').trim();
  if (!clean || !/^[a-zA-Z0-9_-]+$/.test(clean)) {
    throw new Error(`Invalid ${label}`);
  }
  return clean;
};

/**
 * Save snapshot checkpoint of workspace folder
 */
async function saveSnapshot(studentId, workspaceId, title = 'Checkpoint') {
  const safeStudent = assertSafeSegment(studentId, 'studentId');
  const safeWs = assertSafeSegment(workspaceId, 'workspaceId');
  const wsDir = path.resolve(WORKSPACES_DIR, safeStudent, safeWs);
  if (!wsDir.startsWith(WORKSPACES_DIR + path.sep) || !fs.existsSync(wsDir)) {
    throw new Error('Workspace directory not found');
  }

  const wsSnapshotsDir = path.resolve(SNAPSHOTS_DIR, safeWs);
  if (!wsSnapshotsDir.startsWith(SNAPSHOTS_DIR + path.sep)) {
    throw new Error('Invalid snapshot directory');
  }
  if (!fs.existsSync(wsSnapshotsDir)) {
    fs.mkdirSync(wsSnapshotsDir, { recursive: true });
  }

  const snapshotId = `snap_${Date.now()}`;
  const archivePath = path.resolve(wsSnapshotsDir, `${snapshotId}.tar.gz`);

  // Compress workspace files safely without invoking a shell
  await execFilePromise('tar', ['-czf', archivePath, '-C', wsDir, '.']);

  return {
    snapshotId,
    title,
    diskPath: archivePath,
    createdAt: new Date()
  };
}

/**
 * Restore snapshot checkpoint into workspace folder
 */
async function restoreSnapshot(studentId, workspaceId, snapshotId) {
  const safeStudent = assertSafeSegment(studentId, 'studentId');
  const safeWs = assertSafeSegment(workspaceId, 'workspaceId');
  const safeSnap = assertSafeSegment(snapshotId, 'snapshotId');
  const wsDir = path.resolve(WORKSPACES_DIR, safeStudent, safeWs);
  const archivePath = path.resolve(SNAPSHOTS_DIR, safeWs, `${safeSnap}.tar.gz`);

  if (!wsDir.startsWith(WORKSPACES_DIR + path.sep) || !archivePath.startsWith(SNAPSHOTS_DIR + path.sep)) {
    throw new Error('Invalid snapshot path');
  }
  if (!fs.existsSync(archivePath)) {
    throw new Error('Snapshot archive file not found');
  }

  // Clear existing workspace dir content
  if (fs.existsSync(wsDir)) {
    fs.rmSync(wsDir, { recursive: true, force: true });
  }
  fs.mkdirSync(wsDir, { recursive: true });

  // Extract snapshot archive safely without invoking a shell
  await execFilePromise('tar', ['-xzf', archivePath, '-C', wsDir]);

  return {
    restored: true,
    snapshotId,
    workspaceId
  };
}

module.exports = {
  saveSnapshot,
  restoreSnapshot
};
