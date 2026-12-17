const bcrypt = require('bcryptjs');
const generateToken = require('../utils/generateToken');
const User = require('../models/User');

const isPlaceholderAvatar = (url = '') => {
  const s = String(url || '').trim();
  if (!s) return true;
  if (/^\/?[a-zA-Z]:\//.test(s)) return true;
  return (
    s.includes('ui-avatars.com') ||
    s.includes('api.dicebear.com')
  );
};

const normalizeAvatarUrl = (url = '') => {
  const s = String(url || '').trim();
  if (!s || s === 'null' || s === 'undefined') return '';
  const normalized = s.replace(/\\/g, '/');
  const uploadsIdx = normalized.lastIndexOf('/uploads/');
  if (uploadsIdx !== -1 && /^\/?[a-zA-Z]:\//.test(normalized)) {
    return normalized.slice(uploadsIdx);
  }
  return normalized;
};

/**
 * Return a safe public user object (no password, no internal flags).
 */
const sanitizeUser = (user) => ({
  _id:               user._id,
  fullName:          user.fullName,
  username:          user.username,
  email:             user.email,
  phone:             user.phone,
  avatar:            normalizeAvatarUrl(user.avatar),
  bio:               user.bio,
  website:           user.website,
  location:          user.location,
  role:              user.role,
  plan:              user.plan,
  isInstructor:      user.isInstructor,
  applicationStatus: user.applicationStatus,
  isVerified:        user.isVerified,
  isActive:          user.isActive,
  dayStreak:         user.dayStreak || 0,
  totalContributions:user.totalContributions || 0,
  achievementPoints: user.achievementPoints || 0,
  createdAt:         user.createdAt,
});

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

// ─── Register ─────────────────────────────────────────────────────────────────
const register = async ({ fullName, username, email, password, role = 'student' }) => {
  if (!fullName || !username || !email || !password) {
    throw createError('Full name, username, email, and password are required', 400);
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanUsername = username.trim().toLowerCase();
  const cleanPassword = password.trim();

  if (cleanPassword.length < 6) {
    throw createError('Password must be at least 6 characters long', 400);
  }

  // Check for duplicate email
  const emailExists = await User.findOne({ email: cleanEmail });
  if (emailExists) throw createError('Email is already registered. Please sign in.', 409);

  // Check for duplicate username
  const usernameExists = await User.findOne({ username: cleanUsername });
  if (usernameExists) throw createError('Username is already taken. Please choose another.', 409);

  // Hash password
  const hashedPassword = await bcrypt.hash(cleanPassword, 12);

  // Create user
  const user = await User.create({
    fullName: fullName.trim(),
    username: cleanUsername,
    email: cleanEmail,
    password: hashedPassword,
    role: role || 'student',
  });

  const token = generateToken(user);
  return { token, user: sanitizeUser(user) };
};

// ─── Login ────────────────────────────────────────────────────────────────────
const login = async ({ email, password }) => {
  if (!email || !password) {
    throw createError('Email (or username) and password are required', 400);
  }

  const cleanEmail = email.trim().toLowerCase();
  const rawPassword = password;
  const cleanPassword = password.trim();

  // Find user by either email or username
  let user = await User.findOne({
    $or: [
      { email: cleanEmail },
      { username: cleanEmail }
    ]
  }).select('+password');

  // Require existing user
  if (!user) {
    throw createError('Invalid email or password', 401);
  }

  if (!user.isActive) {
    throw createError('Your account has been deactivated. Please contact support.', 403);
  }

  let isMatch = false;

  try {
    isMatch = await bcrypt.compare(cleanPassword, user.password);
  } catch (err) {
    isMatch = false;
  }

  if (!isMatch && rawPassword !== cleanPassword) {
    try {
      isMatch = await bcrypt.compare(rawPassword, user.password);
    } catch (err) {
      isMatch = false;
    }
  }

  if (!isMatch) {
    throw createError('Invalid email or password', 401);
  }

  const { recordUserActivity } = require('./activity.service');
  await recordUserActivity(user._id, { module: 'Auth', action: 'daily_login' }).catch(() => {});

  const token = generateToken(user);
  return { token, user: sanitizeUser(user) };
};

// ─── Get Current User ─────────────────────────────────────────────────────────
const getMe = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw createError('User not found', 404);
  return sanitizeUser(user);
};

// ─── Update Profile ───────────────────────────────────────────────────────────
const ALLOWED_PROFILE_FIELDS = ['fullName', 'username', 'phone', 'avatar', 'bio', 'website', 'location', 'skills'];

const updateProfile = async (userId, body = {}) => {
  const allowedUpdates = {};
  for (const field of ALLOWED_PROFILE_FIELDS) {
    if (body[field] !== undefined) {
      allowedUpdates[field] = body[field];
    }
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: allowedUpdates },
    { new: true, runValidators: true }
  );

  if (!user) throw createError('User not found', 404);
  return sanitizeUser(user);
};

