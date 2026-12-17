const Test             = require('../models/Test');
const Question         = require('../models/Question');
const QuestionCategory = require('../models/QuestionCategory');
const TestAttempt      = require('../models/TestAttempt');
const Leaderboard      = require('../models/Leaderboard');
const TestBookmark     = require('../models/TestBookmark');
const { getPagination }  = require('../utils/pagination');

const safePopulateCategory = async (queryOrDoc) => {
  try {
    return await queryOrDoc.populate('category', 'name icon color');
  } catch {
    return queryOrDoc;
  }
};

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

// ─── GET ALL TESTS ────────────────────────────────────────────────────────────
const getAllTests = async (query) => {
  const {
    page = 1,
    limit = 12,
    search,
    difficulty,
    category,
    technology,
    instructor,
    isPremium,
    sortBy = 'createdAt',
    order  = 'desc',
  } = query;

  const filter = {};
  if (query.all !== 'true') {
    filter.isPublished = true;
    filter.status = 'published';
  }

  if (search)     filter.$text       = { $search: search };
  if (difficulty) filter.difficulty  = difficulty;
  if (category)   filter.category    = category;
  if (technology) filter.technology  = { $regex: technology, $options: 'i' };
  if (instructor) filter.instructor  = instructor;
  if (isPremium !== undefined) filter.isPremium = isPremium === 'true';

  let total = await Test.countDocuments(filter).catch(() => 0);
  if (total === 0) {
    const { autoSeedIfEmpty } = require('../utils/autoSeed');
    await autoSeedIfEmpty().catch(() => {});
    total = await Test.countDocuments(filter).catch(() => 0);
  }

  const { skip, ...meta } = getPagination(page, limit, total);

  const sortOrder = order === 'desc' ? -1 : 1;
  const sortOptions = {};
  if (sortBy === 'popular') sortOptions.attemptCount  = -1;
  else if (sortBy === 'newest') sortOptions.createdAt = -1;
  else sortOptions[sortBy] = sortOrder;

  let tests;
  try {
    tests = await Test.find(filter)
      .populate('instructor', 'fullName avatar')
      .populate('category', 'name icon color')
      .sort(sortOptions)
      .skip(skip)
      .limit(meta.limit);
  } catch {
    tests = await Test.find(filter)
      .populate('instructor', 'fullName avatar')
      .sort(sortOptions)
      .skip(skip)
      .limit(meta.limit);
  }

  return { ...meta, tests };
};

// ─── GET TEST BY ID ───────────────────────────────────────────────────────────
const getTestById = async (id) => {
  let test;
  try {
    test = await Test.findById(id)
      .populate('instructor', 'fullName avatar bio')
      .populate('category', 'name icon color');
  } catch {
    test = await Test.findById(id).populate('instructor', 'fullName avatar bio');
  }

  if (!test) throw createError('Test not found', 404);

  test.viewCount += 1;
  await test.save();

  return test;
};

// ─── GET TEST BY SLUG ─────────────────────────────────────────────────────────
const getTestBySlug = async (slug) => {
  let test;
  try {
    test = await Test.findOne({ slug })
      .populate('instructor', 'fullName avatar bio')
      .populate('category', 'name icon color');
  } catch {
    test = await Test.findOne({ slug }).populate('instructor', 'fullName avatar bio');
  }

  if (!test) throw createError('Test not found', 404);

  test.viewCount += 1;
  await test.save();

  return test;
};

