// customer portal, mounted at /api/portal (customers only)
// everything here is filtered by the logged-in customer's own customer_id, so nobody can
// see another person's khata by changing an id in the URL. no tables were added for the
// portal: it reads the same ledger the shops write
import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  customerProfileSchema,
  customerPromiseSchema,
  newDisputeSchema,
  pageQuery,
  PAYMENT_METHODS,
  portalPaySchema,
} from '@dokankhata/shared';
import { callProc, execute, query, queryOne, withConn } from '../db';
import { AppError, forbidden, notFound } from '../errors';
import type { AppEnv } from '../lib/env-types';
import { paramId } from '../lib/ownership';
import { getStatement } from '../lib/statement';
import { validate } from '../lib/validate';
import { paymentAllocations } from './payments';

// customer logins should always be linked, but just in case
function myCustomerId(c: { get: (k: 'user') => { customerId: number | null } }) {
  const id = c.get('user').customerId;
  if (!id) throw forbidden('This login is not linked to a customer yet');
  return id;
}

async function myAccount(shopCustomerId: number, customerId: number) {
  const acct = await queryOne<{ shopCustomerId: number; shopId: number }>(
    'SELECT shop_customer_id, shop_id FROM shop_customers WHERE shop_customer_id = ? AND customer_id = ?',
    [shopCustomerId, customerId],
  );
  if (!acct) throw notFound('Account');
  return acct;
}

// one row per shop I buy from: what I owe, my terms, and how to reach/pay the shop
export interface MyAccountRow {
  shopCustomerId: number;
  shopId: number;
  shopName: string;
  shopType: string;
  shopPhone: string;
  shopAddress: string;
  shopStatus: string;
  areaName: string;
  thana: string;
  acceptBkash: boolean;
  acceptNagad: boolean;
  acceptRocket: boolean;
  bkashNumber: string | null;
  nagadNumber: string | null;
  rocketNumber: string | null;
  balance: number;
  creditLimit: number;
  availableCredit: number;
  status: 'active' | 'blocked' | 'closed';
  blockedReason: string | null;
  dueDays: number;
  joinedOn: string;
  unpaidSales: number;
  overdueAmount: number;
  maxDaysOverdue: number;
  nextDueDate: string | null;
  lastPurchaseAt: string | null;
  lastPaymentAt: string | null;
}

const sqlAccounts = `
  SELECT b.shop_customer_id, b.shop_id, b.shop_name, s.shop_type, s.phone AS shop_phone,
         s.address AS shop_address, s.status AS shop_status, a.name AS area_name, a.thana,
         s.accept_bkash, s.accept_nagad, s.accept_rocket, s.bkash_number, s.nagad_number, s.rocket_number,
         b.balance, b.credit_limit, b.available_credit, b.status, sc.blocked_reason, sc.due_days, sc.joined_on,
         b.unpaid_sales, b.max_days_overdue, b.last_purchase_at,
         (SELECT COALESCE(SUM(sb.balance), 0) FROM v_sale_balance sb
           WHERE sb.shop_customer_id = b.shop_customer_id AND sb.days_overdue > 0)       AS overdue_amount,
         (SELECT MIN(sb.due_date) FROM v_sale_balance sb
           WHERE sb.shop_customer_id = b.shop_customer_id AND sb.balance > 0
             AND sb.due_date >= CURDATE())                                              AS next_due_date,
         (SELECT MAX(p.paid_at) FROM payments p WHERE p.shop_customer_id = b.shop_customer_id) AS last_payment_at
    FROM v_customer_balance b
    JOIN shop_customers sc ON sc.shop_customer_id = b.shop_customer_id
    JOIN shops s ON s.shop_id = b.shop_id
    JOIN areas a ON a.area_id = s.area_id`;

type RawAccount = Omit<MyAccountRow, 'acceptBkash' | 'acceptNagad' | 'acceptRocket'> & {
  acceptBkash: number;
  acceptNagad: number;
  acceptRocket: number;
};
const fixAccount = (r: RawAccount): MyAccountRow => ({
  ...r,
  acceptBkash: r.acceptBkash === 1,
  acceptNagad: r.acceptNagad === 1,
  acceptRocket: r.acceptRocket === 1,
});

async function myAccounts(customerId: number) {
  const rows = await query<RawAccount>(
    `${sqlAccounts} WHERE b.customer_id = ? ORDER BY b.balance DESC, b.last_purchase_at DESC`,
    [customerId],
  );
  return rows.map(fixAccount);
}

const ACTIVITY_KINDS = [
  'sale',
  'payment',
  'adjustment',
  'dispute_raised',
  'dispute_resolved',
  'promise_made',
  'promise_resolved',
  'reminder',
] as const;

