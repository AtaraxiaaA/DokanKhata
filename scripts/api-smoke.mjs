// npm run test:api
// hits every endpoint as each role and checks the status codes (and a few rules).
// needs the API running (npm run dev). it WRITES test data, so run npm run db:reset after.
const BASE = process.env.API_URL ?? 'http://localhost:3001/api';
const PW = 'dokan123';
const results = [];

function session() {
  let cookie = '';
  async function req(method, path, body) {
    const res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* empty body */
    }
    return { status: res.status, data };
  }
  return {
    cookie: () => cookie,
    get: (p) => req('GET', p),
    post: (p, b = {}) => req('POST', p, b),
    patch: (p, b = {}) => req('PATCH', p, b),
    del: (p) => req('DELETE', p),
  };
}

async function check(name, promise, expect, extra) {
  const r = await promise;
  const want = Array.isArray(expect) ? expect : [expect];
  let ok = want.includes(r.status);
  let why = ok ? '' : `got ${r.status} ${r.data?.error?.message ?? ''}`;
  if (ok && extra) {
    const msg = extra(r.data);
    if (msg) {
      ok = false;
      why = msg;
    }
  }
  results.push({ name, ok, why });
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `  <- ${why}`}`);
  return r.data;
}

async function login(phone) {
  const s = session();
  const r = await s.post('/auth/login', { identifier: phone, password: PW });
  if (r.status !== 200) throw new Error(`login ${phone} failed: ${r.status}`);
  return s;
}

const rand = (n) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0');
const newPhone = () => '017' + rand(8);

// ---------------------------------------------------------------- public
const pub = session();
await check('meta/health', pub.get('/meta/health'), 200);
const areas = await check('meta/areas', pub.get('/meta/areas'), 200, (d) =>
  d.length ? '' : 'no areas',
);
await check('meta/categories', pub.get('/meta/categories'), 200);
await check(
  'login wrong password',
  pub.post('/auth/login', { identifier: '01534490777', password: 'nope' }),
  401,
);
await check('shop route without login', pub.get('/shops/1/customers'), 401);

// ---------------------------------------------------------------- owner reads
const owner = await login('01534490777');
const S = '/shops/1';
await check('dashboard', owner.get(`${S}/settings/dashboard`), 200, (d) =>
  d.kpis && d.aging ? '' : 'missing kpis',
);
await check('settings', owner.get(`${S}/settings`), 200);
const custs = await check(
  'customers list',
  owner.get(`${S}/customers?owing=1&limit=5`),
  200,
  (d) => (d.rows.length ? '' : 'empty'),
);
const someone = custs.rows[0];
await check('customer lookup', owner.get(`${S}/customers/lookup?phone=${someone.phone}`), 200);
await check('customer lookup unknown', owner.get(`${S}/customers/lookup?phone=01799999999`), 404);
await check('guarantor risk (Q12)', owner.get(`${S}/customers/guarantor-risk`), 200);
await check('customer detail', owner.get(`${S}/customers/${someone.shopCustomerId}`), 200);
await check('other shop customer detail', owner.get(`${S}/customers/999999`), 404);
const prods = await check('products', owner.get(`${S}/products`), 200);
await check('products/all', owner.get(`${S}/products/all`), 200);
const catalog = await check('catalog', owner.get(`${S}/products/catalog`), 200);
const sales = await check('sales list', owner.get(`${S}/sales?limit=5`), 200, (d) =>
  d.rows.length ? '' : 'empty',
);
await check('sale detail', owner.get(`${S}/sales/${sales.rows[0].saleId}`), 200, (d) =>
  d.items.length ? '' : 'no items',
);
const pays = await check('payments list', owner.get(`${S}/payments?limit=5`), 200);
await check('payment detail (Q6)', owner.get(`${S}/payments/${pays.rows[0].paymentId}`), 200);
await check('ledger (Q7)', owner.get(`${S}/ledger/${someone.shopCustomerId}`), 200, (d) => {
  const last = d.lines.at(-1);
  return Math.abs(last.runningBalance - d.account.balance) < 0.01
    ? ''
    : `running ${last.runningBalance} != balance ${d.account.balance}`;
});
await check('adjustments list', owner.get(`${S}/adjustments`), 200);
await check('disputes list', owner.get(`${S}/disputes`), 200);
await check('promises list', owner.get(`${S}/promises`), 200);
await check('repeat breakers (Q11)', owner.get(`${S}/promises/repeat-breakers`), 200);
await check('reminders', owner.get(`${S}/reminders?status=queued`), 200);
await check('staff list', owner.get(`${S}/staff`), 200);
await check('statement months', owner.get(`${S}/statements/months`), 200);
await check('statements', owner.get(`${S}/statements`), 200);
await check('report aging (Q1)', owner.get(`${S}/reports/aging`), 200);
await check('report trend (Q8)', owner.get(`${S}/reports/trend?months=6`), 200, (d) =>
  d.length === 6 ? '' : `got ${d.length} months`,
);
await check('report festival (Q9)', owner.get(`${S}/reports/festival`), 200);
await check('report top debtors (Q10)', owner.get(`${S}/reports/top-debtors`), 200);
await check('report staff (Q13)', owner.get(`${S}/reports/staff`), 200);
await check('report products (Q15)', owner.get(`${S}/reports/products`), 200);

// ---------------------------------------------------------------- owner writes
const phone = newPhone();
const created = await check(
  'add customer',
  owner.post(`${S}/customers`, { phone, fullName: 'Smoke Test Customer', creditLimit: 3000 }),
  201,
);
const acct = created.shopCustomerId;
await check(
  'add same customer again',
  owner.post(`${S}/customers`, { phone, fullName: 'Smoke Test Customer' }),
  409,
);
const item = prods.find((p) => !p.trackStock || p.stockQty >= 5);
const sale = await check(
  'credit sale',
  owner.post(`${S}/sales`, {
    shopCustomerId: acct,
    items: [{ shopProductId: item.shopProductId, qty: 2 }],
  }),
  201,
);
await check(
  'credit sale over limit',
  owner.post(`${S}/sales`, {
    shopCustomerId: acct,
    items: [{ shopProductId: item.shopProductId, qty: 9999 }],
  }),
  422,
);
await check(
  'payment preview',
  owner.get(`${S}/payments/preview?shopCustomerId=${acct}&amount=10`),
  200,
  (d) => (d.allocations.length === 1 ? '' : 'expected 1 allocation'),
);
await check(
  'cash payment',
  owner.post(`${S}/payments`, { shopCustomerId: acct, amount: 10, method: 'cash' }),
  201,
  (d) => (d.allocations.length ? '' : 'no allocations'),
);
const trx = 'SMK' + rand(7);
await check(
  'bkash payment',
  owner.post(`${S}/payments`, { shopCustomerId: acct, amount: 5, method: 'bkash', trxRef: trx }),
  201,
);
await check(
  'same TrxID twice',
  owner.post(`${S}/payments`, { shopCustomerId: acct, amount: 5, method: 'bkash', trxRef: trx }),
  [409, 422],
);
await check(
  'bkash without TrxID',
  owner.post(`${S}/payments`, { shopCustomerId: acct, amount: 5, method: 'bkash' }),
  400,
);
await check(
  'overpay',
  owner.post(`${S}/payments`, { shopCustomerId: acct, amount: 999999, method: 'cash' }),
  422,
);
const tomorrow = new Date(Date.now() + 86400e3 * 3).toISOString().slice(0, 10);
await check(
  'promise',
  owner.post(`${S}/promises`, { shopCustomerId: acct, promisedAmount: 50, promisedDate: tomorrow }),
  201,
);
const dispute = await check(
  'dispute at counter',
  owner.post(`${S}/disputes`, {
    saleId: sale.saleId,
    reason: 'Customer says one item was not taken',
  }),
  201,
);
await check(
  'second open dispute',
  owner.post(`${S}/disputes`, { saleId: sale.saleId, reason: 'again again' }),
  409,
);
await check('sale is disputed', owner.get(`${S}/sales/${sale.saleId}`), 200, (d) =>
  d.sale.status === 'disputed' ? '' : d.sale.status,
);
await check(
  'resolve dispute',
  owner.patch(`${S}/disputes/${dispute.disputeId}`, {
    status: 'rejected',
    resolution: 'Checked the bill, it is right',
  }),
  200,
);
await check(
  'adjustment',
  owner.post(`${S}/adjustments`, {
    saleId: sale.saleId,
    type: 'discount',
    amount: 1,
    reason: 'smoke test',
  }),
  201,
);
await check(
  'adjustment too big',
  owner.post(`${S}/adjustments`, {
    saleId: sale.saleId,
    type: 'discount',
    amount: 99999,
    reason: 'too much',
  }),
  422,
);
const later = new Date(Date.now() + 86400e3 * 40).toISOString().slice(0, 10);
await check(
  'extend due date',
  owner.patch(`${S}/sales/${sale.saleId}/due-date`, { dueDate: later }),
  200,
);
await check(
  'due date earlier',
  owner.patch(`${S}/sales/${sale.saleId}/due-date`, { dueDate: '2020-01-01' }),
  422,
);
await check(
  'change credit limit',
  owner.patch(`${S}/customers/${acct}`, { creditLimit: 3500 }),
  200,
);
await check(
  'block without reason',
  owner.patch(`${S}/customers/${acct}`, { status: 'blocked' }),
  400,
);
await check(
  'block account',
  owner.patch(`${S}/customers/${acct}`, { status: 'blocked', blockedReason: 'smoke test' }),
  200,
);
await check(
  'sale on blocked account',
  owner.post(`${S}/sales`, {
    shopCustomerId: acct,
    items: [{ shopProductId: item.shopProductId, qty: 1 }],
  }),
  422,
);
await check('unblock account', owner.patch(`${S}/customers/${acct}`, { status: 'active' }), 200);
await check(
  'guarantor',
  owner.post(`${S}/customers/${acct}/guarantors`, {
    guarantorCustomerId: someone.customerId,
    guaranteeLimit: 1000,
  }),
  201,
);
await check(
  'self guarantor',
  owner.post(`${S}/customers/${someone.shopCustomerId}/guarantors`, {
    guarantorCustomerId: someone.customerId,
    guaranteeLimit: 10,
  }),
  422,
);
const staffPhone = newPhone();
const staff = await check(
  'add staff',
  owner.post(`${S}/staff`, { phone: staffPhone, fullName: 'Smoke Cashier', password: 'password1' }),
  201,
);
await check(
  'staff can give credit',
  owner.patch(`${S}/staff/${staff.userId}`, { canGiveCredit: true }),
  200,
);
if (catalog.length) {
  const added = await check(
    'add catalog product',
    owner.post(`${S}/products`, { productId: catalog[0].productId, sellPrice: 99, stockQty: 10 }),
    201,
  );
  await check(
    'change price',
    owner.patch(`${S}/products/${added.shopProductId}`, { sellPrice: 101 }),
    200,
  );
  await check(
    'add same product again',
    owner.post(`${S}/products`, { productId: catalog[0].productId, sellPrice: 99 }),
    409,
  );
}
const rem = await owner.get(`${S}/reminders?status=queued`);
if (rem.data?.length)
  await check(
    'mark reminder sent',
    owner.patch(`${S}/reminders/${rem.data[0].reminderId}`, { status: 'sent' }),
    200,
  );
await check('generate statements', owner.post(`${S}/statements/generate`, {}), 200);
await check('update settings', owner.patch(`${S}/settings`, { defaultDueDays: 15 }), 200);

// ---------------------------------------------------------------- staff permissions
const cashier = await login('01622889115'); // shop 2, can't give credit
await check(
  'cashier sale without permission',
  cashier.post('/shops/2/sales', { shopCustomerId: 1, items: [{ shopProductId: 1, qty: 1 }] }),
  403,
);
await check(
  'cashier changing a limit',
  cashier.patch('/shops/2/customers/1', { creditLimit: 1 }),
  403,
);
await check('cashier at another shop', cashier.get(`${S}/customers`), 403);
await check('cashier staff report', cashier.get('/shops/2/reports/staff'), 403);

// ---------------------------------------------------------------- customer portal
const cust = await login('01394132777'); // Fahim Sikder, the demo customer
const bal = await check('portal balances', cust.get('/portal/balances'), 200, (d) =>
  d.accounts.length ? '' : 'no accounts',
);
const mine = bal.accounts[0];
await check('portal statement', cust.get(`/portal/statement/${mine.shopCustomerId}`), 200);
await check('portal someone else statement', cust.get(`/portal/statement/${acct}`), 404);
await check('portal trust (Q5, Q17)', cust.get('/portal/trust'), 200);
const mySales = await check('portal sales', cust.get(`/portal/sales/${mine.shopCustomerId}`), 200);
const disputable = mySales.find((s) => !s.hasOpenDispute);
if (disputable)
  await check(
    'portal dispute',
    cust.post('/portal/disputes', { saleId: disputable.saleId, reason: 'I did not buy this one' }),
    201,
  );
await check(
  'portal dispute on other sale',
  cust.post('/portal/disputes', { saleId: sale.saleId, reason: 'not mine at all' }),
  404,
);
const owing = bal.accounts.find((a) => a.balance >= 2);
if (owing)
  await check(
    'portal pay (prototype)',
    cust.post('/portal/pay', { shopCustomerId: owing.shopCustomerId, amount: 1, method: 'bkash' }),
    [201, 422],
  );
// the rest of the portal: everything is scoped to the customer's own accounts
await check('portal home', cust.get('/portal/home'), 200, (d) =>
  d.accounts.length && Array.isArray(d.dueSoon) && d.counts ? '' : 'missing parts',
);
const myAcct = await check(
  'portal account page',
  cust.get(`/portal/accounts/${mine.shopCustomerId}`),
  200,
  (d) => (d.account && d.statement?.lines && d.bills.length ? '' : 'missing parts'),
);
await check('portal someone else account', cust.get(`/portal/accounts/${acct}`), 404);
await check('portal bill', cust.get(`/portal/bills/${myAcct.bills[0].saleId}`), 200, (d) =>
  d.items.length ? '' : 'no items',
);
await check('portal someone else bill', cust.get(`/portal/bills/${sale.saleId}`), 404);
const myPays = await check('portal payments', cust.get('/portal/payments?limit=5'), 200);
if (myPays.rows[0])
  await check(
    'portal receipt',
    cust.get(`/portal/payments/${myPays.rows[0].paymentId}`),
    200,
    (d) => (d.allocations.length ? '' : 'no allocations'),
  );
await check('portal disputes', cust.get('/portal/disputes'), 200);
await check('portal activity', cust.get('/portal/activity?limit=10'), 200, (d) =>
  d.rows.length ? '' : 'empty feed',
);
await check('portal activity filter', cust.get('/portal/activity?kind=payment'), 200, (d) =>
  d.rows.every((r) => r.kind === 'payment') ? '' : 'filter ignored',
);
await check('portal spending', cust.get('/portal/spending?months=6'), 200, (d) =>
  d.monthly.length === 6 ? '' : 'expected 6 months',
);
await check('portal guarantees', cust.get('/portal/guarantees'), 200);
await check('portal profile', cust.get('/portal/profile'), 200);
await check('portal profile bad NID', cust.patch('/portal/profile', { nid: '123' }), 400);
await check(
  'portal profile address',
  cust.patch('/portal/profile', { address: 'House 1, Road 2, Mirpur' }),
  200,
);
// promises the customer makes themselves
const promiseAcct = (await cust.get('/portal/balances')).data.accounts.find((a) => a.balance >= 2);
if (promiseAcct) {
  const inDays = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA');
  await check(
    'portal promise too far',
    cust.post('/portal/promises', {
      shopCustomerId: promiseAcct.shopCustomerId,
      promisedAmount: 1,
      promisedDate: inDays(45),
    }),
    422,
  );
  await check(
    'portal promise more than owed',
    cust.post('/portal/promises', {
      shopCustomerId: promiseAcct.shopCustomerId,
      promisedAmount: 999999,
      promisedDate: inDays(5),
    }),
    422,
  );
  await check(
    'portal promise',
    cust.post('/portal/promises', {
      shopCustomerId: promiseAcct.shopCustomerId,
      promisedAmount: 1,
      promisedDate: inDays(5),
    }),
    201,
  );
  await check(
    'portal second promise refused',
    cust.post('/portal/promises', {
      shopCustomerId: promiseAcct.shopCustomerId,
      promisedAmount: 1,
      promisedDate: inDays(6),
    }),
    422,
  );
  await check('portal promises list', cust.get('/portal/promises'), 200, (d) =>
    d.some((p) => p.byMe && p.status === 'pending') ? '' : 'my promise missing',
  );
}
await check(
  'portal promise not my account',
  cust.post('/portal/promises', {
    shopCustomerId: acct,
    promisedAmount: 1,
    promisedDate: '2030-01-01',
  }),
  404,
);
await check('portal needs customer login', owner.get('/portal/home'), 403);
await check('customer on shop route', cust.get(`${S}/customers`), 403);
await check('customer on admin route', cust.get('/admin/overview'), 403);

// ---------------------------------------------------------------- admin
const admin = await login('01927948204');
await check('admin overview', admin.get('/admin/overview'), 200);
await check('admin shops', admin.get('/admin/shops'), 200);
await check('admin users', admin.get('/admin/users?role=staff'), 200);
await check('admin audit log', admin.get('/admin/audit-log'), 200, (d) =>
  d.rows.some((r) => r.changedBy === 'Rahim Uddin')
    ? ''
    : 'credit limit change not logged with the owner name',
);
for (const level of ['area', 'thana', 'district'])
  await check(
    `admin area risk ${level} (Q14)`,
    admin.get(`/admin/reports/area-risk?level=${level}`),
    200,
  );
await check('admin exposure (Q3)', admin.get('/admin/reports/exposure?minShops=2'), 200);
await check('admin suspend self', admin.patch('/admin/users/1', { status: 'suspended' }), 422);

// ---------------------------------------------------------------- register a shop -> verify
const newOwner = session();
const ownerPhone = newPhone();
const reg = await check(
  'register shop',
  newOwner.post('/auth/register-shop', {
    owner: { fullName: 'Smoke Owner', phone: ownerPhone, password: 'password1' },
    shop: {
      name: 'Smoke Test Store',
      shopType: 'grocery',
      areaId: areas[0].areaId,
      address: 'House 1, Road 2, Mirpur',
    },
  }),
  201,
  (d) => (d.shops[0]?.shopStatus === 'pending' ? '' : 'shop not pending'),
);
const newShop = reg.shops[0].shopId;
await check(
  'register same phone',
  session().post('/auth/register-shop', {
    owner: { fullName: 'Again', phone: ownerPhone, password: 'password1' },
    shop: {
      name: 'Again Store',
      shopType: 'grocery',
      areaId: areas[0].areaId,
      address: 'Somewhere far away',
    },
  }),
  409,
);
const c2 = await check(
  'pending shop adds customer',
  newOwner.post(`/shops/${newShop}/customers`, { phone: newPhone(), fullName: 'First Customer' }),
  201,
);
await check(
  'pending shop sale refused',
  newOwner.post(`/shops/${newShop}/sales`, {
    shopCustomerId: c2.shopCustomerId,
    items: [{ shopProductId: 1, qty: 1 }],
  }),
  403,
);
// verification: the owner applies, an admin declines with a comment, owner fixes it, admin approves
const application = {
  legalName: 'Smoke Test Store',
  businessType: 'sole_proprietorship',
  tradeLicenceNo: `DNCC/TL/2026/${rand(6)}`,
  licenceAuthority: 'Dhaka North City Corporation',
  licenceExpiry: '2030-01-31',
  ownerNameOnNid: 'Smoke Owner',
  ownerNid: '1' + rand(9),
  ownerDob: '1990-05-05',
  ownerAddress: 'House 1, Road 2, Mirpur',
  shopAddress: 'House 1, Road 2, Mirpur',
  areaId: areas[0].areaId,
  declaration: true,
};
await check('verification status', newOwner.get(`/shops/${newShop}/verification`), 200, (d) =>
  d.shop.status === 'pending' && d.latest === null ? '' : 'expected pending, no request',
);
await check(
  'verification without declaration',
  newOwner.post(`/shops/${newShop}/verification`, { ...application, declaration: false }),
  400,
);
await check(
  'verification bad NID',
  newOwner.post(`/shops/${newShop}/verification`, { ...application, ownerNid: '123' }),
  400,
);
await check(
  'verification without licence (required)',
  newOwner.post(`/shops/${newShop}/verification`, {
    ...application,
    tradeLicenceNo: '',
    licenceAuthority: '',
    licenceExpiry: '',
  }),
  422,
);
const v1 = await check(
  'owner applies for verification',
  newOwner.post(`/shops/${newShop}/verification`, application),
  201,
);
await check(
  'second open request refused',
  newOwner.post(`/shops/${newShop}/verification`, application),
  409,
);
await check('live shop cannot apply', owner.post(`/shops/1/verification`, application), 422);
await check(
  'admin sees it in the queue',
  admin.get('/admin/verifications?status=submitted'),
  200,
  (d) => (d.rows.some((r) => r.verificationId === v1.verificationId) ? '' : 'not in queue'),
);
await check('admin notifications', admin.get('/admin/notifications'), 200, (d) =>
  d.pendingVerifications >= 1 ? '' : 'no pending count',
);
await check(
  'admin review page',
  admin.get(`/admin/verifications/${v1.verificationId}`),
  200,
  (d) => (d.checks?.length ? '' : 'no checks'),
);
const support = await login('01912345603');
await check(
  'support admin cannot review',
  support.post(`/admin/verifications/${v1.verificationId}/review`, { decision: 'approve' }),
  403,
);
await check(
  'decline needs a comment',
  admin.post(`/admin/verifications/${v1.verificationId}/review`, {
    decision: 'reject',
    note: 'no',
  }),
  400,
);
await check(
  'admin declines with comment',
  admin.post(`/admin/verifications/${v1.verificationId}/review`, {
    decision: 'reject',
    note: 'The NID name does not match the licence holder.',
    flaggedSections: ['owner'],
  }),
  200,
  (d) => (d.shopStatus === 'pending' ? '' : 'shop should stay pending'),
);
await check('owner sees the decline', newOwner.get(`/shops/${newShop}/verification`), 200, (d) =>
  d.latest?.status === 'rejected' && d.latest.flaggedSections === 'owner' ? '' : 'no decline',
);
const v2 = await check(
  'owner sends it again',
  newOwner.post(`/shops/${newShop}/verification`, application),
  201,
);
await check('owner withdraws', newOwner.post(`/shops/${newShop}/verification/withdraw`), 200);
await check('withdraw twice', newOwner.post(`/shops/${newShop}/verification/withdraw`), 422);
const v3 = await check(
  'owner sends it a third time',
  newOwner.post(`/shops/${newShop}/verification`, application),
  201,
);
await check(
  'review a withdrawn request',
  admin.post(`/admin/verifications/${v2.verificationId}/review`, { decision: 'approve' }),
  422,
);
await check(
  'admin approves',
  admin.post(`/admin/verifications/${v3.verificationId}/review`, { decision: 'approve' }),
  200,
  (d) => (d.shopStatus === 'active' ? '' : 'shop not active'),
);
await check(
  'approve twice',
  admin.post(`/admin/verifications/${v3.verificationId}/review`, { decision: 'approve' }),
  422,
);
await check('admin shop page', admin.get(`/admin/shops/${newShop}`), 200, (d) =>
  d.verifications.length === 3 ? '' : 'expected 3 requests',
);
await check(
  'suspend needs a reason',
  admin.patch(`/admin/shops/${newShop}/status`, { action: 'suspend' }),
  400,
);
await check(
  'support admin cannot suspend shops',
  support.patch(`/admin/shops/${newShop}/status`, { action: 'suspend', note: 'testing it' }),
  403,
);
await check(
  'admin suspends shop',
  admin.patch(`/admin/shops/${newShop}/status`, {
    action: 'suspend',
    note: 'Smoke test suspension',
  }),
  200,
);
await check(
  'admin reactivates shop',
  admin.patch(`/admin/shops/${newShop}/status`, { action: 'reactivate' }),
  200,
  (d) => (d.status === 'active' ? '' : 'not active again'),
);
await check(
  'close shop owing money refused',
  admin.patch('/admin/shops/1/status', { action: 'close', note: 'Smoke test close' }),
  422,
);

// shop settings: payment methods are enforced by the DB
await check(
  'owner turns off Rocket',
  newOwner.patch(`/shops/${newShop}/settings`, { acceptRocket: false, reminderDaysBefore: 5 }),
  200,
);
await check('settings show it', newOwner.get(`/shops/${newShop}/settings`), 200, (d) =>
  d.acceptRocket === false && d.reminderDaysBefore === 5 ? '' : 'not saved',
);
await check(
  'bad wallet number',
  newOwner.patch(`/shops/${newShop}/settings`, { bkashNumber: '123' }),
  400,
);
await check(
  'Rocket payment refused',
  newOwner.post(`/shops/${newShop}/payments`, {
    shopCustomerId: c2.shopCustomerId,
    amount: 10,
    method: 'rocket',
    trxRef: rand(10),
  }),
  422,
);
const csv = await fetch(`${BASE}/shops/1/settings/export?type=customers`, {
  headers: { cookie: owner.cookie() },
});
results.push({
  name: 'export CSV',
  ok: csv.status === 200 && (await csv.text()).includes('customer,phone'),
  why: `got ${csv.status}`,
});
console.log(`${results.at(-1).ok ? '✓' : '✗'} export CSV`);
await check(
  'close with wrong name',
  newOwner.post(`/shops/${newShop}/settings/close`, { confirmName: 'nope', reason: 'moving away' }),
  422,
);
await check(
  'owner closes empty shop',
  newOwner.post(`/shops/${newShop}/settings/close`, {
    confirmName: 'Smoke Test Store',
    reason: 'moving away',
  }),
  200,
);
await check(
  'closed shop cannot reopen',
  admin.patch(`/admin/shops/${newShop}/status`, { action: 'reactivate' }),
  422,
);

// my account (any role)
await check('account', newOwner.get('/account'), 200, (d) =>
  d.sessions.some((x) => x.current) ? '' : 'no current session',
);
await check('account announcements', newOwner.get('/account/announcements'), 200);
await check(
  'change password wrong current',
  newOwner.post('/account/password', {
    currentPassword: 'nope',
    newPassword: 'password2',
    confirmPassword: 'password2',
  }),
  422,
);
await check(
  'change password mismatch',
  newOwner.post('/account/password', {
    currentPassword: 'password1',
    newPassword: 'password2',
    confirmPassword: 'x',
  }),
  400,
);
await check(
  'change password',
  newOwner.post('/account/password', {
    currentPassword: 'password1',
    newPassword: 'password2',
    confirmPassword: 'password2',
  }),
  200,
);
await check(
  'profile update',
  newOwner.patch('/account', { fullName: 'Smoke Owner Two', email: '' }),
  200,
);
await check('account needs login', session().get('/account'), 401);

// admin team, security, settings, announcements
await check('admin team', admin.get('/admin/admins'), 200, (d) =>
  d.length >= 3 ? '' : 'expected 3 admins',
);
const newAdmin = await check(
  'add admin',
  admin.post('/admin/admins', {
    fullName: 'Smoke Admin',
    phone: newPhone(),
    email: `smoke${rand(5)}@example.com`,
    adminRole: 'support',
  }),
  201,
  (d) => (d.tempPassword?.length === 8 ? '' : 'no temp password'),
);
await check(
  'reviewer cannot add admins',
  support.post('/admin/admins', {
    fullName: 'X Y Z',
    phone: newPhone(),
    email: 'x@example.com',
    adminRole: 'support',
  }),
  403,
);
await check(
  'change admin role',
  admin.patch(`/admin/admins/${newAdmin.userId}`, { adminRole: 'reviewer' }),
  200,
);
await check(
  'cannot change own role',
  admin.patch('/admin/admins/1', { adminRole: 'support' }),
  422,
);
await check(
  'support cannot reset an admin password',
  support.post(`/admin/users/${newAdmin.userId}/reset-password`),
  403,
);
await check('reset password', admin.post(`/admin/users/${reg.userId}/reset-password`), 200, (d) =>
  d.tempPassword ? '' : 'no temp password',
);
await check('admin user detail', admin.get(`/admin/users/${reg.userId}`), 200);
await check('login history', admin.get('/admin/logins?success=0'), 200);
await check('active sessions', admin.get('/admin/sessions'), 200);
await check('platform settings', admin.get('/admin/settings'), 200, (d) =>
  d.length === 10 ? '' : `expected 10 settings, got ${d.length}`,
);
await check('setting out of range', admin.patch('/admin/settings', { session_days: '999' }), 400);
await check(
  'support cannot change settings',
  support.patch('/admin/settings', { session_days: '20' }),
  403,
);
await check('turn off sign-ups', admin.patch('/admin/settings', { registrations_open: '0' }), 200);
await check(
  'register while closed',
  session().post('/auth/register-shop', {
    owner: { fullName: 'Late Owner', phone: newPhone(), password: 'password1' },
    shop: {
      name: 'Late Store',
      shopType: 'grocery',
      areaId: areas[0].areaId,
      address: 'Somewhere in Dhaka',
    },
  }),
  403,
);
await check(
  'turn sign-ups back on',
  admin.patch('/admin/settings', { registrations_open: '1' }),
  200,
);
const ann = await check(
  'post announcement',
  support.post('/admin/announcements', {
    title: 'Smoke notice',
    body: 'Testing the banner',
    audience: 'shops',
  }),
  201,
);
await check('owner sees announcement', owner.get('/account/announcements'), 200, (d) =>
  d.some((a) => a.announcementId === ann.announcementId) ? '' : 'not shown',
);
await check('customer does not see it', cust.get('/account/announcements'), 200, (d) =>
  d.some((a) => a.announcementId === ann.announcementId) ? 'shown to customers' : '',
);
await check(
  'turn announcement off',
  support.patch(`/admin/announcements/${ann.announcementId}/active`, { isActive: false }),
  200,
);

// lockout: too many wrong passwords in a row locks the number for a while
const lockPhone = ownerPhone; // a real account. unknown numbers are logged but not locked
for (let i = 0; i < 5; i++)
  await pub.post('/auth/login', { identifier: lockPhone, password: 'wrong' });
await check(
  'locked after 5 wrong tries',
  pub.post('/auth/login', { identifier: lockPhone, password: 'wrong' }),
  429,
);

// suspend a user -> their session dies
await check(
  'admin suspends owner',
  admin.patch(`/admin/users/${reg.userId}`, { status: 'suspended' }),
  200,
);
await check('suspended owner session gone', newOwner.get('/auth/me'), 401);
await check(
  'admin reactivates owner',
  admin.patch(`/admin/users/${reg.userId}`, { status: 'active' }),
  200,
);

// ---------------------------------------------------------------- claim a customer login
const claimer = session();
await check('claim start', claimer.post('/auth/claim/start', { phone }), 200, (d) =>
  d.demoCode ? '' : 'no demo code in dev',
);
await check(
  'claim wrong code',
  claimer.post('/auth/claim', { phone, otp: '000000', password: 'password1' }),
  422,
);
await check(
  'claim',
  claimer.post('/auth/claim', { phone, otp: '123456', password: 'password1' }),
  201,
);
await check('claimed customer sees balance', claimer.get('/portal/balances'), 200, (d) =>
  d.accounts.length === 1 ? '' : 'expected 1 account',
);
await check('claim again', session().post('/auth/claim/start', { phone }), 409);
// someone no shop has added yet can sign up too, and a shop that adds them later gets the same person
const fresh = session();
const freshPhone = newPhone();
await check(
  'sign up new person start',
  fresh.post('/auth/claim/start', { phone: freshPhone }),
  200,
  (d) => (d.isNew === true ? '' : 'expected isNew'),
);
await check(
  'sign up new person without a name',
  fresh.post('/auth/claim', { phone: freshPhone, otp: '123456', password: 'password1' }),
  400,
);
await check(
  'sign up new person',
  fresh.post('/auth/claim', {
    phone: freshPhone,
    otp: '123456',
    password: 'password1',
    fullName: 'Fresh Customer',
  }),
  201,
  (d) => (d.role === 'customer' && d.customerId ? '' : 'not a linked customer'),
);
await check('new person has no shops yet', fresh.get('/portal/home'), 200, (d) =>
  d.accounts.length === 0 ? '' : 'expected no accounts',
);
await check(
  'shop adds the signed-up person',
  owner.post(`${S}/customers`, { phone: freshPhone, fullName: 'Fresh Customer' }),
  201,
  (d) => (d.existingPerson ? '' : 'should reuse the person'),
);
await check('their khata shows up', fresh.get('/portal/home'), 200, (d) =>
  d.accounts.length === 1 ? '' : 'expected 1 account',
);
// forgot password (customers only)
await check('reset start', session().post('/auth/reset/start', { phone: freshPhone }), 200);
await check(
  'reset for a shop owner refused',
  session().post('/auth/reset/start', { phone: '01534490777' }),
  422,
);
await check(
  'reset unknown number',
  session().post('/auth/reset/start', { phone: '01799999998' }),
  404,
);
await check(
  'reset wrong code',
  session().post('/auth/reset', { phone: freshPhone, otp: '000000', password: 'password2' }),
  422,
);
const resetter = session();
await check(
  'reset password',
  resetter.post('/auth/reset', { phone: freshPhone, otp: '123456', password: 'password2' }),
  200,
);
await check('old session logged out by reset', fresh.get('/auth/me'), 401);
await check('reset session works', resetter.get('/portal/home'), 200);

// ---------------------------------------------------------------- summary
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  console.log('failed:\n' + failed.map((f) => `  - ${f.name}: ${f.why}`).join('\n'));
  process.exit(1);
}
console.log('remember to run npm run db:reset to clear the test data');