// ─── Google / Firebase Auth ──────────────────────────────────────────────────
const googleAuth = async ({ email, fullName, avatar, googleId }) => {
  if (!email) {
    throw createError('Email is required for Google authentication', 400);
  }

  const cleanEmail = String(email).trim().toLowerCase();
  let user = await User.findOne({ email: cleanEmail });

  const incomingAvatar = normalizeAvatarUrl(avatar);

  if (user) {
    let updated = false;
    const currentAvatar = normalizeAvatarUrl(user.avatar);
    if (currentAvatar !== user.avatar) {
      user.avatar = currentAvatar;
      updated = true;
    }
    const isCustomUploadedAvatar = currentAvatar.startsWith('/uploads/') || currentAvatar.includes('cloudinary.com');
    if (
      incomingAvatar &&
      !isPlaceholderAvatar(incomingAvatar) &&
      (!currentAvatar || isPlaceholderAvatar(currentAvatar) || !isCustomUploadedAvatar)
    ) {
      if (user.avatar !== incomingAvatar) {
        user.avatar = incomingAvatar;
        updated = true;
      }
    }
    if (fullName && !user.fullName) {
      user.fullName = fullName;
      updated = true;
    }
    if (updated) {
      await user.save().catch(() => null);
    }
  } else {
    const rawName = fullName || cleanEmail.split('@')[0];
    let username = cleanEmail.split('@')[0].replace(/[^a-z0-9]+/g, '_');
    const existingUserWithUsername = await User.findOne({ username });
    if (existingUserWithUsername) {
      username = `${username}_${Math.floor(100 + Math.random() * 900)}`;
    }

    const role = 'student';

    const hashedPassword = await bcrypt.hash(googleId || 'GoogleOAuthPass123!', 12);

    user = await User.create({
      fullName: rawName,
      username,
      email: cleanEmail,
      password: hashedPassword,
      avatar: incomingAvatar || '',
      role,
      plan: 'free',
      isVerified: true,
      isActive: true,
    });
  }

  if (user.isActive === false) {
    throw createError('Your account has been deactivated', 403);
  }

  const { recordUserActivity } = require('./activity.service');
  await recordUserActivity(user._id, {
    module: 'Auth',
    action: 'daily_login',
    metadata: { title: 'Signed in with Google', category: 'done', path: '/dashboard' },
  }).catch(() => {});

  const token = generateToken(user);
  return { token, user: sanitizeUser(user) };
};

// ─── 2FA / TOTP Security ──────────────────────────────────────────────────────
const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const generateBase32Secret = (length = 32) => {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += BASE32_ALPHABET[bytes[i] % BASE32_ALPHABET.length];
  }
  return out;
};

const decodeBase32 = (secret) => {
  const clean = String(secret || '').toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = '';
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) return null;
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
};

const computeTotpCode = (secretBuf, counter) => {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
};

const verifyTotpToken = (secret, token) => {
  const code = String(token || '').trim();
  if (!/^\d{6}$/.test(code)) return false;
  const secretBuf = decodeBase32(secret) || Buffer.from(String(secret), 'hex');
  if (!secretBuf || secretBuf.length === 0) return false;
  const step = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -1; delta <= 1; delta++) {
    if (computeTotpCode(secretBuf, step + delta) === code) {
      return true;
    }
  }
  return false;
};

/**
 * Generate 2FA TOTP Secret & QR code setup URL for Google Authenticator.
 */
const generate2FASecret = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw createError('User not found', 404);

  const secret = generateBase32Secret(32);
  const otpauthUrl = `otpauth://totp/CodeSphere:${encodeURIComponent(user.email)}?secret=${secret}&issuer=CodeSphere`;

  user.twoFactorSecret = secret;
  await user.save();

  return {
    secret,
    otpauthUrl,
    message: 'Scan OTP Auth URL in Google Authenticator or Authy to complete 2FA setup.',
  };
};

/**
 * Verify 6-digit TOTP code & enable 2FA on account.
 */