export const portalRoutes = new Hono<AppEnv>()
  // GET /home - everything on the portal's first page in one call
  .get('/home', async (c) => {
    const customerId = myCustomerId(c);
    const [accounts, dueSoon, counts, trust, recent] = await Promise.all([
      myAccounts(customerId),
      // unpaid bills, late ones first, then whatever is due in the next 30 days
      query<{
        saleId: number;
        shopCustomerId: number;
        shopName: string;
        soldAt: string;
        dueDate: string;
        totalAmount: number;
        balance: number;
        daysOverdue: number;
        status: string;
      }>(
        `SELECT sb.sale_id, sb.shop_customer_id, s.name AS shop_name, sb.sold_at, sb.due_date,
                sb.total_amount, sb.balance, sb.days_overdue, sb.status
           FROM v_sale_balance sb JOIN shops s ON s.shop_id = sb.shop_id
          WHERE sb.customer_id = ? AND sb.balance > 0 AND sb.status <> 'disputed'
            AND sb.due_date <= CURDATE() + INTERVAL 30 DAY
          ORDER BY sb.due_date, sb.sale_id
          LIMIT 20`,
        [customerId],
      ),
      queryOne<{ openDisputes: number; pendingPromises: number; remindersWeek: number }>(
        `SELECT (SELECT COUNT(*) FROM disputes d
                   JOIN credit_sales cs ON cs.sale_id = d.sale_id
                   JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
                  WHERE sc.customer_id = ? AND d.status = 'open') AS open_disputes,
                (SELECT COUNT(*) FROM promises p
                   JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
                  WHERE sc.customer_id = ? AND p.status = 'pending') AS pending_promises,
                (SELECT COUNT(*) FROM reminders r
                   JOIN shop_customers sc ON sc.shop_customer_id = r.shop_customer_id
                  WHERE sc.customer_id = ? AND r.status IN ('sent', 'queued')
                    AND r.scheduled_for BETWEEN CURDATE() - INTERVAL 7 DAY AND CURDATE()) AS reminders_week`,
        [customerId, customerId, customerId],
      ),
      queryOne<{ score: number; onTimePct: number | null; calculatedAt: string }>(
        'SELECT score, on_time_pct, calculated_at FROM customer_trust_scores WHERE customer_id = ?',
        [customerId],
      ),
      activity(customerId, { limit: 6, offset: 0 }),
    ]);
    const totalOwed = accounts.reduce((s, a) => s + a.balance, 0);
    const overdue = accounts.reduce((s, a) => s + a.overdueAmount, 0);
    return c.json({
      totalOwed: Math.round(totalOwed * 100) / 100,
      overdueAmount: Math.round(overdue * 100) / 100,
      shopsOwed: accounts.filter((a) => a.balance > 0).length,
      accounts,
      dueSoon,
      counts: counts!,
      trust,
      recent: recent.rows,
    });
  })

  // GET /balances - what I owe at every shop (kept for older pages and the smoke test)
  .get('/balances', async (c) => {
    const accounts = await myAccounts(myCustomerId(c));
    const total = accounts.reduce((s, r) => s + r.balance, 0);
    return c.json({
      totalOwed: Math.round(total * 100) / 100,
      shopsOwed: accounts.filter((r) => r.balance > 0).length,
      accounts,
    });
  })

  // GET /accounts/:shopCustomerId - my account at one shop: terms, the shop's contact and
  // wallets, khata (Q7), bills, payments, monthly statements, promises, disputes, guarantors
  .get('/accounts/:shopCustomerId', async (c) => {
    const id = paramId(c, 'shopCustomerId');
    const customerId = myCustomerId(c);
    await myAccount(id, customerId);
    const [account, statement, bills, payments, statements, promises, disputes, guarantors] =
      await Promise.all([
        queryOne<RawAccount>(`${sqlAccounts} WHERE b.shop_customer_id = ?`, [id]),
        getStatement(id),
        query<{
          saleId: number;
          soldAt: string;
          dueDate: string;
          totalAmount: number;
          paidAmount: number;
          adjustedAmount: number;
          balance: number;
          daysOverdue: number;
          status: string;
          items: number;
          note: string | null;
          hasOpenDispute: number;
        }>(
          `SELECT sb.sale_id, sb.sold_at, sb.due_date, sb.total_amount, sb.paid_amount, sb.adjusted_amount,
                  sb.balance, sb.days_overdue, sb.status,
                  (SELECT COUNT(*) FROM credit_sale_items i WHERE i.sale_id = sb.sale_id) AS items,
                  cs.note,
                  EXISTS (SELECT 1 FROM disputes d WHERE d.sale_id = sb.sale_id AND d.status = 'open') AS has_open_dispute
             FROM v_sale_balance sb JOIN credit_sales cs ON cs.sale_id = sb.sale_id
            WHERE sb.shop_customer_id = ?
            ORDER BY sb.sold_at DESC, sb.sale_id DESC`,
          [id],
        ),
        query<{
          paymentId: number;
          paidAt: string;
          amount: number;
          method: string;
          trxRef: string | null;
          bills: number;
        }>(
          `SELECT p.payment_id, p.paid_at, p.amount, p.method, p.trx_ref,
                  (SELECT COUNT(*) FROM payment_allocations pa WHERE pa.payment_id = p.payment_id) AS bills
             FROM payments p WHERE p.shop_customer_id = ?
            ORDER BY p.paid_at DESC, p.payment_id DESC`,
          [id],
        ),
        query<{
          statementMonth: string;
          openingBalance: number;
          creditTotal: number;
          paidTotal: number;
          adjustmentTotal: number;
          closingBalance: number;
        }>(
          `SELECT statement_month, opening_balance, credit_total, paid_total, adjustment_total, closing_balance
             FROM monthly_statements WHERE shop_customer_id = ? ORDER BY statement_month DESC`,
          [id],
        ),
        query<{
          promiseId: number;
          promisedAmount: number;
          promisedDate: string;
          status: string;
          createdAt: string;
          resolvedAt: string | null;
          recordedByName: string;
          byMe: number;
        }>(
          `SELECT p.promise_id, p.promised_amount, p.promised_date, p.status, p.created_at, p.resolved_at,
                  u.full_name AS recorded_by_name, (u.role = 'customer') AS by_me
             FROM promises p JOIN users u ON u.user_id = p.recorded_by
            WHERE p.shop_customer_id = ? ORDER BY p.created_at DESC`,
          [id],
        ),
        query<{
          disputeId: number;
          saleId: number;
          reason: string;
          status: string;
          resolution: string | null;
          raisedAt: string;
          resolvedAt: string | null;
        }>(
          `SELECT d.dispute_id, d.sale_id, d.reason, d.status, d.resolution, d.raised_at, d.resolved_at
             FROM disputes d JOIN credit_sales cs ON cs.sale_id = d.sale_id
            WHERE cs.shop_customer_id = ? ORDER BY d.raised_at DESC`,
          [id],
        ),
        query<{ fullName: string; guaranteeLimit: number }>(
          `SELECT c.full_name, g.guarantee_limit
             FROM customer_guarantors g JOIN customers c ON c.customer_id = g.guarantor_customer_id
            WHERE g.shop_customer_id = ?`,
          [id],
        ),
      ]);
    return c.json({
      account: fixAccount(account!),
      statement,
      bills: bills.map((b) => ({ ...b, hasOpenDispute: b.hasOpenDispute === 1 })),
      payments,
      statements,
      promises: promises.map((p) => ({ ...p, byMe: p.byMe === 1 })),
      disputes,
      guarantors,
    });
  })

  // GET /statement/:shopCustomerId - my khata page at one shop (same Q7 query as the shop side)
  .get('/statement/:shopCustomerId', async (c) => {
    const id = paramId(c, 'shopCustomerId');
    await myAccount(id, myCustomerId(c));
    return c.json(await getStatement(id));
  })

  // GET /bills/:saleId - one bill: what I bought, what paid it off, discounts/returns, disputes
  .get('/bills/:saleId', async (c) => {
    const saleId = paramId(c, 'saleId');
    const customerId = myCustomerId(c);
    const sale = await queryOne<{
      saleId: number;
      shopCustomerId: number;
      shopId: number;
      shopName: string;
      shopPhone: string;
      soldAt: string;
      dueDate: string;
      totalAmount: number;
      paidAmount: number;
      adjustedAmount: number;
      balance: number;
      daysOverdue: number;
      status: string;
      note: string | null;
      soldBy: string;
    }>(
      `SELECT sb.sale_id, sb.shop_customer_id, sb.shop_id, s.name AS shop_name, s.phone AS shop_phone,
              sb.sold_at, sb.due_date, sb.total_amount, sb.paid_amount, sb.adjusted_amount, sb.balance,
              sb.days_overdue, sb.status, cs.note, u.full_name AS sold_by
         FROM v_sale_balance sb
         JOIN credit_sales cs ON cs.sale_id = sb.sale_id
         JOIN shops s ON s.shop_id = sb.shop_id
         JOIN users u ON u.user_id = cs.staff_user_id
        WHERE sb.sale_id = ? AND sb.customer_id = ?`,
      [saleId, customerId],
    );
    if (!sale) throw notFound('Bill');
    const [items, paidBy, adjustments, disputes] = await Promise.all([
      query<{
        itemId: number;
        name: string;
        banglaName: string | null;
        brand: string | null;
        unit: string;
        qty: number;
        unitPrice: number;
        lineTotal: number;
      }>(
        `SELECT i.item_id, p.name, p.bangla_name, p.brand, p.unit, i.qty, i.unit_price, i.line_total
           FROM credit_sale_items i
           JOIN shop_products sp ON sp.shop_product_id = i.shop_product_id
           JOIN products p ON p.product_id = sp.product_id
          WHERE i.sale_id = ? ORDER BY i.item_id`,
        [saleId],
      ),
      query<{
        paymentId: number;
        paidAt: string;
        method: string;
        trxRef: string | null;
        amount: number;
      }>(
        `SELECT p.payment_id, p.paid_at, p.method, p.trx_ref, pa.amount
           FROM payment_allocations pa JOIN payments p ON p.payment_id = pa.payment_id
          WHERE pa.sale_id = ? ORDER BY p.paid_at`,
        [saleId],
      ),
      query<{
        adjustmentId: number;
        adjType: string;
        amount: number;
        reason: string;
        createdAt: string;
      }>(
        `SELECT adjustment_id, adj_type, amount, reason, created_at
           FROM adjustments WHERE sale_id = ? ORDER BY created_at`,
        [saleId],
      ),
      query<{
        disputeId: number;
        reason: string;
        status: string;
        resolution: string | null;
        raisedAt: string;
        resolvedAt: string | null;
      }>(
        `SELECT dispute_id, reason, status, resolution, raised_at, resolved_at
           FROM disputes WHERE sale_id = ? ORDER BY raised_at DESC`,
        [saleId],
      ),
    ]);
    return c.json({
      sale,
      items,
      paidBy,
      adjustments,
      disputes,
      canDispute: !disputes.some((d) => d.status === 'open') && sale.status !== 'written_off',
    });
  })

  // GET /sales/:shopCustomerId - my recent sales at a shop, for the dispute form
  .get('/sales/:shopCustomerId', async (c) => {
    const id = paramId(c, 'shopCustomerId');
    await myAccount(id, myCustomerId(c));
    const rows = await query<{
      saleId: number;
      soldAt: string;
      totalAmount: number;
      balance: number;
      status: string;
      hasOpenDispute: number;
    }>(
      `SELECT sb.sale_id, sb.sold_at, sb.total_amount, sb.balance, sb.status,
              EXISTS (SELECT 1 FROM disputes d WHERE d.sale_id = sb.sale_id AND d.status = 'open') AS has_open_dispute
         FROM v_sale_balance sb
        WHERE sb.shop_customer_id = ?
        ORDER BY sb.sold_at DESC
        LIMIT 100`,
      [id],
    );
    return c.json(rows.map((r) => ({ ...r, hasOpenDispute: r.hasOpenDispute === 1 })));
  })

  // GET /payments?shopCustomerId=&method= - everything I've paid, at every shop
  .get(
    '/payments',
    validate(
      'query',
      z.object({
        shopCustomerId: z.coerce.number().int().positive().optional(),
        method: z.enum(PAYMENT_METHODS).optional(),
        ...pageQuery,
      }),
    ),
    async (c) => {
      const f = c.req.valid('query');
      const customerId = myCustomerId(c);
      const where = ['sc.customer_id = ?'];
      const params: unknown[] = [customerId];
      if (f.shopCustomerId) {
        where.push('p.shop_customer_id = ?');
        params.push(f.shopCustomerId);
      }
      if (f.method) {
        where.push('p.method = ?');
        params.push(f.method);
      }
      const sqlWhere = where.join(' AND ');
      const [rows, totals] = await Promise.all([
        query<{
          paymentId: number;
          shopCustomerId: number;
          shopName: string;
          paidAt: string;
          amount: number;
          method: string;
          trxRef: string | null;
          receivedBy: string;
          bills: number;
        }>(
          `SELECT p.payment_id, p.shop_customer_id, s.name AS shop_name, p.paid_at, p.amount, p.method,
                  p.trx_ref, u.full_name AS received_by,
                  (SELECT COUNT(*) FROM payment_allocations pa WHERE pa.payment_id = p.payment_id) AS bills
             FROM payments p
             JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
             JOIN shops s ON s.shop_id = sc.shop_id
             JOIN users u ON u.user_id = p.received_by
            WHERE ${sqlWhere}
            ORDER BY p.paid_at DESC, p.payment_id DESC
            LIMIT ? OFFSET ?`,
          [...params, f.limit, f.offset],
        ),
        queryOne<{ n: number; sumAmount: number }>(
          `SELECT COUNT(*) AS n, COALESCE(SUM(p.amount), 0) AS sum_amount
             FROM payments p JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
            WHERE ${sqlWhere}`,
          params,
        ),
      ]);
      return c.json({ rows, total: totals?.n ?? 0, sumAmount: totals?.sumAmount ?? 0 });
    },
  )

  // GET /payments/:paymentId - a receipt: which bills it cleared, plus the shop's receipt note
  .get('/payments/:paymentId', async (c) => {
    const paymentId = paramId(c, 'paymentId');
    const payment = await queryOne<{
      paymentId: number;
      shopCustomerId: number;
      shopName: string;
      shopPhone: string;
      receiptNote: string | null;
      paidAt: string;
      amount: number;
      method: string;
      trxRef: string | null;
      receivedBy: string;
    }>(
      `SELECT p.payment_id, p.shop_customer_id, s.name AS shop_name, s.phone AS shop_phone, s.receipt_note,
              p.paid_at, p.amount, p.method, p.trx_ref, u.full_name AS received_by
         FROM payments p
         JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
         JOIN shops s ON s.shop_id = sc.shop_id
         JOIN users u ON u.user_id = p.received_by
        WHERE p.payment_id = ? AND sc.customer_id = ?`,
      [paymentId, myCustomerId(c)],
    );
    if (!payment) throw notFound('Payment');
    return c.json({ payment, allocations: await paymentAllocations(paymentId) });
  })

  // GET /disputes - every dispute about my bills, mine or recorded at the counter
  .get('/disputes', async (c) => {
    const rows = await query<{
      disputeId: number;
      saleId: number;
      shopCustomerId: number;
      shopName: string;
      saleTotal: number;
      soldAt: string;
      reason: string;
      status: 'open' | 'accepted' | 'rejected';
      resolution: string | null;
      resolvedByName: string | null;
      raisedAt: string;
      resolvedAt: string | null;
    }>(
      `SELECT d.dispute_id, d.sale_id, cs.shop_customer_id, s.name AS shop_name, cs.total_amount AS sale_total,
              cs.sold_at, d.reason, d.status, d.resolution, u.full_name AS resolved_by_name,
              d.raised_at, d.resolved_at
         FROM disputes d
         JOIN credit_sales cs ON cs.sale_id = d.sale_id
         JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
         JOIN shops s ON s.shop_id = sc.shop_id
         LEFT JOIN users u ON u.user_id = d.resolved_by
        WHERE sc.customer_id = ?
        ORDER BY d.status = 'open' DESC, d.raised_at DESC`,
      [myCustomerId(c)],
    );
    return c.json(rows);
  })

  // POST /disputes - "I never bought this". only on my own sales
  .post('/disputes', validate('json', newDisputeSchema), async (c) => {
    const { saleId, reason } = c.req.valid('json');
    const customerId = myCustomerId(c);
    const sale = await queryOne<{ saleId: number }>(
      `SELECT cs.sale_id FROM credit_sales cs
         JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
        WHERE cs.sale_id = ? AND sc.customer_id = ?`,
      [saleId, customerId],
    );
    if (!sale) throw notFound('Sale');
    const r = await withConn(c.get('user').fullName, (conn) =>
      execute(
        'INSERT INTO disputes (sale_id, raised_by_customer_id, reason) VALUES (?, ?, ?)',
        [saleId, customerId, reason],
        conn,
      ),
    );
    return c.json({ disputeId: r.insertId }, 201);
  })

  // GET /promises - "I'll pay on the 5th", made by me or noted by the shop
  .get('/promises', async (c) => {
    const rows = await query<{
      promiseId: number;
      shopCustomerId: number;
      shopName: string;
      promisedAmount: number;
      promisedDate: string;
      status: 'pending' | 'kept' | 'broken';
      createdAt: string;
      resolvedAt: string | null;
      recordedByName: string;
      byMe: number;
    }>(
      `SELECT p.promise_id, p.shop_customer_id, s.name AS shop_name, p.promised_amount, p.promised_date,
              p.status, p.created_at, p.resolved_at, u.full_name AS recorded_by_name,
              (u.role = 'customer') AS by_me
         FROM promises p
         JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
         JOIN shops s ON s.shop_id = sc.shop_id
         JOIN users u ON u.user_id = p.recorded_by
        WHERE sc.customer_id = ?
        ORDER BY p.status = 'pending' DESC, p.promised_date DESC`,
      [myCustomerId(c)],
    );
    return c.json(rows.map((r) => ({ ...r, byMe: r.byMe === 1 })));
  })

  // POST /promises - I promise to pay. the nightly ev_check_promises marks it kept or broken
  // like any other promise, and a broken one counts against my trust score, so the limits
  // below stop a customer from setting themselves up to fail
  .post('/promises', validate('json', customerPromiseSchema), async (c) => {
    const { shopCustomerId, promisedAmount, promisedDate } = c.req.valid('json');
    const customerId = myCustomerId(c);
    await myAccount(shopCustomerId, customerId);
    const acct = await queryOne<{ balance: number; pending: number; daysAhead: number }>(
      `SELECT b.balance,
              (SELECT COUNT(*) FROM promises p WHERE p.shop_customer_id = b.shop_customer_id
                 AND p.status = 'pending') AS pending,
              DATEDIFF(?, CURDATE()) AS days_ahead
         FROM v_customer_balance b WHERE b.shop_customer_id = ?`,
      [promisedDate, shopCustomerId],
    );
    if (!acct || acct.balance <= 0)
      throw new AppError(422, 'BUSINESS_RULE', "You don't owe this shop anything");
    if (acct.pending > 0)
      throw new AppError(
        422,
        'BUSINESS_RULE',
        'You already have a promise waiting at this shop. Keep that one first.',
      );
    if (promisedAmount > acct.balance)
      throw new AppError(422, 'BUSINESS_RULE', `You only owe Tk ${acct.balance} here`);
    if (acct.daysAhead < 0 || acct.daysAhead > 30)
      throw new AppError(422, 'BUSINESS_RULE', 'Pick a date from today to 30 days ahead');
    const r = await withConn(c.get('user').fullName, (conn) =>
      execute(
        `INSERT INTO promises (shop_customer_id, promised_amount, promised_date, recorded_by)
         VALUES (?, ?, ?, ?)`,
        [shopCustomerId, promisedAmount, promisedDate, c.get('user').userId],
        conn,
      ),
    );
    return c.json({ promiseId: r.insertId }, 201);
  })

  // GET /activity?kind= - what happened on my accounts, newest first: bills, payments,
  // discounts/returns, disputes, promises and the SMS reminders the shops sent
  .get(
    '/activity',
    validate('query', z.object({ kind: z.enum(ACTIVITY_KINDS).optional(), ...pageQuery })),
    async (c) => {
      const f = c.req.valid('query');
      return c.json(await activity(myCustomerId(c), f));
    },
  )

  // GET /trust - my score, what it's made of, and the perfect payer badge
  .get('/trust', async (c) => {
    const customerId = myCustomerId(c);
    const [score, byShop, perfect] = await Promise.all([
      queryOne<{
        score: number;
        onTimePct: number | null;
        avgDaysLate: number;
        settledSales: number;
        overdueSales: number;
        brokenPromises: number;
        shopsOwed: number;
        writeOffs: number;
        totalOutstanding: number;
        calculatedAt: string;
      }>(
        `SELECT score, on_time_pct, avg_days_late, settled_sales, overdue_sales, broken_promises,
                shops_owed, write_offs, total_outstanding, calculated_at
           FROM customer_trust_scores WHERE customer_id = ?`,
        [customerId],
      ),
      // Q5: on-time ratio and average days late, per shop, last 12 months
      query<{
        shopId: number;
        shopName: string;
        settled: number;
        onTime: number;
        onTimePct: number | null;
        avgDaysLate: number | null;
      }>(
        `SELECT sb.shop_id, s.name AS shop_name,
                COUNT(*) AS settled,
                SUM(COALESCE(CAST(sb.last_paid_at AS DATE), sb.due_date) <= sb.due_date) AS on_time,
                ROUND(100 * SUM(COALESCE(CAST(sb.last_paid_at AS DATE), sb.due_date) <= sb.due_date) / COUNT(*), 1) AS on_time_pct,
                ROUND(AVG(GREATEST(DATEDIFF(sb.last_paid_at, sb.due_date), 0)), 1) AS avg_days_late
           FROM v_sale_balance sb
           JOIN shops s ON s.shop_id = sb.shop_id
          WHERE sb.customer_id = ? AND sb.status = 'paid' AND sb.sold_at >= NOW() - INTERVAL 12 MONTH
          GROUP BY sb.shop_id, s.name
          ORDER BY settled DESC`,
        [customerId],
      ),
      // Q17 for one customer: buying for 6+ months, never paid late, nothing overdue now
      queryOne<{ perfect: number; firstSale: string | null }>(
        `SELECT (MIN(sb.sold_at) <= NOW() - INTERVAL 6 MONTH
                 AND NOT EXISTS (SELECT 1 FROM v_sale_balance x
                                  WHERE x.customer_id = ?
                                    AND (x.days_overdue > 0
                                         OR (x.last_paid_at IS NOT NULL AND CAST(x.last_paid_at AS DATE) > x.due_date)))) AS perfect,
                MIN(sb.sold_at) AS first_sale
           FROM v_sale_balance sb WHERE sb.customer_id = ?`,
        [customerId, customerId],
      ),
    ]);
    return c.json({
      score,
      byShop,
      perfectPayer: perfect?.perfect === 1,
      firstSale: perfect?.firstSale ?? null,
    });
  })

  // GET /spending?months=6 - where my baki goes: per month, by category, top products, by shop
  .get(
    '/spending',
    validate('query', z.object({ months: z.coerce.number().int().min(3).max(12).default(6) })),
    async (c) => {
      const { months } = c.req.valid('query');
      const customerId = myCustomerId(c);
      const [monthly, categories, products, shops, summary] = await Promise.all([
        // every month shows up, even ones with nothing bought
        query<{ month: string; credit: number; paid: number; bills: number }>(
          `SELECT DATE_FORMAT(m.month_start, '%Y-%m-01') AS month,
                  (SELECT COALESCE(SUM(cs.total_amount), 0) FROM credit_sales cs
                     JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
                    WHERE sc.customer_id = ? AND cs.sold_at >= m.month_start
                      AND cs.sold_at < m.month_start + INTERVAL 1 MONTH) AS credit,
                  (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
                     JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
                    WHERE sc.customer_id = ? AND p.paid_at >= m.month_start
                      AND p.paid_at < m.month_start + INTERVAL 1 MONTH) AS paid,
                  (SELECT COUNT(*) FROM credit_sales cs
                     JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
                    WHERE sc.customer_id = ? AND cs.sold_at >= m.month_start
                      AND cs.sold_at < m.month_start + INTERVAL 1 MONTH) AS bills
             FROM (SELECT DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL n.k MONTH AS month_start
                     FROM (SELECT 0 AS k UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
                           UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7
                           UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11) AS n
                    WHERE n.k < ?) AS m
            ORDER BY m.month_start`,
          [customerId, customerId, customerId, months],
        ),
        query<{ category: string; banglaName: string | null; amount: number }>(
          `SELECT cat.name AS category, cat.bangla_name, SUM(i.line_total) AS amount
             FROM credit_sale_items i
             JOIN credit_sales cs ON cs.sale_id = i.sale_id
             JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
             JOIN shop_products sp ON sp.shop_product_id = i.shop_product_id
             JOIN products p ON p.product_id = sp.product_id
             JOIN categories cat ON cat.category_id = p.category_id
            WHERE sc.customer_id = ? AND cs.sold_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL ? MONTH
            GROUP BY cat.category_id, cat.name, cat.bangla_name
            ORDER BY amount DESC`,
          [customerId, months - 1],
        ),
        query<{
          name: string;
          banglaName: string | null;
          unit: string;
          qty: number;
          amount: number;
          times: number;
        }>(
          `SELECT p.name, p.bangla_name, p.unit, SUM(i.qty) AS qty, SUM(i.line_total) AS amount,
                  COUNT(DISTINCT cs.sale_id) AS times
             FROM credit_sale_items i
             JOIN credit_sales cs ON cs.sale_id = i.sale_id
             JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
             JOIN shop_products sp ON sp.shop_product_id = i.shop_product_id
             JOIN products p ON p.product_id = sp.product_id
            WHERE sc.customer_id = ? AND cs.sold_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL ? MONTH
            GROUP BY p.product_id, p.name, p.bangla_name, p.unit
            ORDER BY amount DESC
            LIMIT 8`,
          [customerId, months - 1],
        ),
        query<{ shopName: string; credit: number; bills: number }>(
          `SELECT s.name AS shop_name, SUM(cs.total_amount) AS credit, COUNT(*) AS bills
             FROM credit_sales cs
             JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
             JOIN shops s ON s.shop_id = sc.shop_id
            WHERE sc.customer_id = ? AND cs.sold_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL ? MONTH
            GROUP BY s.shop_id, s.name ORDER BY credit DESC`,
          [customerId, months - 1],
        ),
        queryOne<{
          bills: number;
          credit: number;
          avgBill: number | null;
          firstSale: string | null;
        }>(
          `SELECT COUNT(*) AS bills, COALESCE(SUM(cs.total_amount), 0) AS credit,
                  ROUND(AVG(cs.total_amount), 2) AS avg_bill,
                  (SELECT MIN(x.sold_at) FROM credit_sales x
                     JOIN shop_customers y ON y.shop_customer_id = x.shop_customer_id
                    WHERE y.customer_id = ?) AS first_sale
             FROM credit_sales cs JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
            WHERE sc.customer_id = ? AND cs.sold_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL ? MONTH`,
          [customerId, customerId, months - 1],
        ),
      ]);
      return c.json({ months, monthly, categories, products, shops, summary: summary! });
    },
  )

  // GET /guarantees - people I stand surety for (jamindar), and who stands for me
  .get('/guarantees', async (c) => {
    const customerId = myCustomerId(c);
    const [iGuarantee, guaranteedBy] = await Promise.all([
      query<{
        fullName: string;
        shopName: string;
        guaranteeLimit: number;
        balance: number;
        maxDaysOverdue: number;
        status: string;
        since: string;
      }>(
        `SELECT b.full_name, b.shop_name, g.guarantee_limit, b.balance, b.max_days_overdue, b.status,
                g.created_at AS since
           FROM customer_guarantors g
           JOIN v_customer_balance b ON b.shop_customer_id = g.shop_customer_id
          WHERE g.guarantor_customer_id = ?
          ORDER BY b.max_days_overdue DESC, b.balance DESC`,
        [customerId],
      ),
      query<{ fullName: string; shopName: string; guaranteeLimit: number; since: string }>(
        `SELECT c.full_name, s.name AS shop_name, g.guarantee_limit, g.created_at AS since
           FROM customer_guarantors g
           JOIN shop_customers sc ON sc.shop_customer_id = g.shop_customer_id
           JOIN shops s ON s.shop_id = sc.shop_id
           JOIN customers c ON c.customer_id = g.guarantor_customer_id
          WHERE sc.customer_id = ?`,
        [customerId],
      ),
    ]);
    return c.json({ iGuarantee, guaranteedBy });
  })

  // GET /profile - my customer record (the one every shop shares)
  .get('/profile', async (c) => {
    const profile = await queryOne<{
      customerId: number;
      fullName: string;
      phone: string;
      nid: string | null;
      areaId: number | null;
      areaName: string | null;
      thana: string | null;
      district: string | null;
      address: string | null;
      createdAt: string;
      shops: number;
    }>(
      `SELECT c.customer_id, c.full_name, c.phone, c.nid, c.area_id, a.name AS area_name, a.thana, a.district,
              c.address, c.created_at,
              (SELECT COUNT(*) FROM shop_customers sc WHERE sc.customer_id = c.customer_id) AS shops
         FROM customers c LEFT JOIN areas a ON a.area_id = c.area_id
        WHERE c.customer_id = ?`,
      [myCustomerId(c)],
    );
    return c.json(profile!);
  })

  // PATCH /profile - address, area, and the NID (only if I haven't given it yet: shops
  // rely on it, so changing it later goes through a shop)
  .patch('/profile', validate('json', customerProfileSchema), async (c) => {
    const b = c.req.valid('json');
    const customerId = myCustomerId(c);
    const current = await queryOne<{ nid: string | null }>(
      'SELECT nid FROM customers WHERE customer_id = ?',
      [customerId],
    );
    if (b.nid && current?.nid && b.nid !== current.nid)
      throw new AppError(
        422,
        'BUSINESS_RULE',
        'Your NID is already saved. Ask a shop to change it.',
      );
    if (b.areaId) {
      const area = await queryOne('SELECT area_id FROM areas WHERE area_id = ?', [b.areaId]);
      if (!area) throw new AppError(422, 'BAD_REFERENCE', 'Pick an area from the list');
    }
    await withConn(c.get('user').fullName, (conn) =>
      execute(
        `UPDATE customers
            SET address = ?, area_id = COALESCE(?, area_id), nid = COALESCE(nid, ?)
          WHERE customer_id = ?`,
        [b.address ?? null, b.areaId ?? null, b.nid ?? null, customerId],
        conn,
      ),
    );
    return c.json({ ok: true });
  })

  // POST /pay - bKash / Nagad / Rocket PROTOTYPE. no real money moves.
  // we pretend the wallet said yes, make up a TrxID, and record it like a normal payment
  // with the shop owner as the receiver (sp_record_payment wants someone from the shop).
  // trg_payments_bi refuses a wallet the shop doesn't take
  .post('/pay', validate('json', portalPaySchema), async (c) => {
    const { shopCustomerId, amount, method } = c.req.valid('json');
    const acct = await myAccount(shopCustomerId, myCustomerId(c));
    const shop = await queryOne<{ ownerUserId: number; status: string }>(
      'SELECT owner_user_id, status FROM shops WHERE shop_id = ?',
      [acct.shopId],
    );
    if (shop?.status !== 'active')
      throw new AppError(422, 'BUSINESS_RULE', 'This shop is not taking payments right now');

    const prefix = { bkash: 'BK', nagad: 'NG', rocket: 'RK' }[method];
    const trxRef = prefix + randomBytes(5).toString('hex').toUpperCase();
    const paymentId = await withConn(c.get('user').fullName, (conn) =>
      callProc<number>(conn, 'sp_record_payment', [
        shopCustomerId,
        amount,
        method,
        trxRef,
        shop.ownerUserId,
      ]),
    );
    return c.json(
      { paymentId, trxRef, amount, method, allocations: await paymentAllocations(paymentId) },
      201,
    );
  });

