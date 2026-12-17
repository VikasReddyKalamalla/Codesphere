const asyncHandler           = require('../utils/asyncHandler');
const { successResponse }    = require('../utils/apiResponse');
const authService            = require('../services/auth.service');

// POST /api/auth/register
const register = asyncHandler(async (req, res) => {
  const data = await authService.register(req.body);
  return successResponse(res, 201, 'Account created successfully', data);
});

// POST /api/auth/login
const login = asyncHandler(async (req, res) => {
  const data = await authService.login(req.body);
  return successResponse(res, 200, 'Login successful', data);
});

// GET /api/auth/me  (protected)
const getMe = asyncHandler(async (req, res) => {
  const data = await authService.getMe(req.user._id);
  return successResponse(res, 200, 'User fetched successfully', data);
});

// PUT /api/auth/profile  (protected)
const updateProfile = asyncHandler(async (req, res) => {
  const data = await authService.updateProfile(req.user._id, req.body);
  return successResponse(res, 200, 'Profile updated successfully', data);
});

// POST /api/auth/google
const googleAuth = asyncHandler(async (req, res) => {
  const data = await authService.googleAuth(req.body);
  return successResponse(res, 200, 'Google login successful', data);
});

// POST /api/auth/logout  (protected)
const logout = asyncHandler(async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  if (token) {
    await authService.revokeToken(token);
  }
  return successResponse(res, 200, 'Logged out successfully');
});

// POST /api/auth/2fa/setup (protected)
const setup2FA = asyncHandler(async (req, res) => {
  const data = await authService.generate2FASecret(req.user._id);
  return successResponse(res, 200, '2FA setup secret generated', data);
});

// POST /api/auth/2fa/verify (protected)
const verify2FA = asyncHandler(async (req, res) => {
  const data = await authService.verifyAndEnable2FA(req.user._id, req.body.token);
  return successResponse(res, 200, '2FA enabled successfully', data);
});

// POST /api/auth/forgot-password
const forgotPassword = asyncHandler(async (req, res) => {
  const data = await authService.requestPasswordReset(req.body.email);
  return successResponse(res, 200, 'Password reset instructions sent', data);
});

// POST /api/auth/reset-password
const resetPassword = asyncHandler(async (req, res) => {
  const data = await authService.resetPasswordWithToken(req.body.token, req.body.newPassword);
  return successResponse(res, 200, 'Password reset successful', data);
});

// PUT /api/auth/change-password (protected)
const changePassword = asyncHandler(async (req, res) => {
  const data = await authService.changePassword(
    req.user._id,
    req.body.currentPassword,
    req.body.newPassword
  );
  return successResponse(res, 200, data.message, data);
});

// POST /api/auth/verify-email (protected)
const verifyEmail = asyncHandler(async (req, res) => {
  const data = await authService.verifyEmailCode(req.user._id, req.body.code);
  return successResponse(res, 200, data.message, data);
});

// POST /api/auth/resend-verification (protected)
const resendVerification = asyncHandler(async (req, res) => {
  const data = await authService.resendVerification(req.user._id);
  return successResponse(res, 200, data.message, data);
});

// POST /api/auth/deactivate (protected)
const deactivateAccount = asyncHandler(async (req, res) => {
  const data = await authService.deactivateAccount(req.user._id);
  return successResponse(res, 200, data.message, data);
});

// DELETE /api/auth/account (protected)
const deleteAccount = asyncHandler(async (req, res) => {
  const data = await authService.deleteAccount(req.user._id);
  return successResponse(res, 200, data.message, data);
});

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  googleAuth,
  logout,
  setup2FA,
  verify2FA,
  forgotPassword,
  resetPassword,
  changePassword,
  verifyEmail,
  resendVerification,
  deactivateAccount,
  deleteAccount,
};

