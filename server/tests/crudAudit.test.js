const mongoose = require('mongoose');
const errorMiddleware = require('../middlewares/error.middleware');
const User = require('../models/User');
const Payment = require('../models/Payment');
const BillingHistory = require('../models/BillingHistory');
const UserSubscription = require('../models/UserSubscription');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const Instructor = require('../models/Instructor');
const backupService = require('../services/backup.service');
const instructorCertificateService = require('../services/instructorCertificate.service');
const { assertWorkspaceMember } = require('../utils/workspaceAccess');
const profileService = require('../services/profile.service');
const authService = require('../services/auth.service');
const activityService = require('../services/activity.service');
const ActivityLog = require('../models/ActivityLog');

const mockRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('CRUD & Security Audit Regressions', () => {
  describe('errorMiddleware', () => {
    it('handles duplicate key error safely even when keyValue is undefined', () => {
      const res = mockRes();
      errorMiddleware(
        { code: 11000, message: 'Duplicate key' },
        { method: 'POST', originalUrl: '/api/test' },
        res,
        jest.fn()
      );
      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        message: 'Field already exists',
      });
    });

    it('returns 400 for Mongoose CastError', () => {
      const res = mockRes();
      errorMiddleware(
        { name: 'CastError', path: 'id', value: 'bad-id', message: 'Cast failed' },
        { method: 'GET', originalUrl: '/api/test/bad-id' },
        res,
        jest.fn()
      );
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('returns 422 for ValidationError even when errors.source is present', () => {
      const res = mockRes();
      errorMiddleware(
        {
          name: 'ValidationError',
          message: 'Validation failed',
          errors: { source: { message: 'Source is required' } },
        },
        { method: 'POST', originalUrl: '/api/events' },
        res,
        jest.fn()
      );
      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        message: 'Source is required',
      });
    });
  });

  describe('Model Schema Enums & Fields', () => {
    const fakeId = new mongoose.Types.ObjectId();

    it('accepts all supported User.plan values', () => {
      for (const plan of ['free', 'standard', 'premium', 'student_pro', 'professional', 'team', 'enterprise']) {
        const u = new User({
          fullName: 'Test User',
          username: `user_${plan}`,
          email: `${plan}@example.com`,
          plan,
        });
        expect(u.validateSync()?.errors?.plan).toBeUndefined();
      }
    });

    it('accepts stripe, razorpay, and paypal in Payment.paymentMethod', () => {
      for (const paymentMethod of ['stripe', 'razorpay', 'paypal', 'upi', 'card']) {
        const p = new Payment({ userId: fakeId, amount: 100, paymentMethod });
        expect(p.validateSync()).toBeUndefined();
      }
    });

    it('accepts quarterly billingCycle in BillingHistory', () => {
      const bh = new BillingHistory({
        userId: fakeId,
        subscriptionId: fakeId,
        planId: fakeId,
        billingCycle: 'quarterly',
      });
      expect(bh.validateSync()).toBeUndefined();
    });

    it('accepts past_due status, custom planName, and stripeSubscriptionId in UserSubscription', () => {
      const sub = new UserSubscription({
        userId: fakeId,
        planId: fakeId,
        planName: 'custom_enterprise_tier',
        status: 'past_due',
        stripeSubscriptionId: 'sub_12345',
        startDate: new Date(),
        endDate: new Date(Date.now() + 86400000),
      });
      expect(sub.validateSync()).toBeUndefined();
    });

    it('allows custom SubscriptionPlan names', () => {
      const plan = new SubscriptionPlan({
        name: 'custom_team_alpha',
        displayName: 'Custom Team Alpha',
        monthlyPrice: 29,
      });
      expect(plan.validateSync()).toBeUndefined();
    });
  });

  describe('Security & Validation Guards', () => {
    it('blocks path traversal in backupService.restoreFromBackup', async () => {
      await expect(backupService.restoreFromBackup('../../etc/passwd')).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it('rejects invalid studentId in instructorCertificateService.getIssuedCertificates', async () => {
      jest.spyOn(Instructor, 'findOne').mockResolvedValueOnce({
        _id: new mongoose.Types.ObjectId(),
      });
      await expect(
        instructorCertificateService.getIssuedCertificates(new mongoose.Types.ObjectId(), {
          studentId: 'not-an-object-id',
        })
      ).rejects.toMatchObject({ statusCode: 400 });
      jest.restoreAllMocks();
    });

    it('rejects invalid workspaceId in assertWorkspaceMember', async () => {
      await expect(assertWorkspaceMember('bad-id', 'user123')).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });

  describe('Profile & Google Auth Avatar Normalization', () => {
    beforeEach(() => {
      jest.spyOn(activityService, 'recordUserActivity').mockResolvedValue(null);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('stores normalized /uploads/avatar/<filename> URL instead of raw OS file path', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const updateSpy = jest.spyOn(User, 'findByIdAndUpdate').mockReturnValue({
        select: jest.fn().mockResolvedValue({ _id: fakeId, avatar: '/uploads/avatar/pic-123.png' }),
      });

      const updated = await profileService.uploadAvatar(fakeId, {
        path: 'd:\\PROJECTS\\Codesphere\\server\\uploads\\avatar\\pic-123.png',
        filename: 'pic-123.png',
      });

      expect(updateSpy).toHaveBeenCalledWith(
        fakeId,
        { avatar: '/uploads/avatar/pic-123.png' },
        { new: true }
      );
      expect(updated.avatar).toBe('/uploads/avatar/pic-123.png');
    });

    it('updates user avatar on Google login when existing avatar is a placeholder or broken path', async () => {
      const saveMock = jest.fn().mockResolvedValue(true);
      const mockUser = {
        _id: new mongoose.Types.ObjectId(),
        fullName: 'Google Tester',
        username: 'googletester',
        email: 'tester@gmail.com',
        avatar: 'https://ui-avatars.com/api/?name=Google+Tester',
        role: 'student',
        plan: 'free',
        isActive: true,
        save: saveMock,
      };
      jest.spyOn(User, 'findOne').mockResolvedValue(mockUser);

      const res = await authService.googleAuth({
        email: 'tester@gmail.com',
        fullName: 'Google Tester',
        avatar: 'https://lh3.googleusercontent.com/a/real-photo=s96-c',
        googleId: 'uid_google_123',
      });

      expect(saveMock).toHaveBeenCalled();
      expect(res.user.avatar).toBe('https://lh3.googleusercontent.com/a/real-photo=s96-c');
    });

    it('preserves user custom uploaded /uploads/avatar photo when signing in with Google', async () => {
      const saveMock = jest.fn().mockResolvedValue(true);
      const mockUser = {
        _id: new mongoose.Types.ObjectId(),
        fullName: 'Custom Avatar User',
        username: 'customuser',
        email: 'custom@gmail.com',
        avatar: '/uploads/avatar/custom-99.png',
        role: 'student',
        plan: 'free',
        isActive: true,
        save: saveMock,
      };
      jest.spyOn(User, 'findOne').mockResolvedValue(mockUser);

      const res = await authService.googleAuth({
        email: 'custom@gmail.com',
        fullName: 'Custom Avatar User',
        avatar: 'https://lh3.googleusercontent.com/a/google-photo=s96-c',
        googleId: 'uid_custom_123',
      });

      expect(res.user.avatar).toBe('/uploads/avatar/custom-99.png');
    });
  });

  describe('Activity & Streak Feature Breakdown', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('accepts newly added feature modules in ActivityLog schema', () => {
      const fakeId = new mongoose.Types.ObjectId();
      for (const mod of ['Sandbox', 'DSA', 'Resources', 'Events', 'Profile', 'Leaderboard', 'Subscription', 'IDE']) {
        const doc = new ActivityLog({ user: fakeId, module: mod, action: 'opened_feature', dateKey: '2026-12-17' });
        expect(doc.validateSync()).toBeUndefined();
      }
    });

    it('aggregates opened features, item counts, and done actions per day', async () => {
      const now = new Date('2026-12-17T08:00:00.000Z');
      const mockLogs = [
        { _id: new mongoose.Types.ObjectId(), module: 'Sandbox', action: 'opened_feature', metadata: { title: 'Opened Sandbox Studio', path: '/sandbox', category: 'opened' }, dateKey: '2026-12-17', createdAt: now },
        { _id: new mongoose.Types.ObjectId(), module: 'Sandbox', action: 'opened_feature', metadata: { title: 'Opened Sandbox Studio', path: '/sandbox', category: 'opened' }, dateKey: '2026-12-17', createdAt: now },
        { _id: new mongoose.Types.ObjectId(), module: 'DSA', action: 'solved_dsa_problem', metadata: { title: 'Solved DSA: Two Sum', path: '/dsa/problem/two-sum', category: 'done' }, dateKey: '2026-12-17', createdAt: now },
      ];

      jest.spyOn(ActivityLog, 'find').mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue(mockLogs),
          }),
        }),
      });

      const dayDetails = await activityService.getDayActivityDetails(new mongoose.Types.ObjectId(), '2026-12-17');

      expect(dayDetails.date).toBe('2026-12-17');
      expect(dayDetails.totalCount).toBe(3);
      expect(dayDetails.openedCount).toBe(2);
      expect(dayDetails.doneCount).toBe(1);
      expect(dayDetails.modules).toEqual([
        { module: 'Sandbox', count: 2, openedCount: 2, doneCount: 0 },
        { module: 'DSA', count: 1, openedCount: 0, doneCount: 1 },
      ]);
      expect(dayDetails.items.find((i) => i.path === '/sandbox')?.count).toBe(2);
      expect(dayDetails.events).toHaveLength(3);
    });
  });
});
