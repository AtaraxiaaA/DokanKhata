# API reference

Every endpoint is built and tested (`npm run test:api` checks all of them as every role).
Base URL is `/api`. Request and response bodies are JSON. Errors always look like this:

```json
{ "error": { "code": "BUSINESS_RULE", "message": "Credit limit exceeded: owes Tk 1973.00, ..." } }
```

| Status | When |
|---|---|
| 400 `VALIDATION` | bad input (`details` says which field) |
| 401 | not logged in |
| 403 | wrong role, not your shop, no credit permission, the shop isn't verified yet, or your admin role can't do that |
| 404 | not found, or it belongs to another shop/customer |
| 409 `DUPLICATE` | same phone, same TrxID, product already listed, second open dispute… |
| 422 `BUSINESS_RULE` | the database said no (limit, stock, blocked, overpaying…). Show the message as it is. |
| 429 `LOCKED` | too many wrong passwords in a row, try again later (login only) |

## How to call it from a page

Don't use `fetch`. Use the typed client, so your page stops compiling if an endpoint changes:

```ts
import { api, call } from '@/api/client';

const rows = await call(api.shops[':shopId'].customers.$get({ param: { shopId: '1' }, query: { owing: '1' } }));
await call(api.shops[':shopId'].payments.$post({ param: { shopId: '1' }, json: { shopCustomerId: 5, amount: 500, method: 'cash' } }));
```

- Query values are always strings (`limit: '20'`).
- Wrap calls in react-query hooks in `apps/web/src/api/queries/<module>.ts`. `customers.ts`, `sales.ts` and `admin.ts` are there to copy.
- Field names are camelCase versions of the SQL columns. Money is a number, dates are strings (`'2026-11-27'` / `'2026-11-27 14:05:00'`); format them with `<Money>` and `formatDate()`.
- Body shapes (zod schemas) are in `packages/shared/src/schemas/`, so you can reuse them in forms with `zodResolver`.

Who can call what: `S` = owner or any staff of that shop, `M` = owner or manager only, `O` = owner only, `C` = owner or staff with "can give credit", `A` = shop must be active (verified).

---

## Public

| Method | Path | Body / query | Returns |
|---|---|---|---|
| POST | `/auth/login` | `{ identifier, password }` (phone or email) | `SessionUser` (with `adminRole` for admins), sets the cookie. Every try goes into `login_events`; 429 when locked |
| POST | `/auth/logout` | | `{ ok }` |
| GET | `/auth/me` | | `SessionUser` or 401 |
| POST | `/auth/register-shop` | `{ owner: { fullName, phone, email?, password }, shop: { name, shopType, tradeLicenceNo?, areaId, address, phone? } }` | `SessionUser` (shop is `pending`), logged in. 403 when an admin has paused sign-ups |
| POST | `/auth/claim/start` | `{ phone }` | Customer sign-up step 1: `{ isNew, firstName, shops[], demoCode }`. `isNew` = no shop has added this number yet. 409 if the number already has a login |
| POST | `/auth/claim` | `{ phone, otp, password, fullName? }` (`fullName` needed when `isNew`) | `SessionUser` (customer), logged in. Links the shop's customer record, or makes a new one that shops reuse when they add the number. The demo OTP is `123456` |
| POST | `/auth/reset/start` | `{ phone }` | `{ ok, demoCode }`. Customer logins only (422 for owner/staff/admin), 404 if no login |
| POST | `/auth/reset` | `{ phone, otp, password }` | `SessionUser`, logged in. Logs out every other device |
| GET | `/meta/health` | | DB name, event scheduler on/off |
| GET | `/meta/areas` | | areas for dropdowns |
| GET | `/meta/categories` | | product categories |
| GET | `/meta/platform` | | `{ registrationsOpen, requireTradeLicence, verificationSlaHours, supportPhone, supportEmail }` |

