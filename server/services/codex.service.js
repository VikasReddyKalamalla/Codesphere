const SandboxProject = require('../models/SandboxProject');

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const getAllProjects = async (query = {}) => {
  const filter = {};
  if (query.category) filter.category = query.category;
  if (query.difficulty) filter.difficulty = query.difficulty;
  return SandboxProject.find(filter).sort({ createdAt: -1 });
};

const getProjectById = async (id) => {
  const project = await SandboxProject.findById(id);
  if (!project) throw createError('Codex project not found', 404);
  return project;
};

const createProject = async (data, userId) => {
  const { title } = data || {};
  if (!title || !String(title).trim()) throw createError('Project title is required', 400);
  const existing = await SandboxProject.findOne({ title: String(title).trim() });
  if (existing) throw createError('A project with this title already exists', 409);
  return SandboxProject.create({ ...data, title: String(title).trim(), instructor: data.instructor || userId });
};

const updateProject = async (id, data = {}, userId, userRole) => {
  const project = await SandboxProject.findById(id);
  if (!project) throw createError('Codex project not found', 404);
  if (userId && project.instructor && String(project.instructor) !== String(userId) && userRole !== 'admin') {
    throw createError('Not authorized to update this project', 403);
  }
  const { instructor: _inst, ...safeData } = data;
  return SandboxProject.findByIdAndUpdate(id, safeData, { new: true, runValidators: true });
};

const deleteProject = async (id, userId, userRole) => {
  const project = await SandboxProject.findById(id);
  if (!project) throw createError('Codex project not found', 404);
  if (userId && project.instructor && String(project.instructor) !== String(userId) && userRole !== 'admin') {
    throw createError('Not authorized to delete this project', 403);
  }
  await project.deleteOne();
  return project;
};

module.exports = { getAllProjects, getProjectById, createProject, updateProject, deleteProject };
