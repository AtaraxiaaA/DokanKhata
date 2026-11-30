// platform admin, mounted at /api/admin (admin logins only).
// every admin can look at everything. changing things needs the right admin role,
// checked by requireAdmin(...) (see ROLE_PERMISSIONS in shared/enums.ts)
import { randomInt } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  announcementActiveSchema,
  announcementSchema,
  can,
  dateRangeQuery,
  newAdminSchema,
  pageQuery,
  platformSettingsSchema,
  reviewVerificationSchema,
  SHOP_STATUSES,
  shopStatusSchema,
  updateAdminSchema,
  updateUserStatusSchema,
  USER_ROLES,
  VERIFICATION_STATUSES,
  type AdminRole,
} from '@dokankhata/shared';
import { requireAdmin } from '../auth/guards';
import { callProc, execute, query, queryOne, withConn, withTx } from '../db';
import { AppError, forbidden, notFound } from '../errors';
import type { AppEnv } from '../lib/env-types';
import { paramId } from '../lib/ownership';
import { hashPassword } from '../lib/password';
import { getPlatformSettings } from '../lib/platform';
import { validate } from '../lib/validate';
import { sqlVerificationSelect, type VerificationRow } from './verification';

// the same columns plus which shop it is
const sqlVerificationWithShop = sqlVerificationSelect.replace(
  'SELECT v.verification_id',
  'SELECT v.verification_id, v.shop_id',
);

// a temporary password we show the admin once: 3 letters + 5 digits, easy to read out on the phone
function tempPassword() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < 3; i++) out += letters[randomInt(letters.length)];
  for (let i = 0; i < 5; i++) out += String(randomInt(10));
  return out;
}

// suspending, resetting or logging out another admin needs manage_admins too
async function checkUserTarget(userId: number, actorRole: AdminRole | null) {
  const target = await queryOne<{ role: string }>('SELECT role FROM users WHERE user_id = ?', [
    userId,
  ]);
  if (!target) throw notFound('User');
  if (target.role === 'admin' && !can(actorRole, 'manage_admins'))
    throw forbidden('Only a super admin can do this to another admin');
  return target;
}

interface QueueRow {
  verificationId: number;
  shopId: number;
  shopName: string;
  shopType: string;
  shopStatus: string;
  legalName: string;
  businessType: string;
  tradeLicenceNo: string | null;
  ownerNid: string;
  ownerUserId: number;
  ownerName: string;
  ownerPhone: string;
  areaName: string;
  thana: string;
  district: string;
  status: 'submitted' | 'approved' | 'rejected' | 'withdrawn';
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  flaggedSections: string | null;
  reviewedByName: string | null;
  hoursWaiting: number;
  earlierRejections: number;
  licenceOnOtherShops: number;
  nidNameMismatches: number;
}

// platform settings an admin can type a number into, and the range that makes sense
const SETTING_RANGES: Record<string, [number, number]> = {
  verification_sla_hours: [1, 720],
  max_failed_logins: [0, 50],
  lockout_minutes: [1, 1440],
  session_days: [1, 365],
  new_shop_credit_limit: [0, 1000000],
  new_shop_due_days: [1, 90],
};

