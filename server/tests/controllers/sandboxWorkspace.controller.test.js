const request = require('supertest');
const { EventEmitter } = require('events');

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
      title: 'E-Commerce Cart Challenge',
      category: 'Frontend',
      pitch: 'Build a reactive shopping cart.',
      points: 250,
      technologyStack: ['HTML5', 'CSS3', 'JavaScript'],
    }),
  })),
}));

jest.mock('../../models/UserSandboxWorkspace', () => ({
  findOneAndUpdate: jest.fn().mockResolvedValue({}),
  find: jest.fn(() => ({ sort: jest.fn().mockResolvedValue([]) })),
}));

const SandboxProject = require('../../models/SandboxProject');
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
  afterEach(() => {
    mockSpawn.mockReset();
  });

  it('falls back to cloud-ide mode with starterFiles when Docker code-server is unavailable', async () => {
    mockSpawn.mockImplementation(() => createMockSpawnProc(1, 'docker: not found'));

    const res = await request(app)
      .post('/api/sandbox/507f1f77bcf86cd799439012/workspace/init')
      .send({ workspaceName: 'TEST-CLOUD-WS' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.mode).toBe('cloud-ide');
    expect(res.body.data.workspaceName).toBe('TEST-CLOUD-WS');
    expect(res.body.data.redirectUrl).toContain('/?sandboxWorkspace=TEST-CLOUD-WS');
    expect(Array.isArray(res.body.data.starterFiles)).toBe(true);
    expect(res.body.data.starterFiles.map((f) => f.name)).toEqual([
      'index.html',
      'script.js',
      'styles.css',
      'README.md',
    ]);
  });

  it('generates Node.js REST API starter files for backend challenges instead of shopping cart HTML', async () => {
    SandboxProject.findById.mockImplementationOnce(() => ({
      lean: jest.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439013',
        title: 'Build a REST API with Node.js & Express',
        category: 'Backend & APIs',
        pitch: 'Construct a REST API server.',
        points: 300,
        technologyStack: ['Node.js', 'Express', 'MongoDB', 'JWT'],
      }),
    }));
    mockSpawn.mockImplementation(() => createMockSpawnProc(1, 'docker: not found'));

    const res = await request(app)
      .post('/api/sandbox/507f1f77bcf86cd799439013/workspace/init')
      .send({ workspaceName: 'REST-API-WS' });

    expect(res.status).toBe(200);
    expect(res.body.data.starterFiles.map((f) => f.name)).toEqual([
      'server.js',
      'package.json',
      'README.md',
    ]);
    expect(res.body.data.starterFiles[0].content).toContain('handleRequest');
  });

  it('returns code-server mode and iframeUrl when Docker code-server succeeds', async () => {
    mockSpawn.mockImplementation(() => createMockSpawnProc(0));

    const res = await request(app)
      .post('/api/sandbox/507f1f77bcf86cd799439012/workspace/init')
      .send({ workspaceName: 'TEST-DOCKER-WS' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.mode).toBe('code-server');
    expect(res.body.data.iframeUrl).toContain('TEST-DOCKER-WS');
  });
});
