const path = require('path');
const mongoose = require('mongoose');
const User = require('../models/User');
const Certificate = require('../models/Certificate');
const { getUserContributions, recordUserActivity, getDayActivityDetails, getUserActivity } = require('./activity.service');

const getProfile = async (userId) => {
  const user = await User.findById(userId).select('-password').populate('learningPaths', 'title');
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404 });

  const contributionsData = await getUserContributions(user._id);

  return {
    ...user.toObject(),
    dayStreak: contributionsData.dayStreak || user.dayStreak || 0,
    totalContributions: contributionsData.totalContributions || user.totalContributions || 0,
    contributions: contributionsData.weeks,
    rawContributionsMap: contributionsData.rawCountMap,
    activityByDate: contributionsData.activityByDate,
    activity: contributionsData.recentActivity,
    featureSummary: contributionsData.featureSummary,
  };
};

const ALLOWED_PROFILE_FIELDS = ['fullName', 'username', 'phone', 'bio', 'avatar', 'website', 'location', 'skills'];

const updateProfile = async (userId, data = {}) => {
  const safe = {};
  for (const field of ALLOWED_PROFILE_FIELDS) {
    if (data[field] !== undefined) {
      safe[field] = data[field];
    }
  }
  const updated = await User.findByIdAndUpdate(userId, { $set: safe }, { new: true, runValidators: true }).select('-password');
  if (!updated) throw Object.assign(new Error('User not found'), { statusCode: 404 });
  return updated;
};

const toPublicUploadUrl = (file, folderName) => {
  if (!file) return '';
  if (file.path && (file.path.startsWith('http://') || file.path.startsWith('https://'))) {
    return file.path;
  }
  if (file.filename) {
    return `/uploads/${folderName}/${file.filename}`;
  }
  const normalized = String(file.path || '').replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/uploads/');
  if (idx !== -1) return normalized.slice(idx);
  return `/${normalized.replace(/^\/+/, '')}`;
};

const uploadAvatar = async (userId, file) => {
  if (!file) throw Object.assign(new Error('No file uploaded'), { statusCode: 400 });
  const avatarUrl = toPublicUploadUrl(file, 'avatar');
  return User.findByIdAndUpdate(userId, { avatar: avatarUrl }, { new: true }).select('-password');
};

const getPublicProfile = async (username) => {
  const user = await User.findOne({ username })
    .select('-password -email -phone -twoFactorSecret -passwordResetToken -passwordResetExpires -emailVerificationToken')
    .populate('learningPaths', 'title');
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404 });

  const certificates = await Certificate.find({ userId: user._id }).populate('course', 'title');
  const contributionsData = await getUserContributions(user._id);

  return {
    ...user.toObject(),
    dayStreak: contributionsData.dayStreak || user.dayStreak || 0,
    totalContributions: contributionsData.totalContributions || user.totalContributions || 0,
    contributions: contributionsData.weeks,
    rawContributionsMap: contributionsData.rawCountMap,
    activityByDate: contributionsData.activityByDate,
    activity: contributionsData.recentActivity,
    featureSummary: contributionsData.featureSummary,
    certificates,
  };
};

const trackActivity = async (userId, body = {}) => {
  const { module = 'General', action = 'opened_feature', title, path: routePath, itemType, itemId, category = 'opened' } = body;
  const referenceId = itemId && mongoose.Types.ObjectId.isValid(String(itemId)) ? itemId : undefined;
  return recordUserActivity(userId, {
    module,
    action,
    referenceId,
    referenceType: itemType || module,
    metadata: {
      title: title || `Opened ${module}`,
      path: routePath || '',
      itemType: itemType || '',
      itemId: itemId ? String(itemId) : '',
      category,
    },
  });
};

const getActivity = async (userId, query = {}) => {
  if (query.date) {
    return getDayActivityDetails(userId, query.date);
  }
  const [recent, contributions] = await Promise.all([
    getUserActivity(userId, { limit: query.limit || 40 }),
    getUserContributions(userId),
  ]);
  return {
    activity: recent,
    featureSummary: contributions.featureSummary,
    activityByDate: contributions.activityByDate,
  };
};

const uploadCertificate = async (userId, data, file) => {
  if (!file) throw Object.assign(new Error('No certificate file uploaded'), { statusCode: 400 });

  const certificateUrl = toPublicUploadUrl(file, 'certificate');

  const cert = await Certificate.create({
    userId,
    title: data.title || 'Custom Certificate',
    issuer: data.issuer || 'Unknown',
    certificateUrl,
  });

  return cert;
};

module.exports = { getProfile, updateProfile, uploadAvatar, getPublicProfile, uploadCertificate, trackActivity, getActivity };