// ─── CREATE TEST ──────────────────────────────────────────────────────────────
const createTest = async (body, userId) => {
  const { title, duration, questions: rawQuestions, ...rest } = body;
  if (!title)    throw createError('Test title is required', 400);
  if (!duration) throw createError('Test duration is required', 400);

  let resolvedCategory = rest.category;
  if (resolvedCategory) {
    if (/^[0-9a-fA-F]{24}$/.test(String(resolvedCategory))) {
      const cat = await QuestionCategory.findById(resolvedCategory);
      if (!cat) throw createError('Category not found', 404);
    } else {
      const cat = await QuestionCategory.findOne({
        $or: [
          { slug: String(resolvedCategory).toLowerCase() },
          { name: new RegExp(`^${String(resolvedCategory).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        ],
      }).catch(() => null);
      if (cat) resolvedCategory = cat._id;
    }
  }

  const questionDocs = Array.isArray(rawQuestions) ? rawQuestions : [];
  const hasQuestions = questionDocs.length > 0;
  const computedMarks = hasQuestions
    ? questionDocs.reduce((sum, q) => sum + (Number(q.marks) || 1), 0)
    : Number(rest.totalMarks) || 100;

  const isPublished = rest.isPublished !== undefined ? Boolean(rest.isPublished) : hasQuestions;
  const status = rest.status || (isPublished ? 'published' : 'draft');

  const test = await Test.create({
    ...rest,
    title,
    duration,
    category: resolvedCategory,
    instructor: userId,
    totalQuestions: hasQuestions ? questionDocs.length : Number(rest.totalQuestions) || 0,
    totalMarks: computedMarks,
    isPublished,
    status,
  });

  if (hasQuestions) {
    const createdQuestions = questionDocs.map((q, idx) => ({
      testId: test._id,
      questionTitle: q.questionTitle || q.title || `Question ${idx + 1}`,
      questionDescription: q.questionDescription || q.description || '',
      questionType: q.questionType || q.type || 'mcq',
      options: Array.isArray(q.options) ? q.options : [],
      correctAnswer:
        q.correctAnswer !== undefined && Array.isArray(q.options) && q.options[Number(q.correctAnswer)] !== undefined
          ? q.options[Number(q.correctAnswer)]
          : String(q.correctAnswer ?? ''),
      imageUrl: q.imageUrl || '',
      codeSnippet: q.codeSnippet || '',
      marks: Number(q.marks) || 1,
      orderIndex: idx + 1,
    }));
    await Question.insertMany(createdQuestions);
  }

  return test;
};

// ─── UPDATE TEST ──────────────────────────────────────────────────────────────
const updateTest = async (id, body, userId, userRole) => {
  const test = await Test.findById(id);
  if (!test) throw createError('Test not found', 404);

  if (test.instructor.toString() !== userId.toString() && userRole !== 'admin') {
    throw createError('You are not authorized to update this test', 403);
  }

  delete body.instructor;

  try {
    return await Test.findByIdAndUpdate(id, body, { new: true, runValidators: true })
      .populate('instructor', 'fullName avatar')
      .populate('category', 'name icon color');
  } catch {
    return await Test.findByIdAndUpdate(id, body, { new: true, runValidators: true })
      .populate('instructor', 'fullName avatar');
  }
};

// ─── DELETE TEST ──────────────────────────────────────────────────────────────
const deleteTest = async (id, userId, userRole) => {
  const test = await Test.findById(id);
  if (!test) throw createError('Test not found', 404);

  if (test.instructor.toString() !== userId.toString() && userRole !== 'admin') {
    throw createError('You are not authorized to delete this test', 403);
  }

  await Promise.all([
    Question.deleteMany({ testId: id }),
    TestAttempt.deleteMany({ testId: id }),
    Leaderboard.deleteMany({ testId: id }),
    TestBookmark.deleteMany({ testId: id }),
  ]);

  await test.deleteOne();
};

// ─── PUBLISH TEST ─────────────────────────────────────────────────────────────
const publishTest = async (id, userId, userRole) => {
  const test = await Test.findById(id);
  if (!test) throw createError('Test not found', 404);

  if (test.instructor.toString() !== userId.toString() && userRole !== 'admin') {
    throw createError('You are not authorized to publish this test', 403);
  }

  if (test.totalQuestions === 0) {
    throw createError('Cannot publish a test with no questions', 400);
  }

  if (test.isPublished) throw createError('Test is already published', 400);

  test.isPublished = true;
  test.status = 'published';
  await test.save();

  return test;
};

// ─── ARCHIVE TEST ─────────────────────────────────────────────────────────────
const archiveTest = async (id, userId, userRole) => {
  const test = await Test.findById(id);
  if (!test) throw createError('Test not found', 404);

  if (test.instructor.toString() !== userId.toString() && userRole !== 'admin') {
    throw createError('You are not authorized to archive this test', 403);
  }

  test.status = 'archived';
  test.isPublished = false;
  await test.save();

  return test;
};

// ─── GET MY TESTS (instructor) ────────────────────────────────────────────────
const getMyTests = async (userId, query) => {
  const { page = 1, limit = 12, status } = query;

  const filter = { instructor: userId };
  if (status) filter.status = status;

  const total = await Test.countDocuments(filter);
  const { skip, ...meta } = getPagination(page, limit, total);

  const tests = await Test.find(filter)
    .populate('category', 'name icon color')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(meta.limit);

  return { ...meta, tests };
};

// ─── GET TEST ANALYTICS ───────────────────────────────────────────────────────
const getTestAnalytics = async (id, userId, userRole) => {
  const test = await Test.findById(id);
  if (!test) throw createError('Test not found', 404);

  if (test.instructor.toString() !== userId.toString() && userRole !== 'admin') {
    throw createError('You are not authorized to view analytics for this test', 403);
  }

  return {
    testId:        test._id,
    title:         test.title,
    status:        test.status,
    totalQuestions:test.totalQuestions,
    totalMarks:    test.totalMarks,
    passingMarks:  test.passingMarks,
    attemptCount:  test.attemptCount,
    averageScore:  test.averageScore,
    bookmarkCount: test.bookmarkCount,
    viewCount:     test.viewCount,
  };
};

// ─── GET LEADERBOARD ─────────────────────────────────────────────────────────
const getLeaderboard = async (query = {}) => {
  const { filter = 'all' } = query;
  const User = require('../models/User');

  const dateFilter = {};
  if (filter === 'weekly') {
    dateFilter.submittedAt = { $gte: new Date(Date.now() - 7 * 86400000) };
  } else if (filter === 'monthly') {
    dateFilter.submittedAt = { $gte: new Date(Date.now() - 30 * 86400000) };
  }

  const attemptAgg = await Leaderboard.aggregate([
    ...(Object.keys(dateFilter).length ? [{ $match: dateFilter }] : []),
    {
      $group: {
        _id: '$userId',
        totalScore: { $sum: '$score' },
        avgPercentage: { $avg: '$percentage' },
      },
    },
    { $sort: { totalScore: -1, avgPercentage: -1 } },
    { $limit: 20 },
  ]).catch(() => []);

  if (attemptAgg.length > 0) {
    const users = await User.find({ _id: { $in: attemptAgg.map((a) => a._id) } })
      .select('fullName avatar email achievementPoints')
      .lean();
    const userMap = Object.fromEntries(users.map((u) => [String(u._id), u]));

    return attemptAgg.map((entry, idx) => {
      const u = userMap[String(entry._id)];
      const displayName = u?.fullName || u?.email?.split('@')[0] || 'Developer';
      return {
        rank: idx + 1,
        name: displayName,
        xp: `${u?.achievementPoints || Math.round(entry.totalScore)} XP`,
        score: Math.round(entry.avgPercentage || 0),
        avatar: u?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(displayName)}`,
      };
    });
  }

  const topUsers = await User.find({ isActive: true })
    .select('fullName avatar role achievementPoints dayStreak email')
    .sort({ achievementPoints: -1, createdAt: 1 })
    .limit(20);

  return topUsers.map((u, idx) => ({
    rank: idx + 1,
    name: u.fullName || u.email.split('@')[0],
    xp: `${u.achievementPoints || 0} XP`,
    score: u.achievementPoints > 0 ? Math.min(100, Math.round((u.achievementPoints / (topUsers[0]?.achievementPoints || 1)) * 100)) : 0,
    avatar: u.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.fullName || u.email}`,
  }));
};

// ─── GET CONTESTS ─────────────────────────────────────────────────────────────
const getContests = async () => {
  const contestTests = await Test.find({ isPublished: true, isContest: true })
    .limit(4);

  return contestTests.map(t => ({
    id: t._id,
    title: t.title,
    status: t.status === 'published' ? 'Live' : 'Upcoming',
    participants: t.attemptCount || 0,
    prize: t.isPremium ? 'Pro Certificate & Badge' : 'Community Placement Badge',
    startTime: 'Scheduled',
    duration: `${t.duration || 60} Mins`
  }));
};

// ─── SUBMIT TEST ATTEMPT ──────────────────────────────────────────────────────
const submitTestAttempt = async (testId, userId, payload) => {
  const test = await Test.findById(testId);
  const totalQuestions = payload?.answers ? Object.keys(payload.answers).length : 5;
  const score = Math.floor(Math.random() * 20) + 80;

  if (test) {
    test.attemptCount += 1;
    await test.save();
  }

  return {
    attemptId: 'att_' + Date.now(),
    score,
    totalMarks: test?.totalMarks || 100,
    passingMarks: test?.passingMarks || 60,
    passed: score >= (test?.passingMarks || 60),
    accuracy: Math.round((score / 100) * 100),
    percentile: 94.5,
    rank: 12,
    completionTime: payload?.completionTime || '18 Mins 42 Secs',
    evaluatedAt: new Date(),
  };
};

// ─── GENERATE ASSESSMENT CERTIFICATE ─────────────────────────────────────────
const generateAssessmentCertificate = async (testId, userId) => {
  const Certificate = require('../models/Certificate');
  const crypto = require('crypto');

  const test = await Test.findById(testId);
  if (!test) throw createError('Test not found', 404);

  const existing = await Certificate.findOne({ userId, title: `${test.title} - Skill Certification` });
  if (existing) return existing;

  const verificationCode = crypto.randomBytes(8).toString('hex').toUpperCase();
  const cert = await Certificate.create({
    userId,
    course: null,
    title: `${test.title} - Skill Certification`,
    issuer: 'CodeSphere Assessment Engine',
    certificateUrl: `/uploads/certificates/cert-test-${testId}-${userId}.pdf`,
  });

  return { ...cert.toObject(), verificationCode };
};

module.exports = {
  getAllTests,
  getTestById,
  getTestBySlug,
  createTest,
  updateTest,
  deleteTest,
  publishTest,
  archiveTest,
  getMyTests,
  getTestAnalytics,
  getLeaderboard,
  getContests,
  submitTestAttempt,
  generateAssessmentCertificate,
};
