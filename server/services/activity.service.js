const ActivityLog = require('../models/ActivityLog');
const DailyContribution = require('../models/DailyContribution');
const User = require('../models/User');

const getTodayDateStr = (d = new Date()) => {
  return new Date(d).toISOString().split('T')[0];
};

const getYesterdayDateStr = (d = new Date()) => {
  const yesterday = new Date(d);
  yesterday.setDate(yesterday.getDate() - 1);
  return yesterday.toISOString().split('T')[0];
};

const ALLOWED_MODULES = new Set([
  'Community',
  'Codex',
  'Sandbox',
  'Session',
  'Sessions',
  'Notification',
  'Presence',
  'Dashboard',
  'Admin',
  'General',
  'Learning',
  'Auth',
  'Assessment',
  'DSA',
  'Resources',
  'Events',
  'Profile',
  'Leaderboard',
  'Subscription',
  'Network',
  'Instructor',
  'IDE',
  'SETTINGS',
  'Settings',
  'Other',
]);

const normalizeModuleName = (mod = 'General') => {
  const clean = String(mod || '').trim();
  if (ALLOWED_MODULES.has(clean)) return clean;
  const lower = clean.toLowerCase();
  for (const allowed of ALLOWED_MODULES) {
    if (allowed.toLowerCase() === lower) return allowed;
  }
  return 'General';
};

const humanizeActionLabel = (action = '', mod = 'General', metadata = {}) => {
  if (metadata && metadata.title) return String(metadata.title);
  const map = {
    daily_login: 'Signed In',
    opened_feature: `Opened ${mod}`,
    opened_item: `Opened ${mod} Item`,
    completed_lesson: 'Completed Lesson',
    completed_sandbox_step: 'Completed Sandbox Step',
    submitted_sandbox_code: 'Submitted Sandbox Code',
    submitted_dsa_code: 'Submitted DSA Solution',
    created_post: 'Created Community Post',
    submitted_test: 'Completed Assessment',
    enrolled_path: 'Enrolled in Learning Path',
    registered_event: 'Registered for Event',
    registered_session: 'Registered for Live Session',
  };
  if (map[action]) return map[action];
  const readable = String(action || 'activity')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return `${readable}${mod && mod !== 'General' ? ` (${mod})` : ''}`;
};

const formatActivityEntry = (log) => {
  const metadata = log.metadata && typeof log.metadata === 'object' ? log.metadata : {};
  const action = String(log.action || 'user_action');
  const mod = log.module || 'General';
  const category =
    metadata.category ||
    (action.startsWith('opened') || action.startsWith('viewed') ? 'opened' : 'done');
  const title = humanizeActionLabel(action, mod, metadata);
  const path = metadata.path ? String(metadata.path) : '';
  const date = log.dateKey || getTodayDateStr(log.createdAt || new Date());
  const sub =
    metadata.subtitle ||
    (path ? `${mod} • ${path}` : metadata.details || `${mod} activity`);

  return {
    _id: log._id ? String(log._id) : undefined,
    module: mod,
    action,
    category,
    title,
    sub,
    path,
    itemType: log.referenceType || metadata.itemType || '',
    itemId: log.referenceId ? String(log.referenceId) : (metadata.itemId ? String(metadata.itemId) : ''),
    date,
    createdAt: log.createdAt,
    time: log.createdAt ? new Date(log.createdAt).toLocaleString() : date,
  };
};

