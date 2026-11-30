// your own account, for every role: profile, password, where you're logged in,
// and the announcements meant for you. mounted at /api/account (needs a login)
import { Hono } from 'hono';
import { changePasswordSchema, updateProfileSchema } from '@dokankhata/shared';
import { execute, query, queryOne, withConn, withTx } from '../db';
import { AppError, notFound } from '../errors';
import type { AppEnv } from '../lib/env-types';
import { hashPassword, verifyPassword } from '../lib/password';
import { validate } from '../lib/validate';

export const accountRoutes = new Hono<AppEnv>()
  // GET / - profile, open sessions (this one marked) and my recent login attempts
  .get('/', async (c) => {
    const { userId } = c.get('user');
    const [profile, sessions, logins] = await Promise.all([
      queryOne<{
        userId: number;
        fullName: string;
        phone: string;
        email: string | null;
        role: string;
        lastLoginAt: string | null;
        createdAt: string;
        passwordChangedAt: string | null;
      }>(
        `SELECT u.user_id, u.full_name, u.phone, u.email, u.role, u.last_login_at, u.created_at,
                (SELECT MAX(l.changed_at) FROM audit_log l
                  WHERE l.table_name = 'users' AND l.record_id = u.user_id
                    AND JSON_EXTRACT(l.new_value, '$.password_changed') = true) AS password_changed_at
           FROM users u WHERE u.user_id = ?`,
        [userId],
      ),
      query<{
        sessionId: string;
        createdAt: string;
        lastSeenAt: string;
        expiresAt: string;
        ipAddress: string | null;
        userAgent: string | null;
      }>(
        `SELECT session_id, created_at, last_seen_at, expires_at, ip_address, user_agent
           FROM user_sessions WHERE user_id = ? AND expires_at > NOW()
          ORDER BY last_seen_at DESC`,
        [userId],
      ),
      query<{
        eventId: number;
        success: number;
        failureReason: string | null;
        ipAddress: string | null;
        userAgent: string | null;
        createdAt: string;
      }>(
        `SELECT event_id, success, failure_reason, ip_address, user_agent, created_at
           FROM login_events WHERE user_id = ?
          ORDER BY created_at DESC, event_id DESC LIMIT 10`,
        [userId],
      ),
    ]);
    if (!profile) throw notFound('Account');
    const current = c.get('sessionId');
    return c.json({
      profile,
      sessions: sessions.map((s) => ({ ...s, current: s.sessionId === current })),
      logins: logins.map((l) => ({ ...l, success: l.success === 1 })),
    });
  })

  // PATCH / - change my name or email
  .patch('/', validate('json', updateProfileSchema), async (c) => {
    const { fullName, email } = c.req.valid('json');
    const user = c.get('user');
    await withConn(user.fullName, (conn) =>
      execute(
        'UPDATE users SET full_name = ?, email = ? WHERE user_id = ?',
        [fullName, email || null, user.userId],
        conn,
      ),
    );
    return c.json({ ok: true });
  })

  // POST /password - needs the current one. logs out every other device afterwards,
  // in case the password was changed because someone else knew it
  .post('/password', validate('json', changePasswordSchema), async (c) => {
    const { currentPassword, newPassword } = c.req.valid('json');
    const user = c.get('user');
    const row = await queryOne<{ passwordHash: string }>(
      'SELECT password_hash FROM users WHERE user_id = ?',
      [user.userId],
    );
    if (!row || !(await verifyPassword(currentPassword, row.passwordHash)))
      throw new AppError(422, 'BAD_PASSWORD', 'Your current password is not right');
    const hash = await hashPassword(newPassword);
    const loggedOut = await withTx(user.fullName, async (conn) => {
      await execute(
        'UPDATE users SET password_hash = ? WHERE user_id = ?',
        [hash, user.userId],
        conn,
      );
      const r = await execute(
        'DELETE FROM user_sessions WHERE user_id = ? AND session_id <> ?',
        [user.userId, c.get('sessionId')],
        conn,
      );
      return r.affectedRows;
    });
    return c.json({ ok: true, loggedOut });
  })

  // DELETE /sessions/:sessionId - log one of my other devices out
  .delete('/sessions/:sessionId', async (c) => {
    const sessionId = c.req.param('sessionId');
    if (sessionId === c.get('sessionId'))
      throw new AppError(422, 'BUSINESS_RULE', 'Use "Log out" to end this session');
    const r = await execute('DELETE FROM user_sessions WHERE session_id = ? AND user_id = ?', [
      sessionId,
      c.get('user').userId,
    ]);
    if (!r.affectedRows) throw notFound('Session');
    return c.json({ ok: true });
  })

  // POST /sessions/revoke-others - "log out everywhere else"
  .post('/sessions/revoke-others', async (c) => {
    const r = await execute('DELETE FROM user_sessions WHERE user_id = ? AND session_id <> ?', [
      c.get('user').userId,
      c.get('sessionId'),
    ]);
    return c.json({ ok: true, loggedOut: r.affectedRows });
  })

  // GET /announcements - live notices for my kind of account
  .get('/announcements', async (c) => {
    const role = c.get('user').role;
    const audience = role === 'customer' ? 'customers' : role === 'admin' ? 'admins' : 'shops';
    const rows = await query<{
      announcementId: number;
      title: string;
      body: string;
      tone: 'info' | 'warning' | 'success';
      startsAt: string;
    }>(
      `SELECT announcement_id, title, body, tone, starts_at
         FROM announcements
        WHERE is_active = 1 AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW())
          AND audience IN ('everyone', ?)
        ORDER BY starts_at DESC`,
      [audience],
    );
    return c.json(rows);
  });