## My account: `/account`, any logged-in user

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/account` | | `{ profile, sessions (this one has current: true), logins (last 10) }` |
| PATCH | `/account` | `{ fullName, email? }` | `{ ok }` |
| POST | `/account/password` | `{ currentPassword, newPassword, confirmPassword }` | `{ ok, loggedOut }`. Logs out every other device |
| DELETE | `/account/sessions/:sessionId` | | `{ ok }`. Ends one of your other sessions |
| POST | `/account/sessions/revoke-others` | | `{ ok, loggedOut }` |
| GET | `/account/announcements` | | live announcements for your kind of account |

## Shop: every path starts with `/shops/:shopId`

### Customers (`customers.ts`)
| | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| S | GET | `/customers` | `?q&status&owing=1&limit&offset` | `{ rows: CustomerBalanceRow[], total }` |
| S | GET | `/customers/lookup` | `?phone=` | `CustomerLookup`: account here, trust, debt at other shops (404 if unknown) |
| S | GET | `/customers/guarantor-risk` | | **Q12** guarantors whose accounts are overdue |
| S | POST | `/customers` | `{ phone, fullName, nid?, areaId?, address?, creditLimit?, dueDays? }` | `{ shopCustomerId, customerId, existingPerson }`. Reuses the person if the phone is already on DokanKhata |
| S | GET | `/customers/:shopCustomerId` | | `{ account, guarantors, guarantees, promises }` |
| M | PATCH | `/customers/:shopCustomerId` | `{ creditLimit?, dueDays?, status?, blockedReason? }` | `{ ok }`. Logged in the audit log |
| M | POST | `/customers/:shopCustomerId/guarantors` | `{ guarantorCustomerId, guaranteeLimit }` | `{ ok }` |

### Products (`products.ts`)
| | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| S | GET | `/products` | `?q` | active `ShopProductRow[]` (for the sale cart) |
| S | GET | `/products/all` | | every item incl. inactive, with `lowStock` |
| S | GET | `/products/catalog` | `?q&categoryId` | catalog products this shop doesn't sell yet |
| M | POST | `/products` | `{ productId, sellPrice, stockQty?, reorderLevel?, trackStock? }` | `{ shopProductId }` |
| M | PATCH | `/products/:shopProductId` | `{ sellPrice?, stockQty?, reorderLevel?, trackStock?, isActive? }` | `{ ok }` |

### Sales (`sales.ts`)
| | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| C A | POST | `/sales` | `{ shopCustomerId, items: [{ shopProductId, qty }], note? }` | `{ saleId, totalAmount, dueDate, soldAt }` |
| S | GET | `/sales` | `?status&shopCustomerId&staffUserId&unpaid=1&from&to&limit&offset` | `{ rows, total, sumTotal, sumOutstanding }` |
| S | GET | `/sales/:saleId` | | `{ sale, items, allocations, adjustments, disputes }` |
| M | PATCH | `/sales/:saleId/due-date` | `{ dueDate }` (later only) | `{ ok }` |

### Payments (`payments.ts`)
| | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| S A | POST | `/payments` | `{ shopCustomerId, amount, method, trxRef? }` (TrxID needed for bkash/nagad/rocket) | `{ payment, allocations }` |
| S | GET | `/payments/preview` | `?shopCustomerId&amount` | `{ payable, tooMuch, allocations }`. Which sales it would clear, nothing saved |
| S | GET | `/payments` | `?method&shopCustomerId&from&to&limit&offset` | `{ rows, total, sumAmount }` |
| S | GET | `/payments/:paymentId` | | `{ payment, allocations }` (**Q6**) |

### Ledger, adjustments, disputes, statements
| | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| S | GET | `/ledger/:shopCustomerId` | | `{ account, lines }` with `runningBalance` (**Q7**) |
| S | GET | `/adjustments` | `?type&from&to&limit&offset` | `{ rows, total, sumAmount }` |
| M | POST | `/adjustments` | `{ saleId, type, amount, reason }` | `{ adjustmentId }` |
| S | GET | `/disputes` | `?status` | disputes, open first |
| S | POST | `/disputes` | `{ saleId, reason }` (recorded at the counter) | `{ disputeId }` |
| M | PATCH | `/disputes/:disputeId` | `{ status: accepted\|rejected, resolution }` | `{ ok, saleId }` |
| S | GET | `/statements/months` | | months that have statements |
| S | GET | `/statements` | `?month=YYYY-MM-01` (default last month) | statement rows |
| M | POST | `/statements/generate` | `{ month? }` | `{ ok }` |

### Follow-up, staff, settings
| | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| S | GET | `/promises` | `?status` | promises, pending first |
| S | POST | `/promises` | `{ shopCustomerId, promisedAmount, promisedDate }` | `{ promiseId }` |
| S | GET | `/promises/repeat-breakers` | | **Q11** |
| S | GET | `/reminders` | `?status&type&date` | reminder queue |
| S | PATCH | `/reminders/:reminderId` | `{ status: sent\|failed\|cancelled }` | `{ ok }` |
| S | POST | `/reminders/mark-all-sent` | | `{ updated }` |
| S | GET | `/staff` | | staff, current first |
| M | POST | `/staff` | `{ phone, fullName, password?, staffRole?, canGiveCredit? }` (password only for a new login) | `{ userId }` |
| M | PATCH | `/staff/:userId` | `{ staffRole?, canGiveCredit?, left? }` | `{ ok }` |
| S | GET | `/settings` | | shop profile, payment methods + wallet numbers, reminder timing, receipt note, `totalOutstanding` |
| M | PATCH | `/settings` | any of `{ name, shopType, areaId, address, phone, email, defaultCreditLimit, defaultDueDays, acceptBkash, acceptNagad, acceptRocket, bkashNumber, nagadNumber, rocketNumber, remindersEnabled, reminderDaysBefore (1–7), overdueReminderDays (1–60), receiptNote }` | `{ ok }`. The trade licence comes from verification |
| O | POST | `/settings/close` | `{ confirmName, reason }` | `{ ok }`. Refused while customers owe money |
| M | GET | `/settings/export` | `?type=customers\|sales\|payments` | a CSV file (not JSON) |
| S | GET | `/settings/dashboard` | | `{ kpis, aging, overLimit (Q2), vanished (Q4), dso (Q16), lowStock, dueSoon }` |

### Verification (`verification.ts`)
| | Method | Path | Body | Returns |
|---|---|---|---|---|
| S | GET | `/verification` | | `{ shop, latest, history, rules: { requireTradeLicence, slaHours, supportPhone, supportEmail } }` |
| O | POST | `/verification` | `{ legalName, businessType, tradeLicenceNo?, licenceAuthority?, licenceExpiry?, tinNo?, establishedYear?, ownerNameOnNid, ownerNid, ownerDob, ownerAddress, shopAddress, areaId, landmark?, noteToAdmin?, declaration: true }` | `{ verificationId }`. 409 if one is already waiting, 422 if the shop isn't pending |
| O | POST | `/verification/withdraw` | | `{ ok }`. Takes back the waiting request so it can be edited |

### Reports (`reports.ts`)
| | Method | Path | Query | Returns |
|---|---|---|---|---|
| S | GET | `/reports/aging` | | `{ totals, rows }` (**Q1**) |
| S | GET | `/reports/trend` | `?months=6` | per month: credit, collected, % change (**Q8**) |
| S | GET | `/reports/festival` | | credit before each festival vs normal (**Q9**) |
| S | GET | `/reports/top-debtors` | `?limit=10` | ranked (**Q10**) |
| M | GET | `/reports/staff` | `?from&to` | per staff + `redFlag` (**Q13**) |
| S | GET | `/reports/products` | `?from&to&limit` | `{ products, categories }` (**Q15**) |

## Customer portal: `/portal/*`, customer logins only

Everything is filtered by the logged-in customer's own `customer_id`. Another person's account, bill or payment answers 404.

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/portal/home` | | `{ totalOwed, overdueAmount, shopsOwed, accounts[], dueSoon[], counts, trust, recent[] }`. Each account has the shop's phone, address, accepted wallets and wallet numbers |
| GET | `/portal/balances` | | `{ totalOwed, shopsOwed, accounts[] }` |
| GET | `/portal/accounts/:shopCustomerId` | | `{ account, statement (Q7), bills, payments, statements (monthly), promises, disputes, guarantors }` |
| GET | `/portal/statement/:shopCustomerId` | | `{ account, lines }` (same as the ledger, own accounts only) |
| GET | `/portal/bills/:saleId` | | `{ sale, items, paidBy, adjustments, disputes, canDispute }` |
| GET | `/portal/sales/:shopCustomerId` | | recent sales with `hasOpenDispute` (for the dispute form) |
| GET | `/portal/payments` | `?shopCustomerId&method&limit&offset` | `{ rows, total, sumAmount }` |
| GET | `/portal/payments/:paymentId` | | receipt: `{ payment (with the shop's receiptNote), allocations }` |
| GET | `/portal/disputes` | | my disputes, open first, with the shop's answer |
| POST | `/portal/disputes` | `{ saleId, reason }` | `{ disputeId }` |
| GET | `/portal/promises` | | promises I made or the shop noted (`byMe`) |
| POST | `/portal/promises` | `{ shopCustomerId, promisedAmount, promisedDate }` | `{ promiseId }`. Must owe the shop, amount ≤ balance, date today to +30 days, one pending per shop. `ev_check_promises` settles it like any other |
| GET | `/portal/activity` | `?kind&limit&offset` | `{ rows, total }`: bills, payments, adjustments, disputes, promises, SMS reminders (one UNION) |
| GET | `/portal/trust` | | `{ score, byShop (Q5), perfectPayer (Q17), firstSale }` |
| GET | `/portal/spending` | `?months=3..12` | `{ monthly, categories, products, shops, summary }` |
| GET | `/portal/guarantees` | | `{ iGuarantee, guaranteedBy }` |
| GET | `/portal/profile` | | my customer record (name, phone, NID, area, address) |
| PATCH | `/portal/profile` | `{ address?, areaId?, nid? }` | `{ ok }`. NID only if not saved yet; the name stays what shops know |
| POST | `/portal/pay` | `{ shopCustomerId, amount, method: bkash\|nagad\|rocket }` | `{ paymentId, trxRef, allocations }`. **Prototype**: no real gateway, it makes up a TrxID. Refused if the shop doesn't take that wallet |

## Admin: `/admin/*`, admin logins only

Every admin can read everything. Changing things needs the right admin role (`ROLE_PERMISSIONS` in `packages/shared/src/enums.ts`): **SA** super admin, **R** reviewer, **Su** support. The procedure checks the review permission again.

| Who | Method | Path | Body / query | Returns |
|---|---|---|---|---|
| all | GET | `/admin/overview` | | `{ counts, money, recentShops, shopsByStatus, verification, security, signups, queue }` |
| all | GET | `/admin/notifications` | | `{ pendingVerifications, latest, slaHours, failedLogins24 }` (the bell polls this) |
| all | GET | `/admin/verifications` | `?status&q` | `{ rows (v_verification_queue), slaHours }` |
| all | GET | `/admin/verifications/:verificationId` | | `{ request, queue, shop, owner, history, licenceMatches, nidMatches, checks }` |
| SA R | POST | `/admin/verifications/:verificationId/review` | `{ decision: approve\|reject, note?, flaggedSections?: [business\|owner\|location] }` (note needed to reject) | `{ ok, shopStatus }` via `sp_review_shop_verification` |
| all | GET | `/admin/shops` | `?status&q` | shops with owner, area, customers, money owed, last verification status |
| all | GET | `/admin/shops/:shopId` | | `{ shop, stats, staff, verifications, statusHistory }` |
| SA R | PATCH | `/admin/shops/:shopId/status` | `{ action: suspend\|reactivate\|close, note? }` (note needed to suspend/close) | `{ ok, status }` |
| all | GET | `/admin/users` | `?role&status&q&limit&offset` | `{ rows, total }` |
| all | GET | `/admin/users/:userId` | | `{ user, shops, sessions, logins }` |
| SA Su | PATCH | `/admin/users/:userId` | `{ status: active\|suspended }` | `{ ok }`. Suspending logs them out everywhere |
| SA Su | POST | `/admin/users/:userId/reset-password` | | `{ ok, tempPassword }` (shown once) |
| SA Su | POST | `/admin/users/:userId/logout` | | `{ ok, loggedOut }` |
| all | GET | `/admin/admins` | | the admin team with role, sessions and reviews in 30 days |
| SA | POST | `/admin/admins` | `{ fullName, phone, email, adminRole, jobTitle?, password? }` | `{ userId, tempPassword }` |
| SA | PATCH | `/admin/admins/:userId` | `{ adminRole?, jobTitle? }` | `{ ok }`. Not your own role |
| all | GET | `/admin/logins` | `?success=0\|1&role&q&from&to&limit&offset` | `{ rows, total, suspicious }` |
| all | GET | `/admin/sessions` | `?q` | who is logged in now |
| SA Su | DELETE | `/admin/sessions/:sessionId` | | `{ ok }` |
| all | GET | `/admin/settings` | | platform settings with who changed them |
| SA | PATCH | `/admin/settings` | `{ setting_key: "value", ... }` | `{ ok, updated }` |
| all | GET | `/admin/announcements` | | all, live first |
| SA Su | POST | `/admin/announcements` | `{ title, body, audience, tone, startsAt?, endsAt? }` | `{ announcementId }` |
| SA Su | PATCH | `/admin/announcements/:announcementId` | same as POST | `{ ok }` |
| SA Su | PATCH | `/admin/announcements/:announcementId/active` | `{ isActive }` | `{ ok }` |
| all | GET | `/admin/audit-log` | `?table&from&to&limit&offset` | `{ rows, total, tables }` with old/new values parsed |
| all | GET | `/admin/reports/area-risk` | `?level=area\|thana\|district` | **Q14** |
| all | GET | `/admin/reports/exposure` | `?minShops=3` | **Q3** |