const aggregateActivityBucket = (entries = []) => {
  const moduleMap = new Map();
  const itemMap = new Map();
  let openedCount = 0;
  let doneCount = 0;

  for (const ev of entries) {
    if (ev.category === 'opened') openedCount += 1;
    else doneCount += 1;

    const modKey = ev.module || 'General';
    if (!moduleMap.has(modKey)) {
      moduleMap.set(modKey, { module: modKey, count: 0, openedCount: 0, doneCount: 0 });
    }
    const modStats = moduleMap.get(modKey);
    modStats.count += 1;
    if (ev.category === 'opened') modStats.openedCount += 1;
    else modStats.doneCount += 1;

    const itemKey = `${modKey}::${ev.category}::${ev.path || ev.title}::${ev.action}`;
    if (!itemMap.has(itemKey)) {
      itemMap.set(itemKey, {
        key: itemKey,
        title: ev.title,
        module: modKey,
        category: ev.category,
        action: ev.action,
        path: ev.path || '',
        sub: ev.sub || '',
        count: 0,
        lastAt: ev.createdAt,
      });
    }
    const itemStats = itemMap.get(itemKey);
    itemStats.count += 1;
    if (ev.createdAt && (!itemStats.lastAt || new Date(ev.createdAt) > new Date(itemStats.lastAt))) {
      itemStats.lastAt = ev.createdAt;
    }
  }

  return {
    totalCount: entries.length,
    openedCount,
    doneCount,
    modules: Array.from(moduleMap.values()).sort((a, b) => b.count - a.count),
    items: Array.from(itemMap.values()).sort((a, b) => b.count - a.count || new Date(b.lastAt || 0) - new Date(a.lastAt || 0)),
    events: entries,
  };
};

/**
 * Record a user activity event, update daily streak, and track contributions.
 */
const recordUserActivity = async (userId, { module = 'General', action = 'user_action', referenceId, referenceType, metadata, socketId } = {}) => {
  if (!userId) return null;

  try {
    const todayStr = getTodayDateStr();
    const yesterdayStr = getYesterdayDateStr();
    const normalizedModule = normalizeModuleName(module);

    // 1. Fetch user to update streak & total contributions
    const user = await User.findById(userId);
    let updatedStreak = 0;
    let totalContribs = 0;

    if (user) {
      const lastActiveStr = user.lastActiveDate ? getTodayDateStr(user.lastActiveDate) : null;

      if (!lastActiveStr) {
        user.dayStreak = 1;
      } else if (lastActiveStr === todayStr) {
        // Already active today — maintain current streak
        if (user.dayStreak === 0) user.dayStreak = 1;
      } else if (lastActiveStr === yesterdayStr) {
        // Active yesterday — increment streak
        user.dayStreak = (user.dayStreak || 0) + 1;
      } else {
        // Missed at least one day — reset streak to 1
        user.dayStreak = 1;
      }

      user.lastActiveDate = new Date();
      user.totalContributions = (user.totalContributions || 0) + 1;
      await user.save();

      updatedStreak = user.dayStreak;
      totalContribs = user.totalContributions;
    }

    // 2. Increment DailyContribution record
    await DailyContribution.findOneAndUpdate(
      { user: userId, date: todayStr },
      { $inc: { count: 1 } },
      { upsert: true, returnDocument: 'after' }
    );

    // 3. Log ActivityLog entry
    const createdLog = await ActivityLog.create({
      user: userId,
      module: normalizedModule,
      action,
      referenceId,
      referenceType,
      metadata,
      socketId,
      dateKey: todayStr,
    });

    // 4. Emit socket event if available
    try {
      const { getIO } = require('../socket/socket');
      const io = getIO();
      if (io) {
        io.to(`user:${userId}`).emit('user:streak_updated', {
          dayStreak: updatedStreak,
          totalContributions: totalContribs,
          date: todayStr,
          activity: formatActivityEntry(createdLog),
        });
      }
    } catch {
      // Non-critical socket notification
    }

    return {
      dayStreak: updatedStreak,
      totalContributions: totalContribs,
      date: todayStr,
      activity: formatActivityEntry(createdLog),
    };
  } catch (err) {
    console.error('Failed to record user activity:', err.message);
    return null;
  }
};

/**
 * Legacy log function wrapper
 */
