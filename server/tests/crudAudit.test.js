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
});
