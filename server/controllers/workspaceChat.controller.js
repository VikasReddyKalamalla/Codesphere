const WorkspaceChat = require('../models/WorkspaceChat');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/apiResponse');
const { assertWorkspaceMember } = require('../utils/workspaceAccess');

const assertMember = (workspaceId, userId) => assertWorkspaceMember(workspaceId, userId);

// GET /api/workspaces/:id/chats
const getChats = asyncHandler(async (req, res) => {
  const { id: workspaceId } = req.params;
  const { limit = 50, before } = req.query;

  await assertMember(workspaceId, req.user._id);

  const query = { workspaceId };
  if (before) {
    query.createdAt = { $lt: new Date(before) };
  }

  const chats = await WorkspaceChat.find(query)
    .populate('sender', 'fullName username avatar')
    .sort({ createdAt: -1 })
    .limit(Number(limit));

  return successResponse(res, 200, 'Chats fetched successfully', { chats: chats.reverse() });
});

// PUT /api/workspaces/:id/chats/:chatId/pin
const togglePinChat = asyncHandler(async (req, res) => {
  const { id: workspaceId, chatId } = req.params;
  await assertMember(workspaceId, req.user._id);

  const chat = await WorkspaceChat.findOne({ _id: chatId, workspaceId });
  if (!chat) {
    const err = new Error('Chat message not found');
    err.statusCode = 404;
    throw err;
  }

  chat.isPinned = !chat.isPinned;
  await chat.save();

  return successResponse(res, 200, chat.isPinned ? 'Message pinned' : 'Message unpinned', { chat });
});

// GET /api/workspaces/:id/chats/search
const searchChats = asyncHandler(async (req, res) => {
  const { id: workspaceId } = req.params;
  const { query } = req.query;

  await assertMember(workspaceId, req.user._id);

  if (!query) {
    return successResponse(res, 200, 'Search query is empty', { chats: [] });
  }

  const escaped = String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const chats = await WorkspaceChat.find({
    workspaceId,
    content: new RegExp(escaped, 'i')
  })
    .populate('sender', 'fullName username avatar')
    .sort({ createdAt: -1 })
    .limit(50);

  return successResponse(res, 200, 'Search completed', { chats });
});

module.exports = {
  getChats,
  togglePinChat,
  searchChats
};
