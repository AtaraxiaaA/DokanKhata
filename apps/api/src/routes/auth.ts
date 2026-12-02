// login, logout, register, claim
import { Hono, type Context } from 'hono';
import {
  claimSchema,
  claimStartSchema,
  loginSchema,
  normalizePhone,
  parseDbDate,
  PHONE_REGEX,
  registerShopSchema,
  resetPasswordSchema,
  resetStartSchema,
  type LoginFailureReason,
  type UserRole,
} from '@dokankhata/shared';
import { execute, query, queryOne, withTx } from '../db';
import { AppError } from '../errors';
import { requireAuth } from '../auth/guards';
import { buildSessionUser, clientInfo, createSession, destroySession } from '../auth/session';
import { getPlatformSettings } from '../lib/platform';
import type { AppEnv } from '../lib/env-types';
import { hashPassword, verifyPassword } from '../lib/password';
import { validate } from '../lib/validate';

export const authRoutes = new Hono<AppEnv>()
  // POST /api/auth/login - { identifier: phone or email, password }
  // every try is saved in login_events. after too many wrong passwords in a row the
  // account is locked for a while (fn_login_locked_until reads platform_settings)
  .post('/login', validate('json', loginSchema), async (c) => {
    const { identifier, password } = c.req.valid('json');
    const phone = normalizePhone(identifier);
    const byPhone = PHONE_REGEX.test(phone);
    const sqlColumn = byPhone ? 'phone' : 'email'; // fixed column name, never user input
    const ident = byPhone ? phone : identifier.trim().toLowerCase();
    const { ip, userAgent } = clientInfo(c);
    const logAttempt = (userId: number | null, reason: LoginFailureReason | null) =>
      execute(
        `INSERT INTO login_events (user_id, identifier, success, failure_reason, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, ident.slice(0, 120), reason ? 0 : 1, reason, ip, userAgent],
      );

    const locked = await queryOne<{ until: string | null }>(
      'SELECT fn_login_locked_until(?) AS until',
      [ident],
    );
    if (locked?.until) {
      await logAttempt(null, 'locked');
      const mins = Math.max(
        1,
        Math.ceil((parseDbDate(locked.until).getTime() - Date.now()) / 60000),
      );
      throw new AppError(
        429,
        'LOCKED',
        `Too many wrong passwords. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
      );
    }

    const user = await queryOne<{
      userId: number;
      fullName: string;
      phone: string;
      email: string | null;
      role: UserRole;
      status: 'active' | 'suspended';
      passwordHash: string;
    }>(
      `SELECT user_id, full_name, phone, email, role, status, password_hash
         FROM users WHERE ${sqlColumn} = ?`,
      [ident],
    );

    // same message for wrong phone and wrong password so nobody can check which numbers exist
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      await logAttempt(user?.userId ?? null, user ? 'bad_password' : 'unknown_user');
      throw new AppError(401, 'BAD_CREDENTIALS', 'Wrong phone/email or password');
    }
    if (user.status !== 'active') {
      await logAttempt(user.userId, 'suspended');
      const { supportPhone } = await getPlatformSettings();
      throw new AppError(
        403,
        'SUSPENDED',
        `This account is suspended. Call DokanKhata support on ${supportPhone}.`,
      );
    }

    await logAttempt(user.userId, null);
    await createSession(c, user.userId);
    await execute('UPDATE users SET last_login_at = NOW() WHERE user_id = ?', [user.userId]);
    return c.json(await buildSessionUser(user));
  })

  // POST /api/auth/logout
  .post('/logout', async (c) => {
    await destroySession(c);
    return c.json({ ok: true });
  })

  // GET /api/auth/me - the logged-in user, or 401
  .get('/me', requireAuth, (c) => c.json(c.get('user')))

  // POST /api/auth/register-shop
  // makes the owner's login and the shop together. the shop starts as 'pending'
  // until an admin approves it, but the owner can log in and look around straight away
  .post('/register-shop', validate('json', registerShopSchema), async (c) => {
    const { owner, shop } = c.req.valid('json');
    const platform = await getPlatformSettings();
    if (!platform.registrationsOpen)
      throw new AppError(
        403,
        'CLOSED',
        `New shop sign-ups are paused right now. Call ${platform.supportPhone} to get on the list.`,
      );

    const taken = await queryOne<{ userId: number }>('SELECT user_id FROM users WHERE phone = ?', [
      owner.phone,
    ]);
    if (taken)
      throw new AppError(
        409,
        'DUPLICATE',
        'This phone number already has an account. Log in instead.',
      );

    const area = await queryOne<{ areaId: number }>('SELECT area_id FROM areas WHERE area_id = ?', [
      shop.areaId,
    ]);
    if (!area) throw new AppError(422, 'BAD_REFERENCE', 'Pick an area from the list');

    const passwordHash = await hashPassword(owner.password);
    const userId = await withTx(owner.fullName, async (conn) => {
      const u = await execute(
        `INSERT INTO users (full_name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, 'owner')`,
        [owner.fullName, owner.phone, owner.email || null, passwordHash],
        conn,
      );
      await execute(
        `INSERT INTO shops (owner_user_id, area_id, name, shop_type, trade_licence_no, address, phone,
                            email, default_credit_limit, default_due_days)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.insertId,
          shop.areaId,
          shop.name,
          shop.shopType,
          shop.tradeLicenceNo || null,
          shop.address,
          shop.phone || owner.phone,
          owner.email || null,
          platform.newShopCreditLimit,
          Math.min(90, Math.max(1, platform.newShopDueDays)),
        ],
        conn,
      );
      return u.insertId;
    });

    await createSession(c, userId);
    return c.json(
      await buildSessionUser({
        userId,
        fullName: owner.fullName,
        phone: owner.phone,
        email: owner.email || null,
        role: 'owner',
      }),
      201,
    );
  })

  // POST /api/auth/claim/start
  // step 1 of customer sign-up: is this number a customer somewhere already, and do they have a login?
  // someone no shop has added yet can sign up too (isNew), and a shop that adds that number later
  // gets the same person. there's no SMS gateway yet so the code is always DEMO_OTP, and we hand
  // it back in dev so the page can show it
  .post('/claim/start', validate('json', claimStartSchema), async (c) => {
    const { phone } = c.req.valid('json');
    const customer = await claimableCustomer(phone);
    return c.json({
      isNew: !customer,
      firstName: customer ? (customer.fullName.split(' ')[0] ?? customer.fullName) : null,
      shops: customer?.shops ?? [],
      demoCode: process.env.NODE_ENV === 'production' ? undefined : DEMO_OTP,
    });
  })

  // POST /api/auth/claim
  // step 2: check the code, make a customer login and link it to their customer row
  .post('/claim', validate('json', claimSchema), async (c) => {
    const { phone, otp, password, fullName } = c.req.valid('json');
    if (otp !== DEMO_OTP)
      throw new AppError(422, 'BAD_CODE', 'That code is not right. Check the SMS and try again.');
    const customer = await claimableCustomer(phone);
    // a brand new person tells us their name, otherwise we use the one the shop saved
    const name = customer?.fullName ?? fullName;
    if (!name) throw new AppError(400, 'VALIDATION', 'Enter your full name');

    const passwordHash = await hashPassword(password);
    const userId = await withTx(name, async (conn) => {
      const u = await execute(
        `INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'customer')`,
        [name, phone, passwordHash],
        conn,
      );
      if (customer) {
        // user_id IS NULL here too, in case two claims race each other
        const upd = await execute(
          'UPDATE customers SET user_id = ? WHERE customer_id = ? AND user_id IS NULL',
          [u.insertId, customer.customerId],
          conn,
        );
        if (upd.affectedRows !== 1)
          throw new AppError(409, 'DUPLICATE', 'This account was already claimed');
      } else {
        // new to DokanKhata: the one customer identity every shop will share (uk_customers_phone)
        await execute(
          'INSERT INTO customers (phone, full_name, user_id) VALUES (?, ?, ?)',
          [phone, name, u.insertId],
          conn,
        );
      }
      return u.insertId;
    });

    await createSession(c, userId);
    await logLogin(c, userId, phone);
    return c.json(
      await buildSessionUser({ userId, fullName: name, phone, email: null, role: 'customer' }),
      201,
    );
  })

  // POST /api/auth/reset/start - a customer forgot their password: send a code.
  // only customer logins can do this themselves. owners, staff and admins ask a person
  // (shop owner or DokanKhata support) because their accounts can move money
  .post('/reset/start', validate('json', resetStartSchema), async (c) => {
    const { phone } = c.req.valid('json');
    const user = await queryOne<{ role: UserRole; status: string }>(
      'SELECT role, status FROM users WHERE phone = ?',
      [phone],
    );
    if (!user) throw new AppError(404, 'NOT_FOUND', 'No login uses this number. Sign up first.');
    if (user.role !== 'customer')
      throw new AppError(
        422,
        'BUSINESS_RULE',
        'Shop and admin logins can’t be reset here. Ask your shop owner or DokanKhata support.',
      );
    if (user.status !== 'active')
      throw new AppError(
        403,
        'SUSPENDED',
        'This account is suspended. Contact DokanKhata support.',
      );
    return c.json({
      ok: true,
      demoCode: process.env.NODE_ENV === 'production' ? undefined : DEMO_OTP,
    });
  })

  // POST /api/auth/reset - check the code, set the new password, log out every other
  // device and log this one in. the good login also clears any lockout
  .post('/reset', validate('json', resetPasswordSchema), async (c) => {
    const { phone, otp, password } = c.req.valid('json');
    if (otp !== DEMO_OTP)
      throw new AppError(422, 'BAD_CODE', 'That code is not right. Check the SMS and try again.');
    const user = await queryOne<{
      userId: number;
      fullName: string;
      email: string | null;
      role: UserRole;
      status: string;
    }>('SELECT user_id, full_name, email, role, status FROM users WHERE phone = ?', [phone]);
    if (!user || user.role !== 'customer' || user.status !== 'active')
      throw new AppError(422, 'BUSINESS_RULE', 'This number can’t reset its password here');
    const hash = await hashPassword(password);
    await withTx(user.fullName, async (conn) => {
      await execute(
        'UPDATE users SET password_hash = ? WHERE user_id = ?',
        [hash, user.userId],
        conn,
      );
      await execute('DELETE FROM user_sessions WHERE user_id = ?', [user.userId], conn);
    });
    await createSession(c, user.userId);
    await logLogin(c, user.userId, phone);
    return c.json(await buildSessionUser({ ...user, phone }));
  });

// a successful login made by sign-up or reset, so login_events and the lockout see it
async function logLogin(c: Context, userId: number, phone: string) {
  const { ip, userAgent } = clientInfo(c);
  await execute(
    `INSERT INTO login_events (user_id, identifier, success, ip_address, user_agent) VALUES (?, ?, 1, ?, ?)`,
    [userId, phone, ip, userAgent],
  );
  await execute('UPDATE users SET last_login_at = NOW() WHERE user_id = ?', [userId]);
}

// prototype OTP, see /claim/start
const DEMO_OTP = '123456';

// the customer with this phone if a shop already added them (null if nobody has).
// refuses a phone that already has a login of any kind
async function claimableCustomer(phone: string) {
  const customer = await queryOne<{ customerId: number; fullName: string; userId: number | null }>(
    'SELECT customer_id, full_name, user_id FROM customers WHERE phone = ?',
    [phone],
  );
  if (customer?.userId)
    throw new AppError(409, 'DUPLICATE', 'You already have a login. Log in with this number.');
  const user = await queryOne<{ userId: number }>('SELECT user_id FROM users WHERE phone = ?', [
    phone,
  ]);
  if (user) throw new AppError(409, 'DUPLICATE', 'This number already has a DokanKhata login.');
  if (!customer) return null;

  const shops = await query<{ shopName: string }>(
    `SELECT s.name AS shop_name FROM shop_customers sc JOIN shops s ON s.shop_id = sc.shop_id
      WHERE sc.customer_id = ? ORDER BY s.name`,
    [customer.customerId],
  );
  return { ...customer, shops: shops.map((s) => s.shopName) };
}