// the activity feed, one UNION over the tables that already record each event.
// reminders count from the day they were due to go out (DATE -> DATETIME so the union lines up)
async function activity(
  customerId: number,
  f: { kind?: (typeof ACTIVITY_KINDS)[number]; limit: number; offset: number },
) {
  const sqlFeed = `
    SELECT 'sale' AS kind, cs.sold_at AS happened_at, cs.shop_customer_id, cs.sale_id AS ref_id,
           cs.sale_id, cs.total_amount AS amount, NULL AS detail, cs.status
      FROM credit_sales cs JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
     WHERE sc.customer_id = ?
    UNION ALL
    SELECT 'payment', p.paid_at, p.shop_customer_id, p.payment_id, NULL, p.amount, p.method, NULL
      FROM payments p JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
     WHERE sc.customer_id = ?
    UNION ALL
    SELECT 'adjustment', a.created_at, cs.shop_customer_id, a.adjustment_id, a.sale_id, a.amount,
           CONCAT(a.adj_type, ': ', a.reason), a.adj_type
      FROM adjustments a JOIN credit_sales cs ON cs.sale_id = a.sale_id
      JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
     WHERE sc.customer_id = ?
    UNION ALL
    SELECT 'dispute_raised', d.raised_at, cs.shop_customer_id, d.dispute_id, d.sale_id, NULL, d.reason, 'open'
      FROM disputes d JOIN credit_sales cs ON cs.sale_id = d.sale_id
      JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
     WHERE sc.customer_id = ?
    UNION ALL
    SELECT 'dispute_resolved', d.resolved_at, cs.shop_customer_id, d.dispute_id, d.sale_id, NULL, d.resolution, d.status
      FROM disputes d JOIN credit_sales cs ON cs.sale_id = d.sale_id
      JOIN shop_customers sc ON sc.shop_customer_id = cs.shop_customer_id
     WHERE sc.customer_id = ? AND d.resolved_at IS NOT NULL
    UNION ALL
    SELECT 'promise_made', p.created_at, p.shop_customer_id, p.promise_id, NULL, p.promised_amount,
           DATE_FORMAT(p.promised_date, '%Y-%m-%d'), 'pending'
      FROM promises p JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
     WHERE sc.customer_id = ?
    UNION ALL
    SELECT 'promise_resolved', p.resolved_at, p.shop_customer_id, p.promise_id, NULL, p.promised_amount,
           DATE_FORMAT(p.promised_date, '%Y-%m-%d'), p.status
      FROM promises p JOIN shop_customers sc ON sc.shop_customer_id = p.shop_customer_id
     WHERE sc.customer_id = ? AND p.resolved_at IS NOT NULL
    UNION ALL
    SELECT 'reminder', COALESCE(r.sent_at, CAST(r.scheduled_for AS DATETIME)), r.shop_customer_id,
           r.reminder_id, r.sale_id, NULL, r.message, r.reminder_type
      FROM reminders r JOIN shop_customers sc ON sc.shop_customer_id = r.shop_customer_id
     WHERE sc.customer_id = ? AND r.status IN ('sent', 'queued') AND r.scheduled_for <= CURDATE()`;
  const params = Array(8).fill(customerId);
  const sqlKind = f.kind ? 'WHERE f.kind = ?' : '';
  const kindParams = f.kind ? [f.kind] : [];
  const [rows, total] = await Promise.all([
    query<{
      kind: (typeof ACTIVITY_KINDS)[number];
      happenedAt: string;
      shopCustomerId: number;
      shopName: string;
      refId: number;
      saleId: number | null;
      amount: number | null;
      detail: string | null;
      status: string | null;
    }>(
      `SELECT f.*, s.name AS shop_name
         FROM (${sqlFeed}) AS f
         JOIN shop_customers sc ON sc.shop_customer_id = f.shop_customer_id
         JOIN shops s ON s.shop_id = sc.shop_id
         ${sqlKind}
        ORDER BY f.happened_at DESC, f.ref_id DESC
        LIMIT ? OFFSET ?`,
      [...params, ...kindParams, f.limit, f.offset],
    ),
    queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM (${sqlFeed}) AS f ${sqlKind}`, [
      ...params,
      ...kindParams,
    ]),
  ]);
  return { rows, total: total?.n ?? 0 };
}
