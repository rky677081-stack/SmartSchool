const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');

const healthRoutes = require('../src/routes/healthRoutes');
const authRoutes = require('../src/routes/authRoutes');
const studentRoutes = require('../src/routes/studentRoutes');
const dashboardRoutes = require('../src/routes/dashboardRoutes');
const {
  isValidEmail,
  validatePasswordStrength,
  SCHOOL_ID_REGEX,
  INVALID_SCHOOL_ID_MESSAGE,
  normalizeSchoolId,
  isValidSchoolId,
  generateSchoolId,
} = require('../src/utils/validators');
const { signAuthToken } = require('../src/utils/token');
const User = require('../src/models/User');

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/students', studentRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  return app;
}

function request(server, method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          Accept: 'application/json',
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(raw); } catch { /* ignore */ }
          resolve({ status: res.statusCode, headers: res.headers, json, raw });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('SmartSchool Backend Unit Tests (No Live DB)', () => {
  let server;
  const originalReadyState = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-unit-tests-only-must-be-long-enough-123456';
    const app = createTestApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
  });

  after(async () => {
    if (originalReadyState) {
      Object.defineProperty(mongoose.connection, 'readyState', originalReadyState);
    } else {
      delete mongoose.connection.readyState;
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('GET /api/health returns 503 when MongoDB is disconnected', async () => {
    Object.defineProperty(mongoose.connection, 'readyState', { value: 0, configurable: true });
    const res = await request(server, 'GET', '/api/health');
    assert.equal(res.status, 503);
    assert.equal(res.json.success, false);
    assert.equal(res.json.database, 'Disconnected');
  });

  it('GET /api/health returns 200 when MongoDB reports Connected', async () => {
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    const res = await request(server, 'GET', '/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.success, true);
    assert.equal(res.json.database, 'Connected');
  });

  it('POST /api/auth/login rejects missing or invalid email/password with 400', async () => {
    const resEmpty = await request(server, 'POST', '/api/auth/login', {});
    assert.equal(resEmpty.status, 400);
    assert.equal(resEmpty.json.success, false);

    const resBadEmail = await request(server, 'POST', '/api/auth/login', {
      email: 'not-an-email',
      password: 'Password@123',
    });
    assert.equal(resBadEmail.status, 400);
    assert.equal(resBadEmail.json.success, false);
  });

  it('GET /api/students requires authentication (401 without cookie)', async () => {
    const res = await request(server, 'GET', '/api/students');
    assert.equal(res.status, 401);
    assert.equal(res.json.success, false);
  });

  it('GET /api/students rejects malformed JWT cookie with 401', async () => {
    const res = await request(server, 'GET', '/api/students', null, {
      Cookie: 'smartschool_token=not.a.valid.jwt',
    });
    assert.equal(res.status, 401);
    assert.equal(res.json.success, false);
  });

  it('validators enforce email format and password strength', () => {
    assert.equal(isValidEmail('admin@school.edu'), true);
    assert.equal(isValidEmail('bad-email'), false);
    assert.ok(validatePasswordStrength('weak'));
    assert.equal(validatePasswordStrength('Strong@Pass1'), null);
  });

  it('generateSchoolId produces unique 7-character codes with allowed characters', () => {
    const generated = new Set();
    for (let i = 0; i < 200; i += 1) {
      const code = generateSchoolId();
      assert.equal(code.length, 7);
      assert.match(code, SCHOOL_ID_REGEX);
      generated.add(code);
    }
    assert.equal(generated.size, 200);
  });

  it('isValidSchoolId accepts A7K2M9Q and rejects 24-character ObjectId', () => {
    assert.equal(isValidSchoolId('A7K2M9Q'), true);
    assert.equal(isValidSchoolId('  a7k2m9q  '), true);
    assert.equal(normalizeSchoolId('  a7k2m9q  '), 'A7K2M9Q');
    assert.equal(isValidSchoolId('6767a1b2c3d4e5f60718293a'), false);
    assert.equal(isValidSchoolId('ABC123'), false);
    assert.equal(isValidSchoolId('ABC12345'), false);
  });

  it('GET /api/students rejects an old 24-char ObjectId schoolId with 400 for SUPER_ADMIN', async () => {
    const fakeSuperAdmin = new User({
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Test Super Admin',
      email: 'super@smartschool.test',
      password: 'Password@123',
      role: 'SUPER_ADMIN',
      schoolId: null,
      isActive: true,
      accountStatus: 'ACTIVE',
    });
    const token = signAuthToken(fakeSuperAdmin);
    const originalFindById = User.findById;
    User.findById = async () => fakeSuperAdmin;

    try {
      const res = await request(
        server,
        'GET',
        '/api/students?schoolId=6767a1b2c3d4e5f60718293a',
        null,
        { Cookie: `smartschool_token=${token}` }
      );
      assert.equal(res.status, 400);
      assert.equal(res.json.success, false);
      assert.equal(res.json.message, INVALID_SCHOOL_ID_MESSAGE);
    } finally {
      User.findById = originalFindById;
    }
  });

  it('GET /api/dashboard requires authentication (401 without cookie)', async () => {
    const res = await request(server, 'GET', '/api/dashboard');
    assert.equal(res.status, 401);
    assert.equal(res.json.success, false);
  });

  it('GET /api/dashboard rejects TEACHER role with 403', async () => {
    const fakeTeacher = new User({
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Test Teacher',
      email: 'teacher@smartschool.test',
      password: 'Password@123',
      role: 'TEACHER',
      schoolId: 'A7K2M9Q',
      isActive: true,
      accountStatus: 'ACTIVE',
    });
    const token = signAuthToken(fakeTeacher);
    const originalFindById = User.findById;
    User.findById = async () => fakeTeacher;

    try {
      const res = await request(server, 'GET', '/api/dashboard', null, {
        Cookie: `smartschool_token=${token}`,
      });
      assert.equal(res.status, 403);
      assert.equal(res.json.success, false);
    } finally {
      User.findById = originalFindById;
    }
  });

  it('GET /api/dashboard rejects invalid 24-char ObjectId schoolId with 400 for SUPER_ADMIN', async () => {
    const fakeSuperAdmin = new User({
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Test Super Admin',
      email: 'super2@smartschool.test',
      password: 'Password@123',
      role: 'SUPER_ADMIN',
      schoolId: null,
      isActive: true,
      accountStatus: 'ACTIVE',
    });
    const token = signAuthToken(fakeSuperAdmin);
    const originalFindById = User.findById;
    User.findById = async () => fakeSuperAdmin;

    try {
      const res = await request(
        server,
        'GET',
        '/api/dashboard?schoolId=6767a1b2c3d4e5f60718293a',
        null,
        { Cookie: `smartschool_token=${token}` }
      );
      assert.equal(res.status, 400);
      assert.equal(res.json.success, false);
      assert.equal(res.json.message, INVALID_SCHOOL_ID_MESSAGE);
    } finally {
      User.findById = originalFindById;
    }
  });
});
