# Feature assignments

**Update:** the whole API and all 17 queries are done and tested (`npm run test:api`). So your job now is the **pages**: replace each stub page you own with the real one, using the endpoints in [API.md](API.md).

Each stub page already says what it needs and which endpoints to use. If a page needs something the API doesn't give you, tell Member 1 rather than writing SQL in a new place, so the queries stay in one file.

| Member | Module | Pages | Queries the pages show |
|---|---|---|---|
| **1 (lead)** | Platform, auth, admin, the whole API, all 17 queries, reviews | Landing ✅, Login ✅, Shop Registration ✅, Customer Account Claim ✅, Admin Dashboard ✅, Verification queue + review ✅, Shops + shop detail ✅, User Management ✅, Admin team ✅, Login activity ✅, Announcements ✅, Platform settings ✅, Audit Log ✅, Area Risk ✅, My account (all roles) ✅ | all ✅ |
| **2** | Credit ledger (the hardest writes) | New Credit Sale ✅, Record Payment ✅, Customer Ledger & Statement ✅, Sales History ✅, Payment History ✅ (these five built by Member 1), Adjustments & Write-offs, Disputes, Monthly Statements | Q6 ✅, Q7 ✅ |
| **3** | Shop operations, customers, catalog | Shop Dashboard ✅, Customer List ✅, Add/Edit Customer (+guarantor) ✅ (these three built by Member 1), Product Catalog, Price List & Stock, Staff Management, Shop Settings ✅ (rebuilt by Member 1), Promises, Reminder Queue | Q2 ✅, Q4 ✅, Q11, Q12 ✅, Q16 ✅ |

**Shop Settings** is now a tabbed page (profile, verification, payments, reminders & receipts, my account, data). Member 1 rebuilt it around Member 3's profile form, with the tabs in `pages/shop/settings-tabs/`. Member 3 can still change any tab.
| **4** | Reports, customer portal, payment prototype | Aging ✅, Collection Trends ✅, Top Debtors ✅, Staff Performance ✅, Credit by Product ✅ (Sajiah), Customer portal ✅ (built by Member 1: login/sign-up, home, shop pages, bills, pay, payments, disputes, promises, activity, trust score, spending, guarantees, account) | Q1 ✅, Q5, Q8, Q9, Q10, Q13, Q15, Q17 |

## Where your files are

All endpoints are in `apps/api/src/routes/` (built). Your work is in `apps/web/src/`:

| Member | Pages (`pages/`) | Query hooks to add (`api/queries/`) |
|---|---|---|
| 2 | `shop/adjustments.tsx`, `shop/disputes.tsx`, `reports/statements.tsx` | `adjustments.ts`, `disputes.ts`, `statements.ts` |
| 3 | `shop/promises.tsx`, `shop/reminders.tsx`, `shop/staff.tsx`, `catalog/products.tsx`, `catalog/stock.tsx` | `products.ts` (extend), `promises.ts`, `reminders.ts`, `staff.ts`, `settings.ts` (extend, the dashboard and shop settings hooks are already there) |
| 4 | `reports/aging.tsx`, `reports/trends.tsx`, `reports/top-debtors.tsx`, `reports/staff-performance.tsx`, `reports/credit-by-product.tsx` (portal is done: `portal/*`, `public/customer.tsx`) | `reports.ts`, `portal.ts` |

Good pages to copy from: `shop/dashboard.tsx` (stat cards + lists + loading/empty states), `shop/new-sale.tsx` (lookup + cart + mutation), `admin/users.tsx` (filters + table + paging), `admin/area-risk.tsx` (a chart + table), `public/register.tsx` (a form with zod), `shop/customer-form.tsx` (lookup by phone + form + mutation), `shop/sales-history.tsx` (filters + table + side panel).

After anything that moves money or changes an account, call `refreshShop(qc, shopId)` from `api/queries/shop-cache.ts` so every list on the shop refreshes. To show a bill or payment in a side panel, use `useLedgerSheets()` from `components/app/ledger-sheets.tsx`.

## Suggested order

The Baki pages (customers, ledger, record payment, sales and payment history) are done, so test customers, payments and bills can be made from the UI.

1. **Member 2:** Adjustments, then Disputes. Both can open the bill panel from `ledger-sheets.tsx`.
2. **Member 3:** Products and Price & stock, then Promises and Reminders. The ledger page already lists promises.
3. **Member 4:** My balances and Aging first (both simple), then the chart pages. My Statement can copy the statement table from `shop/customer-ledger.tsx`.

## Definition of done (per page)

- [ ] Uses the typed client through a hook in `api/queries/`, no raw `fetch`
- [ ] Shows the server's error message when something is refused
- [ ] Page uses shared components (`DataTable`, `Money`, `PageHeader`, `StatCard`, badges)
- [ ] Loading (skeleton), empty and error states
- [ ] Works at 390px wide and in dark mode
- [ ] `npm run typecheck && npm run lint` clean
- [ ] PR reviewed by one other member
