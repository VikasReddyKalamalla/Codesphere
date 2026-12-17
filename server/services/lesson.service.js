const Lesson = require('../models/Lesson');
const Module = require('../models/Module');
const LearningPath = require('../models/LearningPath');

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

// ─── GET LESSONS BY MODULE ────────────────────────────────────────────────────
const getLessonsByModule = async (moduleId) => {
  const mod = await Module.findById(moduleId);
  if (!mod) throw createError('Module not found', 404);

  return Lesson.find({ moduleId }).sort({ order: 1 });
};

// ─── GET LESSON BY ID ─────────────────────────────────────────────────────────
const getLessonById = async (id) => {
  const lesson = await Lesson.findById(id).populate('moduleId', 'title learningPathId');
  if (!lesson) throw createError('Lesson not found', 404);
  return lesson;
};

const assertModulePathOwnerOrAdmin = async (mod, userId, userRole) => {
  if (!mod?.learningPathId || !userRole || userRole === 'admin' || !userId) return;
  const path = await LearningPath.findById(mod.learningPathId).select('createdBy').lean();
  if (path?.createdBy && path.createdBy.toString() !== userId.toString()) {
    throw createError('You are not authorized to modify lessons in this learning path', 403);
  }
};

// ─── CREATE ───────────────────────────────────────────────────────────────────
const createLesson = async (body, userId, userRole) => {
  const { moduleId, title, type, order } = body;
  if (!moduleId) throw createError('moduleId is required', 400);
  if (!title)    throw createError('Title is required', 400);
  if (!type)     throw createError('Type is required', 400);
  if (!order)    throw createError('Order is required', 400);

  // Verify parent module exists & ownership
  const mod = await Module.findById(moduleId);
  if (!mod) throw createError('Module not found', 404);
  await assertModulePathOwnerOrAdmin(mod, userId, userRole);

  const lesson = await Lesson.create(body);

  // Push lesson reference into Module
  await Module.findByIdAndUpdate(moduleId, {
    $push: { lessons: lesson._id },
    $inc:  { duration: lesson.duration || 0 },
  });

  return lesson;
};

// ─── UPDATE ───────────────────────────────────────────────────────────────────
const updateLesson = async (id, body, userId, userRole) => {
  const lesson = await Lesson.findById(id);
  if (!lesson) throw createError('Lesson not found', 404);

  const mod = await Module.findById(lesson.moduleId);
  if (mod) {
    await assertModulePathOwnerOrAdmin(mod, userId, userRole);
  }

  const prevDuration = Number(lesson.duration) || 0;
  // Prevent re-assigning parent module
  delete body.moduleId;

  const updated = await Lesson.findByIdAndUpdate(id, body, { new: true, runValidators: true });
  if (updated && body.duration !== undefined) {
    const nextDuration = Number(updated.duration) || 0;
    const diff = nextDuration - prevDuration;
    if (diff !== 0) {
      await Module.findByIdAndUpdate(lesson.moduleId, { $inc: { duration: diff } });
    }
  }
  return updated;
};

// ─── DELETE ───────────────────────────────────────────────────────────────────
const deleteLesson = async (id, userId, userRole) => {
  const lesson = await Lesson.findById(id);
  if (!lesson) throw createError('Lesson not found', 404);

  const mod = await Module.findById(lesson.moduleId);
  if (mod) {
    await assertModulePathOwnerOrAdmin(mod, userId, userRole);
  }

  // Remove lesson reference from Module and subtract duration
  await Module.findByIdAndUpdate(lesson.moduleId, {
    $pull: { lessons: lesson._id },
    $inc:  { duration: -(lesson.duration || 0) },
  });

  await lesson.deleteOne();
};

module.exports = { getLessonsByModule, getLessonById, createLesson, updateLesson, deleteLesson };