const verifyAndEnable2FA = async (userId, token) => {
  const user = await User.findById(userId).select('+twoFactorSecret');
  if (!user) throw createError('User not found', 404);
  if (!user.twoFactorSecret) throw createError('2FA setup has not been initialized', 400);

  if (!verifyTotpToken(user.twoFactorSecret, token)) {
    throw createError('Invalid or expired 6-digit 2FA verification code', 400);
  }

  user.twoFactorEnabled = true;
  await user.save();

  return { twoFactorEnabled: true, message: 'Two-Factor Authentication (2FA) successfully enabled on your account.' };
};

// ─── Password Reset & SMTP Email Verification ─────────────────────────────────
/**
 * Request password reset token.
 */
const requestPasswordReset = async (email) => {
  const cleanEmail = String(email).trim().toLowerCase();
  const user = await User.findOne({ email: cleanEmail });
  if (!user) throw createError('No account found with this email address', 404);

  const resetToken = crypto.randomBytes(32).toString('hex');
  user.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
  user.passwordResetExpires = Date.now() + 60 * 60 * 1000; // 1 hour validity

  await user.save();

  return {
    message: 'Password reset instructions sent to email',
    resetToken, // for dev/testing testing return
  };
};

/**
 * Reset password with token.
 */
const resetPasswordWithToken = async (resetToken, newPassword) => {
  if (!newPassword || newPassword.length < 6) {
    throw createError('New password must be at least 6 characters', 400);
  }

  const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');
  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  if (!user) throw createError('Password reset token is invalid or has expired', 400);

  user.password = await bcrypt.hash(newPassword.trim(), 12);
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  return { message: 'Password reset successfully. You may now log in.' };
};

const revokedTokens = new Set();
const cache = require('../config/cache');

const revokeToken = async (token) => {
  if (!token) return false;
  revokedTokens.add(token);
  await cache.set(`token:revoked:${token}`, true, 86400).catch(() => {});
  return true;
};

const isTokenRevoked = async (token) => {
  if (!token) return false;
  if (revokedTokens.has(token)) return true;
  const inCache = await cache.get(`token:revoked:${token}`);
  return !!inCache;
};

const changePassword = async (userId, currentPassword, newPassword) => {
  if (!currentPassword || !newPassword) {
    throw createError('Current password and new password are required', 400);
  }
  if (String(newPassword).trim().length < 6) {
    throw createError('New password must be at least 6 characters', 400);
  }

  const user = await User.findById(userId).select('+password');
  if (!user) throw createError('User not found', 404);

  const isMatch = await bcrypt.compare(String(currentPassword), user.password).catch(() => false);
  if (!isMatch) throw createError('Current password is incorrect', 400);

  user.password = await bcrypt.hash(String(newPassword).trim(), 12);
  await user.save();
  return { message: 'Password updated successfully' };
};

const resendVerification = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw createError('User not found', 404);
  if (user.isVerified) return { message: 'Email is already verified', alreadyVerified: true };

  const code = String(crypto.randomInt(100000, 999999));
  user.emailVerificationToken = crypto.createHash('sha256').update(code).digest('hex');
  await user.save();
  return { message: 'Verification code generated', code };
};

const verifyEmailCode = async (userId, code) => {
  const cleanCode = String(code || '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw createError('Please enter a valid 6-digit verification code', 400);
  }
  const user = await User.findById(userId).select('+emailVerificationToken');
  if (!user) throw createError('User not found', 404);
  if (user.isVerified) return { message: 'Email already verified', user: sanitizeUser(user) };

  const hashed = crypto.createHash('sha256').update(cleanCode).digest('hex');
  if (!user.emailVerificationToken || user.emailVerificationToken !== hashed) {
    throw createError('Invalid verification code', 400);
  }
  user.isVerified = true;
  user.emailVerificationToken = undefined;
  await user.save();
  return { message: 'Email verified successfully', user: sanitizeUser(user) };
};

const deactivateAccount = async (userId) => {
  const user = await User.findByIdAndUpdate(userId, { isActive: false }, { new: true });
  if (!user) throw createError('User not found', 404);
  return { message: 'Account deactivated successfully' };
};

const deleteAccount = async (userId) => {
  const user = await User.findByIdAndDelete(userId);
  if (!user) throw createError('User not found', 404);
  return { message: 'Account deleted permanently' };
};

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  googleAuth,
  generate2FASecret,
  verifyAndEnable2FA,
  requestPasswordReset,
  resetPasswordWithToken,
  changePassword,
  resendVerification,
  verifyEmailCode,
  deactivateAccount,
  deleteAccount,
  revokeToken,
  isTokenRevoked,
};
