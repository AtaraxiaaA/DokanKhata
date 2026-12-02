// npm run demo:snapshot
// saves what the API answers for every GET endpoint, as each demo login, into
// apps/web/public/demo/<role>.json. the github pages build reads these instead of a server.
//
// the endpoint list comes from the API itself (app.routes), so when someone adds a GET
// endpoint it gets picked up here automatically. if it has a new :param, add how to fill
// it in RESOLVE below; if a page calls it with a filter, you can add that in VARIANTS.
//
// needs the API running against the sample data (npm run db:reset, then npm run dev:api).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from '../apps/api/src/app';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'apps', 'web', 'public', 'demo');
const BASE = process.env.API_URL ?? 'http://localhost:3001';
const PASSWORD = 'dokan123';

// the same demo logins as the login page
const ROLES = {
  owner: '01534490777',
  manager: '01568634607',
  customer: '01394132777',
  admin: '01927948204',
} as const;
type Role = keyof typeof ROLES;

type Query = Record<string, string>;
type Entry = { status: number; body: unknown };

// has to match demoKey() in apps/web/src/api/demo.ts
export function demoKey(path: string, query: Query = {}) {
  const q = new URLSearchParams(
    Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  ).toString();
  return q ? `${path}?${q}` : path;
}

async function login(phone: string) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: phone, password: PASSWORD }),
  });
  if (!res.ok)
    throw new Error(
      `login ${phone} failed (${res.status}). Is the API running on the sample data?`,
    );
  return res.headers.get('set-cookie')!.split(';')[0]!;
}

async function get(cookie: string, path: string, query: Query = {}): Promise<Entry> {
  const res = await fetch(`${BASE}${demoKey(path, query)}`, { headers: { cookie } });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* empty */
  }
  return { status: res.status, body };
}

// which part of the API each role can see
const ROLE_PREFIX: Record<Role, string[]> = {
  owner: ['/api/auth/', '/api/meta/', '/api/account', '/api/shops/'],
  manager: ['/api/auth/', '/api/meta/', '/api/account', '/api/shops/'],
  customer: ['/api/auth/', '/api/meta/', '/api/account', '/api/portal/'],
  admin: ['/api/auth/', '/api/meta/', '/api/account', '/api/admin/'],
};

// filters the pages commonly use, so they work in the demo too.
// anything not saved here falls back to the same path without the filter
const VARIANTS: Record<string, Query[]> = {
  '/api/shops/:shopId/customers': [{}, { owing: '1' }, { status: 'active' }, { status: 'blocked' }],
  '/api/shops/:shopId/sales': [{}, { unpaid: '1' }, { status: 'overdue' }],
  '/api/shops/:shopId/promises': [
    {},
    { status: 'pending' },
    { status: 'kept' },
    { status: 'broken' },
  ],
  '/api/shops/:shopId/disputes': [{}, { status: 'open' }],
  '/api/shops/:shopId/reminders': [{}, { status: 'queued' }, { status: 'sent' }],
  '/api/shops/:shopId/reports/trend': [{}, { months: '6' }, { months: '9' }, { months: '12' }],
  '/api/admin/shops': [{}, { status: 'pending' }, { status: 'active' }, { status: 'suspended' }],
  '/api/admin/users': [
    { limit: '50', offset: '0' },
    ...['owner', 'staff', 'customer', 'admin'].map((role) => ({ role, limit: '50', offset: '0' })),
  ],
  '/api/admin/audit-log': [
    { limit: '50', offset: '0' },
    ...[
      'shop_customers',
      'shops',
      'shop_verifications',
      'users',
      'admin_profiles',
      'platform_settings',
    ].map((table) => ({ table, limit: '50', offset: '0' })),
  ],
  '/api/admin/verifications': [
    {},
    ...['submitted', 'approved', 'rejected', 'withdrawn'].map((status) => ({ status })),
  ],
  '/api/portal/activity': [
    {},
    ...['sale', 'payment', 'reminder', 'adjustment', 'dispute_resolved', 'promise_resolved'].map(
      (kind) => ({ kind }),
    ),
  ],
  '/api/portal/spending': [{ months: '3' }, { months: '6' }, { months: '12' }],
  '/api/portal/payments': [{ limit: '30', offset: '0' }],
  '/api/admin/logins': [
    { limit: '50', offset: '0' },
    { success: '0', limit: '50', offset: '0' },
    { success: '1', limit: '50', offset: '0' },
  ],
  '/api/admin/reports/area-risk': [{ level: 'area' }, { level: 'thana' }, { level: 'district' }],
  '/api/admin/reports/exposure': [{ minShops: '2' }, { minShops: '3' }],
};

// endpoints that make no sense without user input
// (the CSV export isn't JSON, the demo shows its button switched off)
const SKIP = new Set(['/api/shops/:shopId/payments/preview', '/api/shops/:shopId/settings/export']);