export const adminRoutes = new Hono<AppEnv>()
  // ------------------------------------------------------------------ overview
  // GET /overview - the numbers on the admin home page
  .get('/overview', async (c) => {
    const platform = await getPlatformSettings();
    const [counts, money, recentShops, shopsByStatus, verification, security, signups, queue] =
      await Promise.all([
        queryOne<{
          shops: number;
          pendingShops: number;
          customers: number;
          users: number;
          salesLast30: number;
          creditLast30: number;
        }>(
          `SELECT (SELECT COUNT(*) FROM shops) AS shops,
                  (SELECT COUNT(*) FROM shops WHERE status = 'pending') AS pending_shops,
                  (SELECT COUNT(*) FROM customers) AS customers,
                  (SELECT COUNT(*) FROM users) AS users,
                  (SELECT COUNT(*) FROM credit_sales WHERE sold_at >= NOW() - INTERVAL 30 DAY) AS sales_last30,
                  (SELECT COALESCE(SUM(total_amount), 0) FROM credit_sales WHERE sold_at >= NOW() - INTERVAL 30 DAY) AS credit_last30`,
        ),
        queryOne<{ totalOutstanding: number; overdueAmount: number; customersOwing: number }>(
          `SELECT COALESCE(SUM(total_outstanding), 0) AS total_outstanding,
                  COALESCE(SUM(overdue_amount), 0) AS overdue_amount,
                  COALESCE(SUM(customers_owing), 0) AS customers_owing
             FROM v_shop_outstanding`,
        ),
        query<{
          shopId: number;
          name: string;
          shopType: string;
          status: string;
          createdAt: string;
          ownerName: string;
          areaName: string;
        }>(
          `SELECT s.shop_id, s.name, s.shop_type, s.status, s.created_at, u.full_name AS owner_name, a.name AS area_name
             FROM shops s JOIN users u ON u.user_id = s.owner_user_id JOIN areas a ON a.area_id = s.area_id
            ORDER BY s.created_at DESC LIMIT 5`,
        ),
        query<{ status: string; n: number }>(
          'SELECT status, COUNT(*) AS n FROM shops GROUP BY status',
        ),
        // how the review queue is doing
        queryOne<{
          waiting: number;
          overdue: number;
          avgReviewHours: number | null;
          declined30: number;
        }>(
          `SELECT (SELECT COUNT(*) FROM shop_verifications WHERE status = 'submitted') AS waiting,
                  (SELECT COUNT(*) FROM shop_verifications
                    WHERE status = 'submitted' AND submitted_at < NOW() - INTERVAL ? HOUR) AS overdue,
                  (SELECT ROUND(AVG(TIMESTAMPDIFF(MINUTE, submitted_at, reviewed_at)) / 60, 1)
                     FROM shop_verifications
                    WHERE reviewed_at >= NOW() - INTERVAL 90 DAY) AS avg_review_hours,
                  (SELECT COUNT(*) FROM shop_verifications
                    WHERE status = 'rejected' AND reviewed_at >= NOW() - INTERVAL 30 DAY) AS declined30`,
          [platform.verificationSlaHours],
        ),
        queryOne<{
          failedLogins24: number;
          logins24: number;
          activeSessions: number;
          lockedNow: number;
        }>(
          `SELECT (SELECT COUNT(*) FROM login_events WHERE success = 0 AND created_at >= NOW() - INTERVAL 1 DAY) AS failed_logins24,
                  (SELECT COUNT(*) FROM login_events WHERE success = 1 AND created_at >= NOW() - INTERVAL 1 DAY) AS logins24,
                  (SELECT COUNT(*) FROM user_sessions WHERE expires_at > NOW()) AS active_sessions,
                  (SELECT COUNT(DISTINCT identifier) FROM login_events
                    WHERE created_at >= NOW() - INTERVAL 1 DAY
                      AND fn_login_locked_until(identifier) IS NOT NULL) AS locked_now`,
        ),
        // new shops per week for the last 8 weeks (weeks with none still show as 0)
        query<{ weekStart: string; shops: number }>(
          `SELECT w.week_start, COUNT(s.shop_id) AS shops
             FROM (SELECT CURDATE() - INTERVAL (WEEKDAY(CURDATE()) + 7 * n.k) DAY AS week_start
                     FROM (SELECT 0 AS k UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
                           UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7) AS n) AS w
             LEFT JOIN shops s ON s.created_at >= w.week_start AND s.created_at < w.week_start + INTERVAL 7 DAY
            GROUP BY w.week_start
            ORDER BY w.week_start`,
        ),
        query<QueueRow>(
          `SELECT * FROM v_verification_queue WHERE status = 'submitted' ORDER BY submitted_at LIMIT 5`,
        ),
      ]);
    return c.json({
      counts: counts!,
      money: money!,
      recentShops,
      shopsByStatus,
      verification: { ...verification!, slaHours: platform.verificationSlaHours },
      security: security!,
      signups,
      queue,
    });
  })

  // GET /notifications - small, polled by the bell in the top bar every 30 seconds
  .get('/notifications', async (c) => {
    const platform = await getPlatformSettings();
    const [waiting, failed] = await Promise.all([
      query<{
        verificationId: number;
        shopId: number;
        shopName: string;
        ownerName: string;
        submittedAt: string;
        hoursWaiting: number;
        earlierRejections: number;
      }>(
        `SELECT verification_id, shop_id, shop_name, owner_name, submitted_at, hours_waiting, earlier_rejections
           FROM v_verification_queue WHERE status = 'submitted'
          ORDER BY submitted_at DESC`,
      ),
      queryOne<{ n: number }>(
        `SELECT COUNT(*) AS n FROM login_events WHERE success = 0 AND created_at >= NOW() - INTERVAL 1 DAY`,
      ),
    ]);
    return c.json({
      pendingVerifications: waiting.length,
      latest: waiting.slice(0, 6),
      slaHours: platform.verificationSlaHours,
      failedLogins24: failed?.n ?? 0,
    });
  })

  // ------------------------------------------------------------------ verifications
  // GET /verifications?status=&q= - the review queue (v_verification_queue)
  .get(
    '/verifications',
    validate(
      'query',
      z.object({
        status: z.enum(VERIFICATION_STATUSES).optional(),
        q: z.string().trim().optional(),
      }),
    ),
    async (c) => {
      const { status, q } = c.req.valid('query');
      const where: string[] = [];
      const params: unknown[] = [];
      if (status) {
        where.push('status = ?');
        params.push(status);
      }
      if (q) {
        where.push(
          '(shop_name LIKE ? OR owner_name LIKE ? OR owner_phone LIKE ? OR trade_licence_no LIKE ?)',
        );
        params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
      }
      const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const [rows, platform] = await Promise.all([
        query<QueueRow>(
          `SELECT * FROM v_verification_queue ${sqlWhere}
            ORDER BY status = 'submitted' DESC,
                     CASE WHEN status = 'submitted' THEN submitted_at END ASC,
                     COALESCE(reviewed_at, submitted_at) DESC`,
          params,
        ),
        getPlatformSettings(),
      ]);
      return c.json({ rows, slaHours: platform.verificationSlaHours });
    },
  )

  // GET /verifications/:verificationId - everything a reviewer needs on one page
  .get('/verifications/:verificationId', async (c) => {
    const id = paramId(c, 'verificationId');
    const [request, queue] = await Promise.all([
      queryOne<VerificationRow & { shopId: number }>(
        `${sqlVerificationWithShop} WHERE v.verification_id = ?`,
        [id],
      ),
      queryOne<QueueRow>('SELECT * FROM v_verification_queue WHERE verification_id = ?', [id]),
    ]);
    if (!request || !queue) throw notFound('Verification request');
    const [shop, owner, history, licenceMatches, nidMatches, platform] = await Promise.all([
      queryOne<{
        shopId: number;
        name: string;
        shopType: string;
        status: string;
        statusNote: string | null;
        phone: string;
        email: string | null;
        address: string;
        tradeLicenceNo: string | null;
        areaName: string;
        thana: string;
        district: string;
        createdAt: string;
      }>(
        `SELECT s.shop_id, s.name, s.shop_type, s.status, s.status_note, s.phone, s.email, s.address,
                s.trade_licence_no, a.name AS area_name, a.thana, a.district, s.created_at
           FROM shops s JOIN areas a ON a.area_id = s.area_id WHERE s.shop_id = ?`,
        [request.shopId],
      ),
      queryOne<{
        userId: number;
        fullName: string;
        phone: string;
        email: string | null;
        status: string;
        createdAt: string;
        lastLoginAt: string | null;
        shopsOwned: number;
      }>(
        `SELECT u.user_id, u.full_name, u.phone, u.email, u.status, u.created_at, u.last_login_at,
                (SELECT COUNT(*) FROM shops o WHERE o.owner_user_id = u.user_id) AS shops_owned
           FROM users u WHERE u.user_id = ?`,
        [queue.ownerUserId],
      ),
      query<VerificationRow>(
        `${sqlVerificationSelect} WHERE v.shop_id = ? AND v.verification_id <> ?
          ORDER BY v.submitted_at DESC`,
        [request.shopId, id],
      ),
      // the same licence number on another shop
      request.tradeLicenceNo
        ? query<{ shopId: number; name: string; status: string }>(
            `SELECT shop_id, name, status FROM shops WHERE trade_licence_no = ? AND shop_id <> ?`,
            [request.tradeLicenceNo, request.shopId],
          )
        : Promise.resolve([]),
      // the same NID on another shop's request (fine if it's the same person with a 2nd shop)
      query<{ shopId: number; shopName: string; ownerNameOnNid: string; status: string }>(
        `SELECT DISTINCT v.shop_id, s.name AS shop_name, v.owner_name_on_nid, v.status
           FROM shop_verifications v JOIN shops s ON s.shop_id = v.shop_id
          WHERE v.owner_nid = ? AND v.shop_id <> ?`,
        [request.ownerNid, request.shopId],
      ),
      getPlatformSettings(),
    ]);

    // simple checks the reviewer would otherwise do by hand
    const today = new Date().toISOString().slice(0, 10);
    const dob = new Date(request.ownerDob + 'T00:00:00');
    const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 86400000));
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
    const checks = [
      {
        key: 'licence',
        ok: !!request.tradeLicenceNo || !platform.requireTradeLicence,
        label: request.tradeLicenceNo ? 'Trade licence given' : 'No trade licence',
      },
      {
        key: 'expiry',
        ok: !request.licenceExpiry || request.licenceExpiry > today,
        label: request.licenceExpiry
          ? request.licenceExpiry > today
            ? 'Licence is still valid'
            : 'Licence has expired since it was sent'
          : 'No licence expiry to check',
      },
      {
        key: 'licence_unique',
        ok: licenceMatches.length === 0,
        label: licenceMatches.length
          ? `Licence number also used by ${licenceMatches.map((s) => s.name).join(', ')}`
          : 'Licence number not used by any other shop',
      },
      {
        key: 'nid',
        ok: nidMatches.every((m) => norm(m.ownerNameOnNid) === norm(request.ownerNameOnNid)),
        label: nidMatches.length
          ? nidMatches.every((m) => norm(m.ownerNameOnNid) === norm(request.ownerNameOnNid))
            ? `Same owner also runs ${nidMatches.map((m) => m.shopName).join(', ')}`
            : 'This NID was sent before under a different name'
          : 'NID not seen on any other shop',
      },
      {
        key: 'name',
        ok: owner ? norm(owner.fullName) === norm(request.ownerNameOnNid) : false,
        label:
          owner && norm(owner.fullName) === norm(request.ownerNameOnNid)
            ? 'Name on NID matches the account name'
            : `Name on NID differs from the account name (${owner?.fullName ?? '?'})`,
      },
      { key: 'age', ok: age >= 18, label: `Owner is ${age} years old` },
      {
        key: 'address',
        ok: !!shop && norm(shop.address) === norm(request.shopAddress),
        label:
          shop && norm(shop.address) === norm(request.shopAddress)
            ? 'Shop address matches the profile'
            : 'Shop address differs from the shop profile',
      },
    ];

    return c.json({
      request,
      queue,
      shop: shop!,
      owner: owner!,
      history,
      licenceMatches,
      nidMatches,
      checks,
      slaHours: platform.verificationSlaHours,
    });
  })

  // POST /verifications/:verificationId/review - approve or decline (sp_review_shop_verification)
  .post(
    '/verifications/:verificationId/review',
    requireAdmin('review_verifications'),
    validate('json', reviewVerificationSchema),
    async (c) => {
      const id = paramId(c, 'verificationId');
      const { decision, note, flaggedSections } = c.req.valid('json');
      const user = c.get('user');
      const shopStatus = await withConn(user.fullName, (conn) =>
        callProc<string>(conn, 'sp_review_shop_verification', [
          id,
          user.userId,
          decision,
          note ?? null,
          decision === 'reject' && flaggedSections.length ? flaggedSections.join(',') : null,
        ]),
      );
      return c.json({ ok: true, shopStatus });
    },
  )

  // ------------------------------------------------------------------ shops
  // GET /shops?status=pending&q=
  .get(
    '/shops',
    validate(
      'query',
      z.object({ status: z.enum(SHOP_STATUSES).optional(), q: z.string().trim().optional() }),
    ),
    async (c) => {
      const { status, q } = c.req.valid('query');
      const where: string[] = [];
      const params: unknown[] = [];
      if (status) {
        where.push('s.status = ?');
        params.push(status);
      }
      if (q) {
        where.push(
          '(s.name LIKE ? OR u.full_name LIKE ? OR s.trade_licence_no LIKE ? OR u.phone LIKE ?)',
        );
        params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
      }
      const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const rows = await query<{
        shopId: number;
        name: string;
        shopType: string;
        tradeLicenceNo: string | null;
        address: string;
        phone: string;
        status: string;
        statusNote: string | null;
        createdAt: string;
        verifiedAt: string | null;
        verifiedBy: string | null;
        ownerName: string;
        ownerPhone: string;
        areaName: string;
        thana: string;
        district: string;
        customers: number;
        outstanding: number;
        verificationStatus: string | null;
      }>(
        `SELECT s.shop_id, s.name, s.shop_type, s.trade_licence_no, s.address, s.phone, s.status, s.status_note,
                s.created_at, s.verified_at, v.full_name AS verified_by, u.full_name AS owner_name,
                u.phone AS owner_phone, a.name AS area_name, a.thana, a.district,
                (SELECT COUNT(*) FROM shop_customers sc WHERE sc.shop_id = s.shop_id) AS customers,
                o.total_outstanding AS outstanding,
                (SELECT sv.status FROM shop_verifications sv WHERE sv.shop_id = s.shop_id
                  ORDER BY sv.submitted_at DESC, sv.verification_id DESC LIMIT 1) AS verification_status
           FROM shops s
           JOIN users u ON u.user_id = s.owner_user_id
           JOIN areas a ON a.area_id = s.area_id
           LEFT JOIN users v ON v.user_id = s.verified_by
           JOIN v_shop_outstanding o ON o.shop_id = s.shop_id
           ${sqlWhere}
          ORDER BY s.status = 'pending' DESC, s.created_at DESC`,
        params,
      );
      return c.json(rows);
    },
  )

  // GET /shops/:shopId - one shop: profile, owner, staff, money, verification history
  .get('/shops/:shopId', async (c) => {
    const shopId = paramId(c, 'shopId');
    const shop = await queryOne<{
      shopId: number;
      name: string;
      shopType: string;
      tradeLicenceNo: string | null;
      address: string;
      phone: string;
      email: string | null;
      status: 'pending' | 'active' | 'suspended' | 'closed';
      statusNote: string | null;
      defaultCreditLimit: number;
      defaultDueDays: number;
      createdAt: string;
      verifiedAt: string | null;
      verifiedBy: string | null;
      ownerUserId: number;
      ownerName: string;
      ownerPhone: string;
      ownerEmail: string | null;
      ownerStatus: string;
      ownerLastLoginAt: string | null;
      areaName: string;
      thana: string;
      district: string;
      division: string;
    }>(
      `SELECT s.shop_id, s.name, s.shop_type, s.trade_licence_no, s.address, s.phone, s.email, s.status,
              s.status_note, s.default_credit_limit, s.default_due_days, s.created_at, s.verified_at,
              v.full_name AS verified_by, u.user_id AS owner_user_id, u.full_name AS owner_name,
              u.phone AS owner_phone, u.email AS owner_email, u.status AS owner_status,
              u.last_login_at AS owner_last_login_at, a.name AS area_name, a.thana, a.district, a.division
         FROM shops s
         JOIN users u ON u.user_id = s.owner_user_id
         JOIN areas a ON a.area_id = s.area_id
         LEFT JOIN users v ON v.user_id = s.verified_by
        WHERE s.shop_id = ?`,
      [shopId],
    );
    if (!shop) throw notFound('Shop');
    const [stats, staff, verifications, history] = await Promise.all([
      queryOne<{
        customers: number;
        customersOwing: number;
        totalOutstanding: number;
        overdueAmount: number;
        sales30: number;
        credit30: number;
        collected30: number;
        openDisputes: number;
      }>(
        `SELECT (SELECT COUNT(*) FROM shop_customers sc WHERE sc.shop_id = o.shop_id) AS customers,
                o.customers_owing, o.total_outstanding, o.overdue_amount,
                (SELECT COUNT(*) FROM credit_sales cs JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
                  WHERE sc.shop_id = o.shop_id AND cs.sold_at >= NOW() - INTERVAL 30 DAY) AS sales30,
                (SELECT COALESCE(SUM(cs.total_amount), 0) FROM credit_sales cs
                   JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
                  WHERE sc.shop_id = o.shop_id AND cs.sold_at >= NOW() - INTERVAL 30 DAY) AS credit30,
                (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
                   JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
                  WHERE sc.shop_id = o.shop_id AND p.paid_at >= NOW() - INTERVAL 30 DAY) AS collected30,
                (SELECT COUNT(*) FROM disputes d JOIN credit_sales cs ON cs.sale_id = d.sale_id
                   JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
                  WHERE sc.shop_id = o.shop_id AND d.status = 'open') AS open_disputes
           FROM v_shop_outstanding o WHERE o.shop_id = ?`,
        [shopId],
      ),
      query<{
        userId: number;
        fullName: string;
        phone: string;
        staffRole: string;
        canGiveCredit: number;
        joinedOn: string;
        leftOn: string | null;
      }>(
        `SELECT u.user_id, u.full_name, u.phone, ss.staff_role, ss.can_give_credit, ss.joined_on, ss.left_on
           FROM shop_staff ss JOIN users u ON u.user_id = ss.user_id
          WHERE ss.shop_id = ? ORDER BY ss.left_on IS NULL DESC, ss.joined_on`,
        [shopId],
      ),
      query<VerificationRow>(
        `${sqlVerificationSelect} WHERE v.shop_id = ? ORDER BY v.submitted_at DESC`,
        [shopId],
      ),
      // status changes from the audit log
      query<{
        logId: number;
        oldStatus: string;
        newStatus: string;
        note: string | null;
        changedBy: string;
        changedAt: string;
      }>(
        `SELECT log_id,
                JSON_UNQUOTE(JSON_EXTRACT(old_value, '$.status')) AS old_status,
                JSON_UNQUOTE(JSON_EXTRACT(new_value, '$.status')) AS new_status,
                JSON_UNQUOTE(JSON_EXTRACT(new_value, '$.status_note')) AS note,
                changed_by, changed_at
           FROM audit_log
          WHERE table_name = 'shops' AND record_id = ?
            AND NOT (JSON_EXTRACT(old_value, '$.status') <=> JSON_EXTRACT(new_value, '$.status'))
          ORDER BY changed_at DESC, log_id DESC`,
        [shopId],
      ),
    ]);
    return c.json({
      shop,
      stats: stats!,
      staff: staff.map((s) => ({ ...s, canGiveCredit: s.canGiveCredit === 1 })),
      verifications,
      statusHistory: history.map((h) => ({ ...h, note: h.note === 'null' ? null : h.note })),
    });
  })

  // PATCH /shops/:shopId/status - suspend, bring back, or close a shop (with a reason).
  // trg_shops_bu checks the rules (closed is final, can't close while money is owed)
  .patch(
    '/shops/:shopId/status',
    requireAdmin('manage_shops'),
    validate('json', shopStatusSchema),
    async (c) => {
      const shopId = paramId(c, 'shopId');
      const { action, note } = c.req.valid('json');
      const shop = await queryOne<{ status: string; verifiedAt: string | null }>(
        'SELECT status, verified_at FROM shops WHERE shop_id = ?',
        [shopId],
      );
      if (!shop) throw notFound('Shop');
      if (action === 'reactivate' && shop.status !== 'suspended')
        throw new AppError(422, 'BUSINESS_RULE', 'This shop is not suspended');
      if (action === 'suspend' && shop.status === 'suspended')
        throw new AppError(422, 'BUSINESS_RULE', 'This shop is already suspended');
      // a shop suspended before it was ever verified goes back to waiting, not live
      const newStatus =
        action === 'suspend'
          ? 'suspended'
          : action === 'close'
            ? 'closed'
            : shop.verifiedAt
              ? 'active'
              : 'pending';
      await withConn(c.get('user').fullName, (conn) =>
        execute(
          'UPDATE shops SET status = ?, status_note = ? WHERE shop_id = ?',
          [newStatus, action === 'reactivate' ? null : (note ?? null), shopId],
          conn,
        ),
      );
      return c.json({ ok: true, status: newStatus });
    },
  )

  // ------------------------------------------------------------------ users
  // GET /users?role=&status=&q=
  .get(
    '/users',
    validate(
      'query',
      z.object({
        role: z.enum(USER_ROLES).optional(),
        status: z.enum(['active', 'suspended']).optional(),
        q: z.string().trim().optional(),
        ...pageQuery,
      }),
    ),
    async (c) => {
      const f = c.req.valid('query');
      const where: string[] = [];
      const params: unknown[] = [];
      if (f.role) {
        where.push('u.role = ?');
        params.push(f.role);
      }
      if (f.status) {
        where.push('u.status = ?');
        params.push(f.status);
      }
      if (f.q) {
        where.push('(u.full_name LIKE ? OR u.phone LIKE ? OR u.email LIKE ?)');
        params.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`);
      }
      const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const rows = await query<{
        userId: number;
        fullName: string;
        phone: string;
        email: string | null;
        role: string;
        status: string;
        lastLoginAt: string | null;
        createdAt: string;
        shops: string | null;
        adminRole: string | null;
      }>(
        `SELECT u.user_id, u.full_name, u.phone, u.email, u.role, u.status, u.last_login_at, u.created_at,
                (SELECT GROUP_CONCAT(s.name ORDER BY s.name SEPARATOR ', ')
                   FROM shops s
                  WHERE s.owner_user_id = u.user_id
                     OR s.shop_id IN (SELECT ss.shop_id FROM shop_staff ss WHERE ss.user_id = u.user_id AND ss.left_on IS NULL)
                ) AS shops,
                ap.admin_role
           FROM users u
           LEFT JOIN admin_profiles ap ON ap.user_id = u.user_id
           ${sqlWhere}
          ORDER BY u.created_at DESC
          LIMIT ? OFFSET ?`,
        [...params, f.limit, f.offset],
      );
      const total = await queryOne<{ n: number }>(
        `SELECT COUNT(*) AS n FROM users u ${sqlWhere}`,
        params,
      );
      return c.json({ rows, total: total?.n ?? 0 });
    },
  )

  // GET /users/:userId - one person: their shops, sessions and recent logins
  .get('/users/:userId', async (c) => {
    const userId = paramId(c, 'userId');
    const user = await queryOne<{
      userId: number;
      fullName: string;
      phone: string;
      email: string | null;
      role: string;
      status: string;
      lastLoginAt: string | null;
      createdAt: string;
      adminRole: string | null;
      jobTitle: string | null;
      customerId: number | null;
    }>(
      `SELECT u.user_id, u.full_name, u.phone, u.email, u.role, u.status, u.last_login_at, u.created_at,
              ap.admin_role, ap.job_title, c.customer_id
         FROM users u
         LEFT JOIN admin_profiles ap ON ap.user_id = u.user_id
         LEFT JOIN customers c ON c.user_id = u.user_id
        WHERE u.user_id = ?`,
      [userId],
    );
    if (!user) throw notFound('User');
    const [shops, sessions, logins] = await Promise.all([
      query<{ shopId: number; name: string; status: string; role: string; leftOn: string | null }>(
        `SELECT s.shop_id, s.name, s.status, 'owner' AS role, NULL AS left_on
           FROM shops s WHERE s.owner_user_id = ?
         UNION ALL
         SELECT s.shop_id, s.name, s.status, ss.staff_role, ss.left_on
           FROM shop_staff ss JOIN shops s ON s.shop_id = ss.shop_id WHERE ss.user_id = ?
         UNION ALL
         SELECT s.shop_id, s.name, s.status, 'customer', NULL
           FROM customers c JOIN shop_customers sc ON sc.customer_id = c.customer_id
           JOIN shops s ON s.shop_id = sc.shop_id WHERE c.user_id = ?`,
        [userId, userId, userId],
      ),
      query<{
        sessionId: string;
        createdAt: string;
        lastSeenAt: string;
        ipAddress: string | null;
        userAgent: string | null;
      }>(
        `SELECT session_id, created_at, last_seen_at, ip_address, user_agent
           FROM user_sessions WHERE user_id = ? AND expires_at > NOW() ORDER BY last_seen_at DESC`,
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
           FROM login_events WHERE user_id = ? ORDER BY created_at DESC, event_id DESC LIMIT 15`,
        [userId],
      ),
    ]);
    return c.json({
      user,
      shops,
      sessions,
      logins: logins.map((l) => ({ ...l, success: l.success === 1 })),
    });
  })

  // PATCH /users/:userId - suspend or reactivate. suspending also deletes their sessions
  // so they get logged out everywhere straight away
  .patch(
    '/users/:userId',
    requireAdmin('manage_users'),
    validate('json', updateUserStatusSchema),
    async (c) => {
      const userId = paramId(c, 'userId');
      const { status } = c.req.valid('json');
      if (userId === c.get('user').userId)
        throw new AppError(422, 'BUSINESS_RULE', "You can't suspend yourself");
      await checkUserTarget(userId, c.get('user').adminRole);
      await withTx(c.get('user').fullName, async (conn) => {
        const r = await execute(
          'UPDATE users SET status = ? WHERE user_id = ?',
          [status, userId],
          conn,
        );
        if (!r.affectedRows) throw notFound('User');
        if (status === 'suspended')
          await execute('DELETE FROM user_sessions WHERE user_id = ?', [userId], conn);
      });
      return c.json({ ok: true });
    },
  )

  // POST /users/:userId/reset-password - makes a temporary password (shown once) and
  // logs them out everywhere. they should change it from their account page
  .post('/users/:userId/reset-password', requireAdmin('manage_users'), async (c) => {
    const userId = paramId(c, 'userId');
    if (userId === c.get('user').userId)
      throw new AppError(422, 'BUSINESS_RULE', 'Change your own password from My account');
    await checkUserTarget(userId, c.get('user').adminRole);
    const password = tempPassword();
    const hash = await hashPassword(password);
    await withTx(c.get('user').fullName, async (conn) => {
      await execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [hash, userId], conn);
      await execute('DELETE FROM user_sessions WHERE user_id = ?', [userId], conn);
    });
    return c.json({ ok: true, tempPassword: password });
  })

  // POST /users/:userId/logout - end every session they have
  .post('/users/:userId/logout', requireAdmin('manage_users'), async (c) => {
    const userId = paramId(c, 'userId');
    await checkUserTarget(userId, c.get('user').adminRole);
    const r = await execute('DELETE FROM user_sessions WHERE user_id = ? AND session_id <> ?', [
      userId,
      c.get('sessionId'),
    ]);
    return c.json({ ok: true, loggedOut: r.affectedRows });
  })

  // ------------------------------------------------------------------ admin team
  // GET /admins - the DokanKhata team and what each one can do
  .get('/admins', async (c) => {
    const rows = await query<{
      userId: number;
      fullName: string;
      phone: string;
      email: string | null;
      status: string;
      adminRole: AdminRole | null;
      jobTitle: string | null;
      addedAt: string | null;
      addedByName: string | null;
      lastLoginAt: string | null;
      activeSessions: number;
      reviews30: number;
    }>(
      `SELECT u.user_id, u.full_name, u.phone, u.email, u.status, ap.admin_role, ap.job_title, ap.added_at,
              ab.full_name AS added_by_name, u.last_login_at,
              (SELECT COUNT(*) FROM user_sessions s WHERE s.user_id = u.user_id AND s.expires_at > NOW()) AS active_sessions,
              (SELECT COUNT(*) FROM shop_verifications v
                WHERE v.reviewed_by = u.user_id AND v.reviewed_at >= NOW() - INTERVAL 30 DAY) AS reviews30
         FROM users u
         LEFT JOIN admin_profiles ap ON ap.user_id = u.user_id
         LEFT JOIN users ab ON ab.user_id = ap.added_by
        WHERE u.role = 'admin'
        ORDER BY u.status = 'active' DESC, FIELD(ap.admin_role, 'super_admin', 'reviewer', 'support'), u.full_name`,
    );
    return c.json(rows);
  })

  // POST /admins - add a new admin login. if no password is given we make one and show it once
  .post('/admins', requireAdmin('manage_admins'), validate('json', newAdminSchema), async (c) => {
    const b = c.req.valid('json');
    const me = c.get('user');
    const taken = await queryOne<{ userId: number }>('SELECT user_id FROM users WHERE phone = ?', [
      b.phone,
    ]);
    if (taken)
      throw new AppError(
        409,
        'DUPLICATE',
        'This phone number already has an account. Use another number.',
      );
    const password = b.password || tempPassword();
    const hash = await hashPassword(password);
    const userId = await withTx(me.fullName, async (conn) => {
      const u = await execute(
        `INSERT INTO users (full_name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, 'admin')`,
        [b.fullName, b.phone, b.email, hash],
        conn,
      );
      await execute(
        'INSERT INTO admin_profiles (user_id, admin_role, job_title, added_by) VALUES (?, ?, ?, ?)',
        [u.insertId, b.adminRole, b.jobTitle ?? null, me.userId],
        conn,
      );
      return u.insertId;
    });
    return c.json({ userId, tempPassword: b.password ? null : password }, 201);
  })

  // PATCH /admins/:userId - change someone's admin role or job title
  .patch(
    '/admins/:userId',
    requireAdmin('manage_admins'),
    validate('json', updateAdminSchema),
    async (c) => {
      const userId = paramId(c, 'userId');
      const b = c.req.valid('json');
      if (userId === c.get('user').userId && b.adminRole && b.adminRole !== c.get('user').adminRole)
        throw new AppError(422, 'BUSINESS_RULE', 'Ask another super admin to change your role');
      const target = await queryOne<{ role: string }>('SELECT role FROM users WHERE user_id = ?', [
        userId,
      ]);
      if (!target || target.role !== 'admin') throw notFound('Admin');
      await withConn(c.get('user').fullName, async (conn) => {
        // an admin made before roles existed has no profile yet, so insert-or-update
        await execute(
          `INSERT INTO admin_profiles (user_id, admin_role, job_title, added_by) VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE admin_role = COALESCE(?, admin_role),
                                   job_title = IF(?, ?, job_title)`,
          [
            userId,
            b.adminRole ?? 'support',
            b.jobTitle ?? null,
            c.get('user').userId,
            b.adminRole ?? null,
            b.jobTitle !== undefined ? 1 : 0,
            b.jobTitle ?? null,
          ],
          conn,
        );
      });
      return c.json({ ok: true });
    },
  )

  // ------------------------------------------------------------------ security
  // GET /logins?success=&role=&q=&from&to - every login attempt
  .get(
    '/logins',
    validate(
      'query',
      z.object({
        success: z.enum(['0', '1']).optional(),
        role: z.enum(USER_ROLES).optional(),
        q: z.string().trim().optional(),
        ...dateRangeQuery,
        ...pageQuery,
      }),
    ),
    async (c) => {
      const f = c.req.valid('query');
      const where: string[] = [];
      const params: unknown[] = [];
      if (f.success) {
        where.push('e.success = ?');
        params.push(Number(f.success));
      }
      if (f.role) {
        where.push('u.role = ?');
        params.push(f.role);
      }
      if (f.q) {
        where.push('(e.identifier LIKE ? OR u.full_name LIKE ? OR e.ip_address LIKE ?)');
        params.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`);
      }
      if (f.from) {
        where.push('e.created_at >= ?');
        params.push(f.from);
      }
      if (f.to) {
        where.push('e.created_at < ? + INTERVAL 1 DAY');
        params.push(f.to);
      }
      const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const [rows, total, summary] = await Promise.all([
        query<{
          eventId: number;
          userId: number | null;
          fullName: string | null;
          role: string | null;
          identifier: string;
          success: number;
          failureReason: string | null;
          ipAddress: string | null;
          userAgent: string | null;
          createdAt: string;
        }>(
          `SELECT e.event_id, e.user_id, u.full_name, u.role, e.identifier, e.success, e.failure_reason,
                  e.ip_address, e.user_agent, e.created_at
             FROM login_events e LEFT JOIN users u ON u.user_id = e.user_id
             ${sqlWhere}
            ORDER BY e.created_at DESC, e.event_id DESC
            LIMIT ? OFFSET ?`,
          [...params, f.limit, f.offset],
        ),
        queryOne<{ n: number }>(
          `SELECT COUNT(*) AS n FROM login_events e LEFT JOIN users u ON u.user_id = e.user_id ${sqlWhere}`,
          params,
        ),
        // identifiers with the most wrong tries in the last day, and whether they're locked now
        query<{ identifier: string; failed: number; lastTry: string; lockedUntil: string | null }>(
          `SELECT identifier, COUNT(*) AS failed, MAX(created_at) AS last_try,
                  fn_login_locked_until(identifier) AS locked_until
             FROM login_events
            WHERE success = 0 AND created_at >= NOW() - INTERVAL 1 DAY
            GROUP BY identifier
            ORDER BY failed DESC LIMIT 5`,
        ),
      ]);
      return c.json({
        rows: rows.map((r) => ({ ...r, success: r.success === 1 })),
        total: total?.n ?? 0,
        suspicious: summary,
      });
    },
  )

  // GET /sessions?q= - who is logged in right now
  .get('/sessions', validate('query', z.object({ q: z.string().trim().optional() })), async (c) => {
    const { q } = c.req.valid('query');
    const rows = await query<{
      sessionId: string;
      userId: number;
      fullName: string;
      phone: string;
      role: string;
      createdAt: string;
      lastSeenAt: string;
      expiresAt: string;
      ipAddress: string | null;
      userAgent: string | null;
    }>(
      `SELECT s.session_id, u.user_id, u.full_name, u.phone, u.role, s.created_at, s.last_seen_at,
              s.expires_at, s.ip_address, s.user_agent
         FROM user_sessions s JOIN users u ON u.user_id = s.user_id
        WHERE s.expires_at > NOW() AND (? IS NULL OR u.full_name LIKE ? OR u.phone LIKE ?)
        ORDER BY s.last_seen_at DESC LIMIT 200`,
      [q || null, `%${q ?? ''}%`, `%${q ?? ''}%`],
    );
    const current = c.get('sessionId');
    return c.json(rows.map((r) => ({ ...r, current: r.sessionId === current })));
  })

  // DELETE /sessions/:sessionId - log one device out
  .delete('/sessions/:sessionId', requireAdmin('manage_users'), async (c) => {
    const sessionId = c.req.param('sessionId');
    if (sessionId === c.get('sessionId'))
      throw new AppError(422, 'BUSINESS_RULE', 'That is your own session. Use "Log out" instead.');
    const s = await queryOne<{ userId: number }>(
      'SELECT user_id FROM user_sessions WHERE session_id = ?',
      [sessionId],
    );
    if (!s) throw notFound('Session');
    await checkUserTarget(s.userId, c.get('user').adminRole);
    await execute('DELETE FROM user_sessions WHERE session_id = ?', [sessionId]);
    return c.json({ ok: true });
  })

  // ------------------------------------------------------------------ platform settings
  // GET /settings
  .get('/settings', async (c) => {
    const rows = await query<{
      settingKey: string;
      settingValue: string;
      valueType: 'bool' | 'int' | 'text';
      label: string;
      description: string | null;
      updatedAt: string;
      updatedByName: string | null;
    }>(
      `SELECT p.setting_key, p.setting_value, p.value_type, p.label, p.description, p.updated_at,
              u.full_name AS updated_by_name
         FROM platform_settings p LEFT JOIN users u ON u.user_id = p.updated_by
        ORDER BY FIELD(p.setting_key, 'registrations_open', 'require_trade_licence', 'verification_sla_hours',
                       'new_shop_credit_limit', 'new_shop_due_days', 'max_failed_logins', 'lockout_minutes',
                       'session_days', 'support_phone', 'support_email')`,
    );
    return c.json(rows);
  })

  // PATCH /settings - { setting_key: value } for the ones that changed. the CHECKs make
  // sure flags are 0/1 and numbers are numbers, we add the sensible ranges
  .patch(
    '/settings',
    requireAdmin('manage_settings'),
    validate('json', platformSettingsSchema),
    async (c) => {
      const changes = Object.entries(c.req.valid('json'));
      if (!changes.length) return c.json({ ok: true, updated: 0 });
      for (const [key, value] of changes) {
        const range = SETTING_RANGES[key];
        if (range && (!/^\d+$/.test(value) || +value < range[0] || +value > range[1]))
          throw new AppError(
            400,
            'VALIDATION',
            `${key.replace(/_/g, ' ')} must be ${range[0]} to ${range[1]}`,
          );
        if (key === 'support_phone' && !/^01[3-9]\d{8}$/.test(value))
          throw new AppError(400, 'VALIDATION', 'Support phone must be 01XXXXXXXXX');
        if (key === 'support_email' && !z.email().safeParse(value).success)
          throw new AppError(400, 'VALIDATION', 'Support email is not valid');
      }
      const me = c.get('user');
      await withTx(me.fullName, async (conn) => {
        for (const [key, value] of changes) {
          const r = await execute(
            'UPDATE platform_settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?',
            [value, me.userId, key],
            conn,
          );
          if (!r.affectedRows) throw new AppError(400, 'VALIDATION', `Unknown setting ${key}`);
        }
      });
      return c.json({ ok: true, updated: changes.length });
    },
  )

  // ------------------------------------------------------------------ announcements
  // GET /announcements - all of them, live ones first
  .get('/announcements', async (c) => {
    const rows = await query<{
      announcementId: number;
      title: string;
      body: string;
      audience: 'everyone' | 'shops' | 'customers' | 'admins';
      tone: 'info' | 'warning' | 'success';
      startsAt: string;
      endsAt: string | null;
      isActive: number;
      live: number;
      createdByName: string;
      createdAt: string;
    }>(
      `SELECT a.announcement_id, a.title, a.body, a.audience, a.tone, a.starts_at, a.ends_at, a.is_active,
              (a.is_active = 1 AND a.starts_at <= NOW() AND (a.ends_at IS NULL OR a.ends_at > NOW())) AS live,
              u.full_name AS created_by_name, a.created_at
         FROM announcements a JOIN users u ON u.user_id = a.created_by
        ORDER BY live DESC, a.created_at DESC`,
    );
    return c.json(rows.map((r) => ({ ...r, isActive: r.isActive === 1, live: r.live === 1 })));
  })

  // POST /announcements
  .post(
    '/announcements',
    requireAdmin('manage_announcements'),
    validate('json', announcementSchema),
    async (c) => {
      const b = c.req.valid('json');
      const me = c.get('user');
      const r = await withConn(me.fullName, (conn) =>
        execute(
          `INSERT INTO announcements (title, body, audience, tone, starts_at, ends_at, created_by)
           VALUES (?, ?, ?, ?, COALESCE(?, NOW()), ?, ?)`,
          [b.title, b.body, b.audience, b.tone, b.startsAt ?? null, b.endsAt ?? null, me.userId],
          conn,
        ),
      );
      return c.json({ announcementId: r.insertId }, 201);
    },
  )

  // PATCH /announcements/:announcementId - edit the text, audience or dates
  .patch(
    '/announcements/:announcementId',
    requireAdmin('manage_announcements'),
    validate('json', announcementSchema),
    async (c) => {
      const id = paramId(c, 'announcementId');
      const b = c.req.valid('json');
      const r = await withConn(c.get('user').fullName, (conn) =>
        execute(
          `UPDATE announcements SET title = ?, body = ?, audience = ?, tone = ?,
                  starts_at = COALESCE(?, starts_at), ends_at = ?
            WHERE announcement_id = ?`,
          [b.title, b.body, b.audience, b.tone, b.startsAt ?? null, b.endsAt ?? null, id],
          conn,
        ),
      );
      if (!r.affectedRows) throw notFound('Announcement');
      return c.json({ ok: true });
    },
  )

  // PATCH /announcements/:announcementId/active - turn it on or off
  .patch(
    '/announcements/:announcementId/active',
    requireAdmin('manage_announcements'),
    validate('json', announcementActiveSchema),
    async (c) => {
      const id = paramId(c, 'announcementId');
      const { isActive } = c.req.valid('json');
      const r = await execute('UPDATE announcements SET is_active = ? WHERE announcement_id = ?', [
        isActive ? 1 : 0,
        id,
      ]);
      if (!r.affectedRows) throw notFound('Announcement');
      return c.json({ ok: true });
    },
  )

  // ------------------------------------------------------------------ records & reports
  // GET /audit-log?table=&from=&to= - who changed what
  .get(
    '/audit-log',
    validate(
      'query',
      z.object({ table: z.string().trim().max(64).optional(), ...dateRangeQuery, ...pageQuery }),
    ),
    async (c) => {
      const f = c.req.valid('query');
      const where: string[] = [];
      const params: unknown[] = [];
      if (f.table) {
        where.push('l.table_name = ?');
        params.push(f.table);
      }
      if (f.from) {
        where.push('l.changed_at >= ?');
        params.push(f.from);
      }
      if (f.to) {
        where.push('l.changed_at < ? + INTERVAL 1 DAY');
        params.push(f.to);
      }
      const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const rows = await query<{
        logId: number;
        tableName: string;
        recordId: number;
        action: string;
        oldValue: string | null;
        newValue: string | null;
        changedBy: string;
        changedAt: string;
        customerName: string | null;
        shopName: string | null;
        userName: string | null;
      }>(
        `SELECT l.log_id, l.table_name, l.record_id, l.action, l.old_value, l.new_value, l.changed_by, l.changed_at,
                c.full_name AS customer_name,
                COALESCE(s.name, s2.name, s3.name) AS shop_name,
                au.full_name AS user_name
           FROM audit_log l
           LEFT JOIN shop_customers sc ON l.table_name = 'shop_customers' AND sc.shop_customer_id = l.record_id
           LEFT JOIN customers c       ON c.customer_id = sc.customer_id
           LEFT JOIN shops s           ON s.shop_id = sc.shop_id
           LEFT JOIN shops s2          ON l.table_name = 'shops' AND s2.shop_id = l.record_id
           LEFT JOIN shop_verifications sv ON l.table_name = 'shop_verifications' AND sv.verification_id = l.record_id
           LEFT JOIN shops s3          ON s3.shop_id = sv.shop_id
           LEFT JOIN users au          ON l.table_name IN ('users', 'admin_profiles') AND au.user_id = l.record_id
           ${sqlWhere}
          ORDER BY l.changed_at DESC, l.log_id DESC
          LIMIT ? OFFSET ?`,
        [...params, f.limit, f.offset],
      );
      const [total, tables] = await Promise.all([
        queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM audit_log l ${sqlWhere}`, params),
        query<{ tableName: string; n: number }>(
          'SELECT table_name, COUNT(*) AS n FROM audit_log GROUP BY table_name ORDER BY table_name',
        ),
      ]);
      // old/new are stored as JSON text
      const parse = (v: string | null) => {
        try {
          return v ? (JSON.parse(v) as Record<string, unknown>) : null;
        } catch {
          return null;
        }
      };
      return c.json({
        rows: rows.map((r) => ({ ...r, oldValue: parse(r.oldValue), newValue: parse(r.newValue) })),
        total: total?.n ?? 0,
        tables,
      });
    },
  )

  // GET /reports/area-risk?level=area|thana|district (Q14) - overdue share of money owed, by place
  .get(
    '/reports/area-risk',
    validate('query', z.object({ level: z.enum(['area', 'thana', 'district']).default('area') })),
    async (c) => {
      const { level } = c.req.valid('query');
      // only these fixed GROUP BYs are possible, nothing from the user goes into the SQL
      const sqlGroup = {
        area: 'a.division, a.district, a.thana, a.name',
        thana: 'a.division, a.district, a.thana',
        district: 'a.division, a.district',
      }[level];
      const sqlPlace = { area: 'a.name', thana: 'a.thana', district: 'a.district' }[level];
      const sqlThana = level === 'district' ? 'NULL' : 'a.thana';
      const rows = await query<{
        division: string;
        district: string;
        thana: string | null;
        place: string;
        shops: number;
        customersOwing: number;
        outstanding: number;
        overdue: number;
        overduePct: number | null;
        overdueSales: number;
      }>(
        `SELECT a.division, a.district, ${sqlThana} AS thana, ${sqlPlace} AS place,
              COUNT(DISTINCT s.shop_id) AS shops,
              COUNT(DISTINCT CASE WHEN sb.balance > 0 THEN sb.shop_customer_id END) AS customers_owing,
              COALESCE(SUM(CASE WHEN sb.balance > 0 THEN sb.balance END), 0)      AS outstanding,
              COALESCE(SUM(CASE WHEN sb.days_overdue > 0 THEN sb.balance END), 0) AS overdue,
              ROUND(100 * SUM(CASE WHEN sb.days_overdue > 0 THEN sb.balance END)
                        / NULLIF(SUM(CASE WHEN sb.balance > 0 THEN sb.balance END), 0), 1) AS overdue_pct,
              COUNT(CASE WHEN sb.days_overdue > 0 THEN 1 END) AS overdue_sales
         FROM areas a
         JOIN shops s ON s.area_id = a.area_id
         LEFT JOIN v_sale_balance sb ON sb.shop_id = s.shop_id
        GROUP BY ${sqlGroup}
        ORDER BY overdue_pct DESC, overdue DESC`,
      );
      return c.json(rows);
    },
  )

  // GET /reports/exposure?minShops=3 (Q3) - people who owe money at several shops at once
  .get(
    '/reports/exposure',
    validate('query', z.object({ minShops: z.coerce.number().int().min(2).max(10).default(3) })),
    async (c) => {
      const { minShops } = c.req.valid('query');
      const rows = await query<{
        customerId: number;
        fullName: string;
        phone: string;
        shopsOwed: number;
        totalOutstanding: number;
        overdueAmount: number;
        maxDaysOverdue: number;
        shopNames: string;
        trustScore: number | null;
      }>(
        `SELECT c.customer_id, c.full_name, c.phone,
              COUNT(DISTINCT sb.shop_id) AS shops_owed,
              SUM(sb.balance) AS total_outstanding,
              SUM(CASE WHEN sb.days_overdue > 0 THEN sb.balance ELSE 0 END) AS overdue_amount,
              MAX(sb.days_overdue) AS max_days_overdue,
              GROUP_CONCAT(DISTINCT s.name ORDER BY s.name SEPARATOR ', ') AS shop_names,
              t.score AS trust_score
         FROM v_sale_balance sb
         JOIN customers c ON c.customer_id = sb.customer_id
         JOIN shops s     ON s.shop_id = sb.shop_id
         LEFT JOIN customer_trust_scores t ON t.customer_id = c.customer_id
        WHERE sb.balance > 0
        GROUP BY c.customer_id, c.full_name, c.phone, t.score
       HAVING COUNT(DISTINCT sb.shop_id) >= ?
        ORDER BY shops_owed DESC, total_outstanding DESC`,
        [minShops],
      );
      return c.json(rows);
    },
  );
