const mongoose = require('mongoose');
const Task = require('../models/Task');
const WorkspaceMember = require('../models/WorkspaceMember');
const WorkspaceFile = require('../models/WorkspaceFile');
const WorkspaceActivity = require('../models/WorkspaceActivity');
const WorkspaceAnalytics = require('../models/WorkspaceAnalytics');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/apiResponse');
const { assertWorkspaceMember } = require('../utils/workspaceAccess');

const assertMember = (workspaceId, userId) => assertWorkspaceMember(workspaceId, userId, { allowPublicRead: true });

// GET /api/workspaces/:id/analytics
const getWorkspaceAnalytics = asyncHandler(async (req, res) => {
  const { id: workspaceId } = req.params;
  await assertMember(workspaceId, req.user._id);

  // 1. Calculate general stats
  const memberCount = await WorkspaceMember.countDocuments({ workspaceId });
  const totalTasks = await Task.countDocuments({ workspaceId });
  const completedTasks = await Task.countDocuments({ workspaceId, status: 'completed' });
  const pendingTasks = totalTasks - completedTasks;

  // 2. Calculate Lines of Code
  const files = await WorkspaceFile.find({ workspaceId, type: 'file' });
  let linesOfCode = 0;
  files.forEach(f => {
    if (f.content) {
      linesOfCode += f.content.split('\n').length;
    }
  });

  // 3. Find Most Active Member using aggregation
  let mostActiveMember = null;
  if (mongoose.Types.ObjectId.isValid(workspaceId)) {
    const active = await WorkspaceActivity.aggregate([
      { $match: { workspaceId: new mongoose.Types.ObjectId(workspaceId) } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 1 }
    ]);

    if (active.length > 0) {
      const User = require('../models/User');
      const user = await User.findById(active[0]._id).select('fullName avatar');
      if (user) {
        mostActiveMember = {
          fullName: user.fullName,
          avatar: user.avatar,
          activityCount: active[0].count
        };
      }
    }
  }

  // 4. Retrieve/Create analytics stats document (start at zero when new instead of fake numbers)
  let analyticsDoc = await WorkspaceAnalytics.findOne({ workspaceId });
  if (!analyticsDoc) {
    analyticsDoc = await WorkspaceAnalytics.create({
      workspaceId,
      linesOfCode,
      totalCommits: 0,
      codingHours: 0,
      dailyActivity: [],
    });
  } else {
    analyticsDoc.linesOfCode = linesOfCode;
    await analyticsDoc.save();
  }

  return successResponse(res, 200, 'Analytics fetched successfully', {
    stats: {
      memberCount,
      totalTasks,
      completedTasks,
      pendingTasks,
      linesOfCode,
      totalCommits: analyticsDoc.totalCommits,
      codingHours: analyticsDoc.codingHours,
      mostActiveMember: mostActiveMember || { fullName: 'No logs yet', activityCount: 0 },
      dailyActivity: analyticsDoc.dailyActivity
    }
  });
});

module.exports = {
  getWorkspaceAnalytics
};
