const NotificationPreference = require('../models/NotificationPreference');

/**
 * Get or create notification preferences for a user.
 * If no document exists, defaults are applied automatically by the schema.
 */
const getPreferences = async (userId) => {
  let prefs = await NotificationPreference.findOne({ user: userId });

  if (!prefs) {
    prefs = await NotificationPreference.create({ user: userId });
  }

  return prefs;
};

/**
 * Update notification preferences for a user.
 * Uses deep merge so callers only need to send changed fields.
 */
const updatePreferences = async (userId, data = {}) => {
  const setPayload = {};
  if (typeof data.enabled === 'boolean') setPayload.enabled = data.enabled;
  if (typeof data.quietHoursStart === 'string') setPayload.quietHoursStart = data.quietHoursStart;
  if (typeof data.quietHoursEnd === 'string') setPayload.quietHoursEnd = data.quietHoursEnd;

  if (data.channels && typeof data.channels === 'object') {
    for (const [k, v] of Object.entries(data.channels)) {
      if (typeof v === 'boolean') setPayload[`channels.${k}`] = v;
    }
  }
  if (data.categories && typeof data.categories === 'object') {
    for (const [k, v] of Object.entries(data.categories)) {
      if (typeof v === 'boolean') setPayload[`categories.${k}`] = v;
    }
  }

  const prefs = await NotificationPreference.findOneAndUpdate(
    { user: userId },
    { $set: setPayload },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );

  return prefs;
};

module.exports = {
  getPreferences,
  updatePreferences,
};
