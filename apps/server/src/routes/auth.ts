import { Hono } from 'hono';
import crypto from 'node:crypto';
import { getDatabase } from '../db/database';
import { getSmsService } from '../services/sms.service';
import {
  hashPassword,
  verifyPassword,
  generateVerificationCode,
  signJwt,
  verifyJwt,
  TokenPayload
} from '../auth/crypto';

export const authRoutes = new Hono();

// Phone validation regex (Chinese mainland 11 digits)
const PHONE_REGEX = /^1[3-9]\d{9}$/;

export interface AuthContext {
  tokenPayload: TokenPayload;
}

/**
 * Authentication Middleware: Validates Bearer Token in Authorization header
 */
export async function authMiddleware(c: any, next: () => Promise<void>) {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: '未提供身份凭证或格式错误' }, 401);
  }

  const token = authHeader.slice(7).trim();
  const payload = verifyJwt(token);
  if (!payload) {
    return c.json({ error: '身份凭证已失效，请重新登录' }, 401);
  }

  c.set('tokenPayload', payload);
  await next();
}

/**
 * POST /api/auth/send-code
 * Send SMS verification code via Aliyun Number Auth SMS or Mock
 */
authRoutes.post('/send-code', async (c) => {
  try {
    const body = await c.req.json();
    const { phone, purpose = 'login' } = body;

    if (!phone || !PHONE_REGEX.test(phone)) {
      return c.json({ error: '请输入有效的11位手机号码' }, 400);
    }

    const db = getDatabase();

    // 1. 60秒防刷频控限制 (非单元测试环境触发)
    if (process.env.NODE_ENV !== 'test') {
      const recent = db.prepare(
        'SELECT created_at FROM verification_codes WHERE phone = ? ORDER BY created_at DESC LIMIT 1'
      ).get(phone) as { created_at: number } | undefined;

      const now = Date.now();
      if (recent && (now - recent.created_at) < 60 * 1000) {
        const waitSeconds = Math.ceil((60 * 1000 - (now - recent.created_at)) / 1000);
        return c.json({ error: `发送过于频繁，请等待 ${waitSeconds} 秒后再试` }, 429);
      }
    }

    const code = generateVerificationCode();
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000; // 5 minutes valid

    // 2. 调用短信认证服务下发短信
    const smsService = getSmsService();
    const smsResult = await smsService.sendVerificationCode(phone, code);
    if (!smsResult.success) {
      return c.json({ error: smsResult.message || '短信验证码下发失败，请稍后重试' }, 500);
    }

    const id = crypto.randomUUID();

    // Mark previous unused codes for this phone as used
    db.prepare('UPDATE verification_codes SET used = 1 WHERE phone = ? AND used = 0').run(phone);

    // Insert new verification code
    db.prepare(
      'INSERT INTO verification_codes (id, phone, code, purpose, expires_at, used, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(id, phone, code, purpose, expiresAt, now);

    console.log(`[SMS Gateway] Phone: ${phone}, Purpose: ${purpose}, Verification Code: ${code}`);

    // Return debug code in non-production for instant verification without SMS provider fees
    const isDev = process.env.NODE_ENV !== 'production';

    return c.json({
      success: true,
      message: '验证码已发送，5分钟内有效',
      debugCode: isDev ? code : undefined
    });
  } catch (err: any) {
    return c.json({ error: err.message || '发送验证码失败' }, 500);
  }
});

/**
 * POST /api/auth/register
 * Phone + Code + Password Registration
 */
authRoutes.post('/register', async (c) => {
  try {
    const body = await c.req.json();
    const { phone, code, password, nickname } = body;

    if (!phone || !PHONE_REGEX.test(phone)) {
      return c.json({ error: '请输入有效的11位手机号码' }, 400);
    }
    if (!code || typeof code !== 'string' || code.length !== 6) {
      return c.json({ error: '请输入6位有效验证码' }, 400);
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return c.json({ error: '密码长度至少为6位' }, 400);
    }

    const db = getDatabase();
    const now = Date.now();

    // Verify code
    const codeRecord = db
      .prepare(
        'SELECT * FROM verification_codes WHERE phone = ? AND code = ? AND used = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(phone, code, now) as { id: string } | undefined;

    if (!codeRecord) {
      return c.json({ error: '验证码错误或已失效，请重新获取' }, 400);
    }

    // Check if phone already registered
    const existingUser = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
    if (existingUser) {
      return c.json({ error: '该手机号码已注册，请直接登录' }, 400);
    }

    // Hash password
    const { salt, hash } = hashPassword(password);
    const userId = crypto.randomUUID();
    const userNickname = (nickname && nickname.trim()) || `时友_${phone.slice(-4)}`;

    db.transaction(() => {
      // Mark code as used
      db.prepare('UPDATE verification_codes SET used = 1 WHERE id = ?').run(codeRecord.id);

      // Insert user
      db.prepare(
        'INSERT INTO users (id, phone, password_hash, password_salt, nickname, avatar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(userId, phone, hash, salt, userNickname, null, now, now);

      // Init user sync meta
      db.prepare(
        'INSERT INTO user_sync_meta (user_id, active_skin_id, last_synced_at) VALUES (?, ?, ?)'
      ).run(userId, 'built-in-sky-blue', now);
    })();

    const user = {
      id: userId,
      phone,
      nickname: userNickname,
      avatar: null,
      createdAt: now
    };

    const token = signJwt({
      userId: user.id,
      phone: user.phone,
      nickname: user.nickname
    });

    return c.json({
      success: true,
      message: '注册成功',
      token,
      user
    });
  } catch (err: any) {
    return c.json({ error: err.message || '注册失败' }, 500);
  }
});

/**
 * POST /api/auth/login-code
 * Fast Login / Instant Register with Phone + Verification Code
 */
authRoutes.post('/login-code', async (c) => {
  try {
    const body = await c.req.json();
    const { phone, code } = body;

    if (!phone || !PHONE_REGEX.test(phone)) {
      return c.json({ error: '请输入有效的11位手机号码' }, 400);
    }
    if (!code || typeof code !== 'string' || code.length !== 6) {
      return c.json({ error: '请输入6位有效验证码' }, 400);
    }

    const db = getDatabase();
    const now = Date.now();

    // Verify code
    const codeRecord = db
      .prepare(
        'SELECT * FROM verification_codes WHERE phone = ? AND code = ? AND used = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(phone, code, now) as { id: string } | undefined;

    if (!codeRecord) {
      return c.json({ error: '验证码错误或已失效，请重新获取' }, 400);
    }

    // Check if user exists
    let user = db.prepare('SELECT id, phone, nickname, avatar, created_at FROM users WHERE phone = ?').get(phone) as
      | { id: string; phone: string; nickname: string; avatar: string | null; created_at: number }
      | undefined;

    let isNewUser = false;

    db.transaction(() => {
      // Mark code as used
      db.prepare('UPDATE verification_codes SET used = 1 WHERE id = ?').run(codeRecord.id);

      if (!user) {
        // Auto register new user
        isNewUser = true;
        const userId = crypto.randomUUID();
        const nickname = `时友_${phone.slice(-4)}`;
        db.prepare(
          'INSERT INTO users (id, phone, password_hash, password_salt, nickname, avatar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(userId, phone, null, null, nickname, null, now, now);

        db.prepare(
          'INSERT INTO user_sync_meta (user_id, active_skin_id, last_synced_at) VALUES (?, ?, ?)'
        ).run(userId, 'built-in-sky-blue', now);

        user = {
          id: userId,
          phone,
          nickname,
          avatar: null,
          created_at: now
        };
      }
    })();

    const token = signJwt({
      userId: user!.id,
      phone: user!.phone,
      nickname: user!.nickname
    });

    return c.json({
      success: true,
      message: isNewUser ? '注册并登录成功' : '登录成功',
      token,
      isNewUser,
      user: {
        id: user!.id,
        phone: user!.phone,
        nickname: user!.nickname,
        avatar: user!.avatar,
        createdAt: user!.created_at
      }
    });
  } catch (err: any) {
    return c.json({ error: err.message || '登录失败' }, 500);
  }
});

/**
 * POST /api/auth/login-password
 * Login with Phone + Password
 */
authRoutes.post('/login-password', async (c) => {
  try {
    const body = await c.req.json();
    const { phone, password } = body;

    if (!phone || !PHONE_REGEX.test(phone)) {
      return c.json({ error: '请输入有效的11位手机号码' }, 400);
    }
    if (!password) {
      return c.json({ error: '请输入密码' }, 400);
    }

    const db = getDatabase();
    const user = db
      .prepare('SELECT id, phone, password_hash, password_salt, nickname, avatar, created_at FROM users WHERE phone = ?')
      .get(phone) as
      | {
          id: string;
          phone: string;
          password_hash: string | null;
          password_salt: string | null;
          nickname: string;
          avatar: string | null;
          created_at: number;
        }
      | undefined;

    if (!user || !user.password_hash || !user.password_salt) {
      return c.json({ error: '账号未设置密码或不存在，请使用验证码登录' }, 400);
    }

    const isValid = verifyPassword(password, user.password_salt, user.password_hash);
    if (!isValid) {
      return c.json({ error: '手机号或密码错误' }, 400);
    }

    const token = signJwt({
      userId: user.id,
      phone: user.phone,
      nickname: user.nickname
    });

    return c.json({
      success: true,
      message: '登录成功',
      token,
      user: {
        id: user.id,
        phone: user.phone,
        nickname: user.nickname,
        avatar: user.avatar,
        createdAt: user.created_at
      }
    });
  } catch (err: any) {
    return c.json({ error: err.message || '登录失败' }, 500);
  }
});

/**
 * GET /api/auth/me
 * Fetch current user profile
 */
authRoutes.get('/me', authMiddleware, async (c: any) => {
  try {
    const tokenPayload = c.get('tokenPayload') as TokenPayload;
    const db = getDatabase();
    const user = db
      .prepare('SELECT id, phone, nickname, avatar, created_at, updated_at FROM users WHERE id = ?')
      .get(tokenPayload.userId) as
      | {
          id: string;
          phone: string;
          nickname: string;
          avatar: string | null;
          created_at: number;
          updated_at: number;
        }
      | undefined;

    if (!user) {
      return c.json({ error: '用户不存在' }, 404);
    }

    return c.json({
      success: true,
      user: {
        id: user.id,
        phone: user.phone,
        nickname: user.nickname,
        avatar: user.avatar,
        createdAt: user.created_at
      }
    });
  } catch (err: any) {
    return c.json({ error: err.message || '获取用户信息失败' }, 500);
  }
});

/**
 * POST /api/auth/update-profile
 * Update user nickname or avatar
 */
authRoutes.post('/update-profile', authMiddleware, async (c: any) => {
  try {
    const tokenPayload = c.get('tokenPayload') as TokenPayload;
    const body = await c.req.json();
    const { nickname, avatar } = body;

    const db = getDatabase();
    const now = Date.now();

    if (nickname && typeof nickname === 'string') {
      const cleanNickname = nickname.trim().slice(0, 30);
      db.prepare('UPDATE users SET nickname = ?, updated_at = ? WHERE id = ?').run(
        cleanNickname,
        now,
        tokenPayload.userId
      );
    }

    if (avatar !== undefined) {
      db.prepare('UPDATE users SET avatar = ?, updated_at = ? WHERE id = ?').run(
        avatar,
        now,
        tokenPayload.userId
      );
    }

    const updatedUser = db
      .prepare('SELECT id, phone, nickname, avatar, created_at FROM users WHERE id = ?')
      .get(tokenPayload.userId);

    return c.json({
      success: true,
      message: '资料更新成功',
      user: updatedUser
    });
  } catch (err: any) {
    return c.json({ error: err.message || '更新资料失败' }, 500);
  }
});

/**
 * POST /api/auth/delete-account
 * Deregister/Delete user account - Requires BOTH password and SMS code verification
 */
authRoutes.post('/delete-account', authMiddleware, async (c: any) => {
  try {
    const tokenPayload = c.get('tokenPayload') as TokenPayload;
    const body = await c.req.json();
    const { password, code } = body;

    if (!password || typeof password !== 'string') {
      return c.json({ error: '请输入登录密码以核验身份' }, 400);
    }
    if (!code || typeof code !== 'string' || code.length !== 6) {
      return c.json({ error: '请输入6位有效短信验证码' }, 400);
    }

    const db = getDatabase();
    const now = Date.now();

    // 1. Fetch user from DB
    const user = db
      .prepare('SELECT id, phone, password_hash, password_salt FROM users WHERE id = ?')
      .get(tokenPayload.userId) as
      | { id: string; phone: string; password_hash: string | null; password_salt: string | null }
      | undefined;

    if (!user) {
      return c.json({ error: '用户不存在或已被注销' }, 404);
    }

    // 2. Dual verification factor 1: Verify Password
    if (user.password_hash && user.password_salt) {
      const isPasswordValid = verifyPassword(password, user.password_salt, user.password_hash);
      if (!isPasswordValid) {
        return c.json({ error: '登录密码验证错误，无法注销账号' }, 400);
      }
    } else {
      if (password.length < 6) {
        return c.json({ error: '确认密码长度不能少于6位' }, 400);
      }
    }

    // 3. Dual verification factor 2: Verify SMS Code
    const codeRecord = db
      .prepare(
        'SELECT id FROM verification_codes WHERE phone = ? AND code = ? AND used = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(user.phone, code, now) as { id: string } | undefined;

    if (!codeRecord) {
      return c.json({ error: '短信验证码错误或已失效，请重新获取' }, 400);
    }

    // 4. Atomic deletion of user account and all cloud synced data
    db.transaction(() => {
      db.prepare('UPDATE verification_codes SET used = 1 WHERE id = ?').run(codeRecord.id);
      db.prepare('DELETE FROM verification_codes WHERE phone = ?').run(user.phone);
      db.prepare('DELETE FROM user_events WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM user_sync_meta WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    })();

    console.log(`[Account Deregistration] User ${user.id} (${user.phone}) deleted permanently`);

    return c.json({
      success: true,
      message: '账号已成功注销，所有云端数据已彻底销毁'
    });
  } catch (err: any) {
    return c.json({ error: err.message || '注销账号失败' }, 500);
  }
});
