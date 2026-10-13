import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { initDatabase, closeDatabase, getDatabase } from '../src/db/database';
import { hashPassword, verifyPassword, signJwt, verifyJwt } from '../src/auth/crypto';
import { app } from '../src/index';

describe('Blocko Server - Auth & Database Suite', () => {
  beforeEach(() => {
    // Force in-memory database for testing
    closeDatabase();
    initDatabase(':memory:');
  });

  afterEach(() => {
    closeDatabase();
  });

  describe('Crypto & Token Utilities', () => {
    it('hashes password with random salt and verifies correctly', () => {
      const { salt, hash } = hashPassword('MySecret123!');
      expect(salt).toHaveLength(32); // 16 bytes hex
      expect(hash).toBeDefined();

      const isValid = verifyPassword('MySecret123!', salt, hash);
      expect(isValid).toBe(true);

      const isWrong = verifyPassword('WrongPassword', salt, hash);
      expect(isWrong).toBe(false);
    });

    it('signs and verifies standard JWT token', () => {
      const payload = {
        userId: 'u-1234',
        phone: '13800138000',
        nickname: '测试用户'
      };

      const token = signJwt(payload, 3600);
      expect(token).toBeDefined();

      const decoded = verifyJwt(token);
      expect(decoded).not.toBeNull();
      expect(decoded?.userId).toBe('u-1234');
      expect(decoded?.phone).toBe('13800138000');
      expect(decoded?.nickname).toBe('测试用户');
    });

    it('rejects expired or tampered JWT token', () => {
      // Expired token (expires in -10 seconds)
      const expiredToken = signJwt({ userId: 'u-1', phone: '13800138000', nickname: '过期' }, -10);
      expect(verifyJwt(expiredToken)).toBeNull();

      // Tampered token
      const validToken = signJwt({ userId: 'u-2', phone: '13800138000', nickname: '篡改' });
      const tamperedToken = validToken.slice(0, -4) + 'abcd';
      expect(verifyJwt(tamperedToken)).toBeNull();
    });
  });

  describe('API Endpoints - Auth Flows', () => {
    it('sends verification code with valid phone and rejects invalid phone', async () => {
      // 1. Invalid phone
      const resBad = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '123' })
      });
      expect(resBad.status).toBe(400);

      // 2. Valid phone
      const resOk = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13911112222', purpose: 'login' })
      });
      expect(resOk.status).toBe(200);
      const data = await resOk.json();
      expect(data.success).toBe(true);
      expect(data.debugCode).toBeDefined();
      expect(data.debugCode).toHaveLength(6);
    });

    it('registers user and allows login with password', async () => {
      // 1. Send code
      const sendRes = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13812345678', purpose: 'register' })
      });
      const { debugCode } = await sendRes.json();

      // 2. Register
      const regRes = await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '13812345678',
          code: debugCode,
          password: 'Password123!',
          nickname: '极客日历控'
        })
      });
      expect(regRes.status).toBe(200);
      const regData = await regRes.json();
      expect(regData.success).toBe(true);
      expect(regData.token).toBeDefined();
      expect(regData.user.nickname).toBe('极客日历控');

      // 3. Login with password
      const loginRes = await app.request('/api/auth/login-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '13812345678',
          password: 'Password123!'
        })
      });
      expect(loginRes.status).toBe(200);
      const loginData = await loginRes.json();
      expect(loginData.token).toBeDefined();
      expect(loginData.user.phone).toBe('13812345678');

      // 4. Login with wrong password
      const wrongPassRes = await app.request('/api/auth/login-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '13812345678',
          password: 'WrongPassword'
        })
      });
      expect(wrongPassRes.status).toBe(400);
    });

    it('supports fast login / instant registration with verification code', async () => {
      // Send code for an unregistered phone
      const sendRes = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13988889999', purpose: 'login' })
      });
      const { debugCode } = await sendRes.json();

      // Login with code (auto register)
      const loginRes = await app.request('/api/auth/login-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '13988889999',
          code: debugCode
        })
      });

      expect(loginRes.status).toBe(200);
      const loginData = await loginRes.json();
      expect(loginData.success).toBe(true);
      expect(loginData.isNewUser).toBe(true);
      expect(loginData.user.nickname).toBe('时友_9999');

      // Subsequent login with new code for the same user
      const sendRes2 = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13988889999', purpose: 'login' })
      });
      const code2 = (await sendRes2.json()).debugCode;

      const loginRes2 = await app.request('/api/auth/login-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '13988889999',
          code: code2
        })
      });

      expect(loginRes2.status).toBe(200);
      const loginData2 = await loginRes2.json();
      expect(loginData2.isNewUser).toBe(false);
      expect(loginData2.user.id).toBe(loginData.user.id);
    });

    it('authenticates /api/auth/me using Bearer token', async () => {
      // 1. Unauthenticated request
      const noAuthRes = await app.request('/api/auth/me');
      expect(noAuthRes.status).toBe(401);

      // 2. Create user and get token
      const sendRes = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13611112222' })
      });
      const { debugCode } = await sendRes.json();

      const loginRes = await app.request('/api/auth/login-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13611112222', code: debugCode })
      });
      const { token } = await loginRes.json();

      // 3. Authenticated request
      const meRes = await app.request('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(meRes.status).toBe(200);
      const meData = await meRes.json();
      expect(meData.user.phone).toBe('13611112222');
    });

    it('deregisters account with both password and SMS verification', async () => {
      // 1. Register a user with password
      const sendCodeRes = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13955556666', purpose: 'register' })
      });
      const { debugCode } = await sendCodeRes.json();

      const regRes = await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '13955556666',
          code: debugCode,
          password: 'SecretPassword99!',
          nickname: '待注销用户'
        })
      });
      const { token } = await regRes.json();

      // 2. Request SMS code for deregistration
      const delCodeRes = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13955556666', purpose: 'deregister' })
      });
      const delDebugCode = (await delCodeRes.json()).debugCode;

      // 3. Attempt deregistration with WRONG password
      const wrongPwdRes = await app.request('/api/auth/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          password: 'WrongPassword!',
          code: delDebugCode
        })
      });
      expect(wrongPwdRes.status).toBe(400);
      expect((await wrongPwdRes.json()).error).toContain('密码');

      // 4. Attempt deregistration with WRONG SMS code
      const wrongCodeRes = await app.request('/api/auth/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          password: 'SecretPassword99!',
          code: '000000'
        })
      });
      expect(wrongCodeRes.status).toBe(400);
      expect((await wrongCodeRes.json()).error).toContain('验证码');

      // 5. Successful deregistration with BOTH correct password and correct SMS code
      const successRes = await app.request('/api/auth/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          password: 'SecretPassword99!',
          code: delDebugCode
        })
      });
      expect(successRes.status).toBe(200);
      expect((await successRes.json()).success).toBe(true);

      // 6. User is now deleted; /api/auth/me should fail
      const meAfterRes = await app.request('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(meAfterRes.status).toBe(404);
    });
  });

  describe('API Endpoints - Cloud Sync Engine', () => {
    it('pushes local events to cloud and pulls them back', async () => {
      // Register user
      const sendRes = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13700001111' })
      });
      const { debugCode } = await sendRes.json();

      const loginRes = await app.request('/api/auth/login-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13700001111', code: debugCode })
      });
      const { token } = await loginRes.json();

      const mockEvent = {
        id: 'evt-test-1111',
        title: '云端同步架构评审',
        notes: '测试多端数据推送与同步',
        start_timestamp: 1774200000000,
        end_timestamp: 1774203600000,
        is_all_day: false,
        category_id: 'work',
        status: 'CONFIRMED',
        reminders: [{ minutes_before: 15 }],
        created_at: 1774100000000,
        updated_at: 1774100000000,
        is_deleted: 0
      };

      // 1. Push
      const pushRes = await app.request('/api/sync/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ events: [mockEvent] })
      });
      expect(pushRes.status).toBe(200);
      const pushData = await pushRes.json();
      expect(pushData.acceptedCount).toBe(1);

      // 2. Pull
      const pullRes = await app.request('/api/sync/pull', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ sinceTimestamp: 0 })
      });
      expect(pullRes.status).toBe(200);
      const pullData = await pullRes.json();
      expect(pullData.events).toHaveLength(1);
      expect(pullData.events[0].id).toBe('evt-test-1111');
      expect(pullData.events[0].title).toBe('云端同步架构评审');
      expect(pullData.events[0].reminders).toHaveLength(1);
    });

    it('handles bidirectional full sync properly', async () => {
      // User login
      const sendRes = await app.request('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13566667777' })
      });
      const { debugCode } = await sendRes.json();
      const loginRes = await app.request('/api/auth/login-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '13566667777', code: debugCode })
      });
      const { token } = await loginRes.json();

      const localEvents = [
        {
          id: 'evt-client-1',
          title: '客户端离线创建的日程',
          start_timestamp: 1774300000000,
          end_timestamp: 1774303600000,
          is_all_day: false,
          category_id: 'dev',
          status: 'CONFIRMED',
          created_at: 1774200000000,
          updated_at: 1774200000000,
          is_deleted: 0
        }
      ];

      const fullSyncRes = await app.request('/api/sync/full', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          clientEvents: localEvents,
          lastSyncTime: 0
        })
      });

      expect(fullSyncRes.status).toBe(200);
      const fullSyncData = await fullSyncRes.json();
      expect(fullSyncData.pushedCount).toBe(1);
      expect(fullSyncData.syncedEvents).toHaveLength(1);
      expect(fullSyncData.syncedEvents[0].id).toBe('evt-client-1');
    });
  });

  describe('API Endpoints - Skin Store & Download Engine', () => {
    it('lists all available skins including downloadable astrolabe-compass', async () => {
      const res = await app.request('/api/skins');
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe('ok');
      expect(data.skins).toHaveLength(5);

      const astrolabe = data.skins.find((s: any) => s.id === 'astrolabe-compass');
      expect(astrolabe).toBeDefined();
      expect(astrolabe.name).toContain('星轨罗盘');
      expect(astrolabe.topologyType).toBe('radial_ring');
      expect(astrolabe.isDownloaded).toBe(false);
    });

    it('downloads astrolabe-compass skin package successfully from server', async () => {
      const res = await app.request('/api/skins/astrolabe-compass/download');
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe('ok');
      expect(data.skin.id).toBe('astrolabe-compass');
      expect(data.skin.isDownloaded).toBe(true);
      expect(data.skin.manifest.views.month.topology.type).toBe('radial_ring');
      expect(data.skin.rawCss).toContain('astrolabe-orbit-expand');
    });

    it('returns 404 for non-existent skin package download', async () => {
      const res = await app.request('/api/skins/unknown-skin/download');
      expect(res.status).toBe(404);
    });
  });
});

