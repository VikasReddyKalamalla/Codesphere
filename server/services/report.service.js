const Report = require('../models/Report');
const Post = require('../models/Post');
const Comment = require('../models/Comment');
const Community = require('../models/Community');

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const TARGET_MODEL_MAP = {
  post: { modelName: 'Post', Model: Post },
  comment: { modelName: 'Comment', Model: Comment },
  community: { modelName: 'Community', Model: Community },
};

// ─── CREATE REPORT ────────────────────────────────────────────────────────────
const createReport = async (body, userId) => {
  const { targetType, targetId, reason, description } = body;

  if (!targetType) throw createError('Target type is required', 400);
  if (!targetId)   throw createError('Target ID is required', 400);
  if (!reason)     throw createError('Reason is required', 400);

  const entry = TARGET_MODEL_MAP[targetType];
  if (!entry) throw createError('Invalid targetType. Must be post, comment, or community', 400);

  const targetExists = await entry.Model.exists({ _id: targetId });
  if (!targetExists) throw createError(`${entry.modelName} target not found`, 404);

  return Report.create({
    reportedBy: userId,
    targetType,
    targetId,
    targetModel: entry.modelName,
    reason,
    description,
    status: 'pending',
  });
};

// ─── GET ALL REPORTS (admin only) ─────────────────────────────────────────────
const getAllReports = async ({ status }) => {
  const filter = {};
  if (status) filter.status = status;

  return Report.find(filter)
    .populate('reportedBy', 'fullName avatar')
    .populate('reviewedBy',  'fullName')
    .sort({ createdAt: -1 });
};

// ─── UPDATE REPORT STATUS (admin only) ────────────────────────────────────────
const updateReportStatus = async (id, body, userId) => {
  const report = await Report.findById(id);
  if (!report) throw createError('Report not found', 404);

  const { status, actionTaken, adminNotes } = typeof body === 'string' ? { status: body } : (body || {});
  if (status) report.status = status;
  if (actionTaken) report.actionTaken = actionTaken;
  if (adminNotes !== undefined) report.adminNotes = adminNotes;
  report.reviewedBy = userId;
  report.reviewedAt = new Date();
  await report.save();

  return report;
};

module.exports = { createReport, getAllReports, updateReportStatus };