const log = async (params) => {
  const { userId, ...rest } = params || {};
  if (userId) {
    return recordUserActivity(userId, rest);
  }
};

/**
 * Get recent activity feed for a user.
 */
const getUserActivity = async (userId, { limit = 20 } = {}) => {
  const docs = await ActivityLog.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(Number(limit))
    .lean();
  return docs.map(formatActivityEntry);
};

/**
 * Get detailed feature/item breakdown for a specific YYYY-MM-DD date.
 */
const getDayActivityDetails = async (userId, dateStr) => {
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))
    ? String(dateStr)
    : getTodayDateStr();

  const dayStart = new Date(`${targetDate}T00:00:00.000Z`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const docs = await ActivityLog.find({
    user: userId,
    $or: [
      { dateKey: targetDate },
      { createdAt: { $gte: dayStart, $lt: dayEnd } },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(300)
    .lean();

  const formatted = docs.map(formatActivityEntry);
  return {
    date: targetDate,
    ...aggregateActivityBucket(formatted),
  };
};

/**
 * Get full 52-week contribution heatmap for a user, including per-day feature/item breakdowns.
 */
const getUserContributions = async (userId, numWeeks = 52) => {
  const user = await User.findById(userId).select('dayStreak totalContributions createdAt').lean();
  const dayStreak = user?.dayStreak || 0;
  const totalContribs = user?.totalContributions || 0;

  // Calculate 364-day range ending today
  const endDate = new Date();
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (numWeeks * 7 - 1));
  startDate.setUTCHours(0, 0, 0, 0);

  const startStr = getTodayDateStr(startDate);

  // Fetch daily contribution records and detailed activity logs in parallel
  const [dailyRecords, logDocs] = await Promise.all([
    DailyContribution.find({
      user: userId,
      date: { $gte: startStr },
    }).lean(),
    ActivityLog.find({
      user: userId,
      createdAt: { $gte: startDate },
    })
      .sort({ createdAt: -1 })
      .limit(1500)
      .lean(),
  ]);

  const countMap = {};
  dailyRecords.forEach((rec) => {
    countMap[rec.date] = rec.count;
  });

  const formattedLogs = logDocs.map(formatActivityEntry);
  const logsByDate = {};
  for (const entry of formattedLogs) {
    if (!logsByDate[entry.date]) logsByDate[entry.date] = [];
    logsByDate[entry.date].push(entry);
  }

  const activityByDate = {};
  for (const [dKey, entries] of Object.entries(logsByDate)) {
    activityByDate[dKey] = aggregateActivityBucket(entries);
    if ((countMap[dKey] || 0) < entries.length) {
      countMap[dKey] = entries.length;
    }
  }

  const featureSummary = aggregateActivityBucket(formattedLogs);

  // Generate 52 weeks (364 days) list
  const weeks = [];
  const curr = new Date(startDate);

  for (let w = 0; w < numWeeks; w++) {
    const daysInWeek = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = getTodayDateStr(curr);
      const count = countMap[dateStr] || 0;
      daysInWeek.push({
        date: dateStr,
        count,
      });
      curr.setDate(curr.getDate() + 1);
    }
    weeks.push(daysInWeek);
  }

  return {
    dayStreak,
    totalContributions: totalContribs,
    weeks,
    rawCountMap: countMap,
    activityByDate,
    recentActivity: formattedLogs.slice(0, 30),
    featureSummary,
  };
};

/**
 * Get the platform-wide recent activity feed (admin use).
 */
const getRecentActivity = async ({ limit = 50, module: mod } = {}) => {
  const filter = {};
  if (mod) filter.module = mod;

  return ActivityLog.find(filter)
    .sort({ createdAt: -1 })
    .limit(Number(limit))
    .populate('user', 'fullName username avatar')
    .lean();
};

module.exports = {
  recordUserActivity,
  log,
  getUserActivity,
  getDayActivityDetails,
  getUserContributions,
  getRecentActivity,
};