async function snapshot(role: Role) {
  const cookie = await login(ROLES[role]);
  const me = (await get(cookie, '/api/auth/me')).body as { shops: { shopId: number }[] };
  const out: Record<string, Entry> = {};
  const save = async (path: string, query: Query = {}) => {
    out[demoKey(path, query)] = await get(cookie, path, query);
  };

  // real ids to fill the :params with
  const shopIds = me.shops.map((s) => s.shopId);
  const perShop = new Map<
    number,
    { accounts: { id: number; phone: string }[]; sales: number[]; payments: number[] }
  >();
  for (const shopId of role === 'owner' || role === 'manager' ? shopIds : []) {
    const custs = (await get(cookie, `/api/shops/${shopId}/customers`, { limit: '200' })).body as {
      rows: { shopCustomerId: number; phone: string }[];
    };
    const sales = (await get(cookie, `/api/shops/${shopId}/sales`)).body as {
      rows: { saleId: number }[];
    };
    const pays = (await get(cookie, `/api/shops/${shopId}/payments`)).body as {
      rows: { paymentId: number }[];
    };
    perShop.set(shopId, {
      accounts: custs.rows.map((r) => ({ id: r.shopCustomerId, phone: r.phone })),
      sales: sales.rows.map((r) => r.saleId),
      payments: pays.rows.map((r) => r.paymentId),
    });
  }
  const myAccounts =
    role === 'customer'
      ? (
          (await get(cookie, '/api/portal/balances')).body as {
            accounts: { shopCustomerId: number }[];
          }
        ).accounts.map((a) => a.shopCustomerId)
      : [];

  // ids for the customer portal: my bills and my payments
  const portalIds = { saleId: [] as number[], paymentId: [] as number[] };
  if (role === 'customer') {
    for (const id of myAccounts) {
      const a = (await get(cookie, `/api/portal/accounts/${id}`)).body as {
        bills: { saleId: number }[];
        payments: { paymentId: number }[];
      };
      // the latest few are enough for the demo
      portalIds.saleId.push(...a.bills.slice(0, 15).map((b) => b.saleId));
      portalIds.paymentId.push(...a.payments.slice(0, 15).map((p) => p.paymentId));
    }
  }

  // ids for the admin pages: every shop, every verification request, the people in the lists
  const adminIds = {
    shopId: [] as number[],
    verificationId: [] as number[],
    userId: [] as number[],
  };
  if (role === 'admin') {
    const shops = (await get(cookie, '/api/admin/shops')).body as { shopId: number }[];
    const reqs = (await get(cookie, '/api/admin/verifications')).body as {
      rows: { verificationId: number }[];
    };
    const users = (await get(cookie, '/api/admin/users', { limit: '200', offset: '0' })).body as {
      rows: { userId: number; role: string }[];
    };
    adminIds.shopId = shops.map((s) => s.shopId);
    adminIds.verificationId = reqs.rows.map((r) => r.verificationId);
    // everyone but customers (the portal users page only lists a few of them)
    adminIds.userId = users.rows.filter((u) => u.role !== 'customer').map((u) => u.userId);
  }

  // how to fill in each :param (shop routes run once per shop)
  const RESOLVE: Record<string, (shopId: number) => (number | string)[]> = {
    shopCustomerId: (shopId) =>
      role === 'customer' ? myAccounts : perShop.get(shopId)!.accounts.map((a) => a.id),
    saleId: (shopId) => (role === 'customer' ? portalIds.saleId : perShop.get(shopId)!.sales),
    paymentId: (shopId) =>
      role === 'customer' ? portalIds.paymentId : perShop.get(shopId)!.payments,
    // admin routes only (/api/shops/:shopId is filled from the user's own shops below)
    shopId: () => adminIds.shopId,
    verificationId: () => adminIds.verificationId,
    userId: () => adminIds.userId,
  };

  const routes = [
    ...new Set(app.routes.filter((r) => r.method === 'GET').map((r) => r.path)),
  ].filter((p) => ROLE_PREFIX[role].some((pre) => p.startsWith(pre)) && !SKIP.has(p));

  for (const route of routes) {
    const shopRoute = route.startsWith('/api/shops/:shopId');
    for (const shopId of shopRoute ? shopIds : [0]) {
      const withShop = shopRoute ? route.replace(':shopId', String(shopId)) : route;
      const params = [...withShop.matchAll(/:(\w+)/g)].map((m) => m[1]!);
      if (params.some((p) => !RESOLVE[p])) {
        console.warn(
          `  ! ${route}: don't know how to fill ${params.join(', ')}, add it to RESOLVE`,
        );
        continue;
      }
      // one param at most in our routes; expand it into every real id
      const paths = params.length
        ? RESOLVE[params[0]!]!(shopId).map((id) => withShop.replace(`:${params[0]}`, String(id)))
        : [withShop];
      for (const path of paths) {
        if (route === '/api/shops/:shopId/customers/lookup') {
          for (const a of perShop.get(shopId)!.accounts) await save(path, { phone: a.phone });
          continue;
        }
        for (const q of VARIANTS[route] ?? [{}]) await save(path, q);
      }
    }
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
for (const role of Object.keys(ROLES) as Role[]) {
  const data = await snapshot(role);
  const file = join(OUT, `${role}.json`);
  writeFileSync(file, JSON.stringify(data));
  const failed = Object.entries(data).filter(([, e]) => e.status >= 500);
  console.log(
    `${role}: ${Object.keys(data).length} responses saved${failed.length ? `, ${failed.length} server errors!` : ''}`,
  );
  if (failed.length) process.exitCode = 1;
}
process.exit(process.exitCode ?? 0);
