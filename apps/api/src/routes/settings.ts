// shop settings and the dashboard numbers, mounted at /api/shops/:shopId/settings
import { Hono } from 'hono';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { closeShopSchema, updateShopSchema } from '@dokankhata/shared';
import { requireOwner, requireShopAccess } from '../auth/guards';
import { execute, pool, query, queryOne, withConn } from '../db';
import { AppError } from '../errors';
import type { AppEnv } from '../lib/env-types';
import { validate } from '../lib/validate';

export const settingsRoutes = new Hono<AppEnv>()
  // GET / - shop profile plus its payment, reminder and receipt settings
  .get('/', async (c) => {
    const shop = await queryOne<{
      shopId: number;
      name: string;
      shopType: string;
      tradeLicenceNo: string | null;
      address: string;
      phone: string;
      email: string | null;
      areaId: number;
      areaName: string;
      thana: string;
      district: string;
      defaultCreditLimit: number;
      defaultDueDays: number;
      acceptBkash: number;
      acceptNagad: number;
      acceptRocket: number;
      bkashNumber: string | null;
      nagadNumber: string | null;
      rocketNumber: string | null;
      remindersEnabled: number;
      reminderDaysBefore: number;
      overdueReminderDays: number;
      receiptNote: string | null;
      status: 'pending' | 'active' | 'suspended' | 'closed';
      statusNote: string | null;
      verifiedAt: string | null;
      createdAt: string;
      ownerName: string;
      totalOutstanding: number;
    }>(
      `SELECT s.shop_id, s.name, s.shop_type, s.trade_licence_no, s.address, s.phone, s.email, s.area_id,
              a.name AS area_name, a.thana, a.district, s.default_credit_limit, s.default_due_days,
              s.accept_bkash, s.accept_nagad, s.accept_rocket, s.bkash_number, s.nagad_number,
              s.rocket_number, s.reminders_enabled, s.reminder_days_before, s.overdue_reminder_days,
              s.receipt_note, s.status, s.status_note, s.verified_at, s.created_at,
              u.full_name AS owner_name, o.total_outstanding
         FROM shops s
         JOIN areas a ON a.area_id = s.area_id
         JOIN users u ON u.user_id = s.owner_user_id
         JOIN v_shop_outstanding o ON o.shop_id = s.shop_id
        WHERE s.shop_id = ?`,
      [c.get('shop').shopId],
    );
    const b = shop!;
    return c.json({
      ...b,
      acceptBkash: b.acceptBkash === 1,
      acceptNagad: b.acceptNagad === 1,
      acceptRocket: b.acceptRocket === 1,
      remindersEnabled: b.remindersEnabled === 1,
    });
  })

  // PATCH / - owner or manager. each settings tab sends only its own fields.
  // the new credit defaults only apply to customers added from now on
  .patch(
    '/',
    requireShopAccess({ manager: true }),
    validate('json', updateShopSchema),
    async (c) => {
      const b = c.req.valid('json');
      const map: [keyof typeof b, string][] = [
        ['name', 'name'],
        ['shopType', 'shop_type'],
        ['areaId', 'area_id'],
        ['address', 'address'],
        ['phone', 'phone'],
        ['email', 'email'],
        ['defaultCreditLimit', 'default_credit_limit'],
        ['defaultDueDays', 'default_due_days'],
        ['acceptBkash', 'accept_bkash'],
        ['acceptNagad', 'accept_nagad'],
        ['acceptRocket', 'accept_rocket'],
        ['bkashNumber', 'bkash_number'],
        ['nagadNumber', 'nagad_number'],
        ['rocketNumber', 'rocket_number'],
        ['remindersEnabled', 'reminders_enabled'],
        ['reminderDaysBefore', 'reminder_days_before'],
        ['overdueReminderDays', 'overdue_reminder_days'],
        ['receiptNote', 'receipt_note'],
      ];
      const cols = map.filter(([k]) => b[k] !== undefined);
      if (!cols.length) return c.json({ ok: true });
      const sqlSet = cols.map(([, col]) => `${col} = ?`).join(', ');
      await withConn(c.get('user').fullName, (conn) =>
        execute(
          `UPDATE shops SET ${sqlSet} WHERE shop_id = ?`,
          [...cols.map(([k]) => b[k]), c.get('shop').shopId],
          conn,
        ),
      );
      return c.json({ ok: true });
    },
  )

  // POST /close - the owner closes the shop for good. trg_shops_bu refuses while
  // customers still owe money, and a closed shop can't be opened again
  .post('/close', requireOwner, validate('json', closeShopSchema), async (c) => {
    const { confirmName, reason } = c.req.valid('json');
    const shop = c.get('shop');
    if (confirmName.toLowerCase() !== shop.shopName.toLowerCase())
      throw new AppError(422, 'BUSINESS_RULE', 'The name you typed does not match the shop name');
    await withConn(c.get('user').fullName, (conn) =>
      execute(
        `UPDATE shops SET status = 'closed', status_note = ? WHERE shop_id = ?`,
        [`Closed by the owner: ${reason}`.slice(0, 255), shop.shopId],
        conn,
      ),
    );
    return c.json({ ok: true });
  })

  // GET /export?type=customers|sales|payments - a CSV the owner can open in Excel
  .get(
    '/export',
    requireShopAccess({ manager: true }),
    validate('query', z.object({ type: z.enum(['customers', 'sales', 'payments']) })),
    async (c) => {
      const { type } = c.req.valid('query');
      const shopId = c.get('shop').shopId;
      // fixed queries, picked by name. nothing from the user goes into the SQL
      const sqlExport = {
        customers: `SELECT b.full_name AS customer, b.phone, b.status, b.credit_limit, b.total_credit,
                           b.total_paid, b.total_adjusted, b.balance, b.max_days_overdue,
                           t.score AS trust_score
                      FROM v_customer_balance b
                      LEFT JOIN customer_trust_scores t ON t.customer_id = b.customer_id
                     WHERE b.shop_id = ? ORDER BY b.full_name`,
        sales: `SELECT sb.sale_id, c.full_name AS customer, c.phone, sb.sold_at, sb.due_date, sb.status,
                       sb.total_amount, sb.paid_amount, sb.adjusted_amount, sb.balance, sb.days_overdue
                  FROM v_sale_balance sb JOIN customers c ON c.customer_id = sb.customer_id
                 WHERE sb.shop_id = ? ORDER BY sb.sold_at DESC`,
        payments: `SELECT p.payment_id, c.full_name AS customer, c.phone, p.paid_at, p.method, p.trx_ref,
                          p.amount, u.full_name AS received_by
                     FROM payments p
                     JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
                     JOIN customers c ON c.customer_id = sc.customer_id
                     JOIN users u ON u.user_id = p.received_by
                    WHERE sc.shop_id = ? ORDER BY p.paid_at DESC`,
      }[type];
      const [rows] = await pool.query<RowDataPacket[]>(sqlExport, [shopId]);
      const cell = (v: unknown) => {
        const t = v === null || v === undefined ? '' : String(v);
        return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
      };
      const head = rows[0] ? Object.keys(rows[0]) : [];
      const csv = [head.join(','), ...rows.map((r) => head.map((h) => cell(r[h])).join(','))].join(
        '\r\n',
      );
      const today = new Date().toISOString().slice(0, 10);
      // BOM first so Excel reads the Bangla names right
      return c.body('\uFEFF' + csv, 200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="dokankhata-${type}-${today}.csv"`,
      });
    },
  )

  // GET /dashboard - everything on the shop's home page in one call
  .get('/dashboard', async (c) => {
    const shopId = c.get('shop').shopId;
    const [kpis, aging, overLimit, vanished, dso, lowStock, dueSoon] = await Promise.all([
      queryOne<{
        customersOwing: number;
        totalOutstanding: number;
        overdueAmount: number;
        collectedThisMonth: number;
        creditThisMonth: number;
      }>(
        `SELECT o.customers_owing, o.total_outstanding, o.overdue_amount,
                (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
                   JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
                  WHERE sc.shop_id = o.shop_id AND p.paid_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS collected_this_month,
                (SELECT COALESCE(SUM(cs.total_amount), 0) FROM credit_sales cs
                   JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
                  WHERE sc.shop_id = o.shop_id AND cs.sold_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS credit_this_month
           FROM v_shop_outstanding o WHERE o.shop_id = ?`,
        [shopId],
      ),
      queryOne<{
        notYetDue: number;
        overdue130: number;
        overdue3160: number;
        overdue6190: number;
        overdue90Plus: number;
      }>(
        `SELECT not_yet_due, overdue_1_30, overdue_31_60, overdue_61_90, overdue_90_plus
           FROM v_aging WHERE shop_id = ?`,
        [shopId],
      ),
      // Q2: accounts whose balance is over their credit limit
      query<{
        shopCustomerId: number;
        fullName: string;
        phone: string;
        balance: number;
        creditLimit: number;
        overBy: number;
        status: string;
      }>(
        `SELECT b.shop_customer_id, b.full_name, b.phone, b.balance, b.credit_limit,
                b.balance - b.credit_limit AS over_by, b.status
           FROM v_customer_balance b
          WHERE b.shop_id = ? AND b.balance > b.credit_limit
          ORDER BY over_by DESC`,
        [shopId],
      ),
      // Q4: still owe money but haven't bought or paid anything in 60 days
      query<{
        shopCustomerId: number;
        fullName: string;
        phone: string;
        balance: number;
        lastPurchaseAt: string | null;
        lastPaymentAt: string | null;
      }>(
        `SELECT b.shop_customer_id, b.full_name, b.phone, b.balance, b.last_purchase_at,
                (SELECT MAX(p.paid_at) FROM payments p WHERE p.shop_customer_id = b.shop_customer_id) AS last_payment_at
           FROM v_customer_balance b
          WHERE b.shop_id = ? AND b.balance > 0
            AND NOT EXISTS (SELECT 1 FROM credit_sales cs
                             WHERE cs.shop_customer_id = b.shop_customer_id AND cs.sold_at >= NOW() - INTERVAL 60 DAY)
            AND NOT EXISTS (SELECT 1 FROM payments p
                             WHERE p.shop_customer_id = b.shop_customer_id AND p.paid_at >= NOW() - INTERVAL 60 DAY)
          ORDER BY b.balance DESC`,
        [shopId],
      ),
      // Q16: days sales outstanding, how long the shop waits to get paid (paid sales, last 90 days)
      queryOne<{ dso: number | null; paidSales: number }>(
        `SELECT ROUND(AVG(DATEDIFF(sb.last_paid_at, sb.sold_at)), 1) AS dso, COUNT(*) AS paid_sales
           FROM v_sale_balance sb
          WHERE sb.shop_id = ? AND sb.status = 'paid' AND sb.last_paid_at IS NOT NULL
            AND sb.sold_at >= NOW() - INTERVAL 90 DAY`,
        [shopId],
      ),
      query<{
        shopProductId: number;
        name: string;
        unit: string;
        stockQty: number;
        reorderLevel: number;
      }>(
        `SELECT sp.shop_product_id, p.name, p.unit, sp.stock_qty, sp.reorder_level
           FROM shop_products sp JOIN products p ON p.product_id = sp.product_id
          WHERE sp.shop_id = ? AND sp.is_active = 1 AND sp.track_stock = 1 AND sp.stock_qty <= sp.reorder_level
          ORDER BY sp.stock_qty / NULLIF(sp.reorder_level, 0)`,
        [shopId],
      ),
      query<{
        saleId: number;
        shopCustomerId: number;
        customerName: string;
        dueDate: string;
        balance: number;
      }>(
        `SELECT sb.sale_id, sb.shop_customer_id, c.full_name AS customer_name, sb.due_date, sb.balance
           FROM v_sale_balance sb JOIN customers c ON c.customer_id = sb.customer_id
          WHERE sb.shop_id = ? AND sb.balance > 0 AND sb.status <> 'disputed'
            AND sb.due_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 7 DAY
          ORDER BY sb.due_date`,
        [shopId],
      ),
    ]);
    return c.json({
      kpis: kpis!,
      aging: aging!,
      overLimit,
      vanished,
      dso: dso!,
      lowStock,
      dueSoon,
    });
  });
