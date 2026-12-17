const mongoose = require('mongoose');
const Workspace = require('../models/Workspace');
const WorkspaceMember = require('../models/WorkspaceMember');
const User = require('../models/User');

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Verifies workspace exists and the requester has access (owner, member, admin,
 * or public read when allowPublicRead is true).
 */
const assertWorkspaceMember = async (workspaceId, userId, { allowPublicRead = false } = {}) => {
  if (!workspaceId || !mongoose.Types.ObjectId.isValid(String(workspaceId))) {
    throw createError('Invalid workspace ID', 400);
  }

  const workspace = await Workspace.findById(workspaceId).lean();
  if (!workspace) {
    throw createError('Workspace not found', 404);
  }

  const uid = userId ? String(userId) : '';
  if (uid && workspace.owner && String(workspace.owner) === uid) {
    return { role: 'owner', workspaceId, userId, workspace };
  }

  if (uid) {
    const member = await WorkspaceMember.findOne({ workspaceId, userId }).lean();
    if (member) {
      return { ...member, workspace };
    }

    const user = await User.findById(userId).select('role').lean();
    if (user?.role === 'admin') {
      return { role: 'admin', workspaceId, userId, workspace };
    }
  }

  if (allowPublicRead && workspace.visibility === 'public') {
    return { role: 'viewer', workspaceId, userId, workspace };
  }

  throw createError('You are not authorized to access this workspace', 403);
};

module.exports = { assertWorkspaceMember };
