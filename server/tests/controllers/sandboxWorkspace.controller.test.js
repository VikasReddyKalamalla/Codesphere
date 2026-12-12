const request = require('supertest');
const { EventEmitter } = require('events');
const axios = require('axios');

const mockSpawn = jest.fn();
jest.mock('child_process', () => {
  const actual = jest.requireActual('child_process');
  return {
    ...actual,
    spawn: (...args) => mockSpawn(...args),
  };
});

jest.mock('../../middlewares/auth.middleware', () => ({
  protect: (req, res, next) => {
    req.user = { _id: '507f1f77bcf86cd799439011', role: 'student' };
    next();
  },
  optionalAuth: (req, res, next) => next(),
}));

jest.mock('../../models/SandboxProject', () => ({
  findById: jest.fn(() => ({
    lean: jest.fn().mockResolvedValue({
      _id: '507f1f77bcf86cd799439012',
      title: 'Build a REST API with Node.js & Express',
      category: 'Backend & APIs',
      pitch: 'Construct a REST API server.',
      points: 300,
      technologyStack: ['Node.js', 'Express', 'MongoDB', 'JWT'],
    }),
  })),
}));

jest.mock('../../models/UserSandboxWorkspace', () => ({
  findOneAndUpdate: jest.fn().mockResolvedValue({}),
  find: jest.fn(() => ({ sort: jest.fn().mockResolvedValue([]) })),
}));

const app = require('../../app');

const createMockSpawnProc = (exitCode, stderrMsg = '') => {
  const proc = new EventEmitter();
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.stdin = {
    write: jest.fn(),
    end: jest.fn(() => {
      process.nextTick(() => {
        if (stderrMsg) proc.stderr.emit('data', Buffer.from(stderrMsg));
        proc.emit('close', exitCode);
      });
    }),
  };
  return proc;
};

describe('Sandbox Workspace Controller', () => {
  const origPublicUrl = process.env.CODE_SERVER_PUBLIC_URL;
  const origApiUrl = process.env.CODE_SERVER_API_URL;

  afterEach(() => {
    mockSpawn.mockReset();
    jest.restoreAllMocks();
    if (origPublicUrl === undefined) delete process.env.CODE_SERVER_PUBLIC_URL;
    else process.env.CODE_SERVER_PUBLIC_URL = origPublicUrl;
    if (origApiUrl === undefined) delete process.env.CODE_SERVER_API_URL;
    else process.env.CODE_SERVER_API_URL = origApiUrl;
  });

  it('initializes workspace on remote Render code-server via HTTP gateway when CODE_SERVER_PUBLIC_URL is set', async () => {
    process.env.CODE_SERVER_PUBLIC_URL = 'https://codesphere-code-server.onrender.com';
    const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({
      data: {
        ok: true,
        folderPath: '/home/coder/users/user_507f1f77bcf86cd799439011/workspaces/REMOTE-REST-WS',
      },
    });

    const res = await request(app)
      .post('/api/sandbox/507f1f77bcf86cd799439012/workspace/init')
      .send({ workspaceName: 'REMOTE-REST-WS' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.mode).toBe('code-server');
    expect(res.body.data.iframeUrl).toBe(
      'https://codesphere-code-server.onrender.com/?folder=/home/coder/users/user_507f1f77bcf86cd799439011/workspaces/REMOTE-REST-WS'
    );
    expect(postSpy).toHaveBeenCalledTimes(1);
    const [, sentPayload] = postSpy.mock.calls[0];
    expect(sentPayload.starterFiles.map((f) => f.name)).toEqual(['server.js', 'package.json', 'README.md']);
  });

  it('returns code-server mode and localhost iframeUrl when local Docker code-server succeeds', async () => {
    delete process.env.CODE_SERVER_PUBLIC_URL;
    delete process.env.CODE_SERVER_API_URL;
    mockSpawn.mockImplementation(() => createMockSpawnProc(0));

    const res = await request(app)
      .post('/api/sandbox/507f1f77bcf86cd799439012/workspace/init')
      .send({ workspaceName: 'TEST-DOCKER-WS' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.mode).toBe('code-server');
    expect(res.body.data.iframeUrl).toContain('http://localhost:8107/?folder=');
    expect(res.body.data.iframeUrl).toContain('TEST-DOCKER-WS');
  });

  it('returns 503 without redirecting to /codex when neither remote nor local code-server is available', async () => {
    delete process.env.CODE_SERVER_PUBLIC_URL;
    delete process.env.CODE_SERVER_API_URL;
    mockSpawn.mockImplementation(() => createMockSpawnProc(1, 'docker: not found'));

    const res = await request(app)
      .post('/api/sandbox/507f1f77bcf86cd799439012/workspace/init')
      .send({ workspaceName: 'MISSING-WS' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/VS Code Web container is unavailable/i);
  });
});
