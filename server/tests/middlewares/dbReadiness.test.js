const request = require('supertest');
const mongoose = require('mongoose');
const connectDB = require('../../config/db');
const app = require('../../app');

describe('Database Readiness & Proxy Rate Limiting', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    jest.restoreAllMocks();
  });

  it('should fail fast with 503 instead of buffering when MongoDB is disconnected', async () => {
    process.env.NODE_ENV = 'production';
    jest.spyOn(connectDB, 'ensureConnected').mockResolvedValue(false);

    const start = Date.now();
    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ email: 'test@example.com', password: 'Password123!' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/Database connection unavailable/i);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('should handle X-Forwarded-For proxy headers cleanly via trust proxy', async () => {
    const res = await request(app)
      .get('/api/execute/languages')
      .set('X-Forwarded-For', '203.0.113.10');

    expect(res.status).toBe(200);
    expect(mongoose.connection.readyState).toBeDefined();
  });
});
