// all the pages. each one is lazy loaded so it gets its own JS chunk.
// who's building what is in docs/ASSIGNMENTS.md
import { createBrowserRouter, Navigate, useParams, type RouteObject } from 'react-router';
import { GuestOnly, RequireRole, RequireShopMember } from '@/auth/guards';
import { AdminLayout } from '@/layouts/admin-layout';
import { AuthLayout } from '@/layouts/auth-layout';
import { PortalLayout } from '@/layouts/portal-layout';
import { ShopLayout } from '@/layouts/shop-layout';
import NotFoundPage from '@/pages/not-found';

function StatementRedirect() {
  const { shopCustomerId } = useParams();
  return <Navigate to={`/me/shops/${shopCustomerId}`} replace />;
}

type PageModule = { default: React.ComponentType };
const page = (load: () => Promise<PageModule>): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load()).default }),
});

export const router = createBrowserRouter(
  [
    // public
    { path: '/', ...page(() => import('@/pages/public/landing')) },
    {
      element: <GuestOnly />,
      children: [
        {
          element: <AuthLayout />,
          children: [
            { path: '/login', ...page(() => import('@/pages/public/login')) },
            { path: '/register', ...page(() => import('@/pages/public/register')) },
            { path: '/customer', ...page(() => import('@/pages/public/customer')) },
            // the old "claim your account" link now opens customer sign-up
            { path: '/claim', element: <Navigate to="/customer?mode=signup" replace /> },
          ],
        },
      ],
    },

    // shop (owner + staff)
    {
      path: '/shop/:shopId',
      element: <RequireRole roles={['owner', 'staff']} />,
      children: [
        {
          element: <RequireShopMember />,
          children: [
            {
              element: <ShopLayout />,
              children: [
                { index: true, ...page(() => import('@/pages/shop/dashboard')) },
                { path: 'customers', ...page(() => import('@/pages/shop/customers')) },
                { path: 'customers/new', ...page(() => import('@/pages/shop/customer-form')) },
                {
                  path: 'customers/:shopCustomerId',
                  ...page(() => import('@/pages/shop/customer-ledger')),
                },
                {
                  path: 'customers/:shopCustomerId/edit',
                  ...page(() => import('@/pages/shop/customer-form')),
                },
                { path: 'sales', ...page(() => import('@/pages/shop/sales-history')) },
                { path: 'sales/new', ...page(() => import('@/pages/shop/new-sale')) },
                { path: 'payments', ...page(() => import('@/pages/shop/payment-history')) },
                { path: 'payments/new', ...page(() => import('@/pages/shop/record-payment')) },
                { path: 'promises', ...page(() => import('@/pages/shop/promises')) },
                { path: 'reminders', ...page(() => import('@/pages/shop/reminders')) },
                { path: 'disputes', ...page(() => import('@/pages/shop/disputes')) },
                { path: 'adjustments', ...page(() => import('@/pages/shop/adjustments')) },
                { path: 'products', ...page(() => import('@/pages/catalog/products')) },
                { path: 'stock', ...page(() => import('@/pages/catalog/stock')) },
                { path: 'staff', ...page(() => import('@/pages/shop/staff')) },
                { path: 'settings', ...page(() => import('@/pages/shop/settings')) },
                { path: 'statements', ...page(() => import('@/pages/reports/statements')) },
                { path: 'reports/aging', ...page(() => import('@/pages/reports/aging')) },
                { path: 'reports/trends', ...page(() => import('@/pages/reports/trends')) },
                {
                  path: 'reports/top-debtors',
                  ...page(() => import('@/pages/reports/top-debtors')),
                },
                {
                  path: 'reports/staff',
                  ...page(() => import('@/pages/reports/staff-performance')),
                },
                {
                  path: 'reports/products',
                  ...page(() => import('@/pages/reports/credit-by-product')),
                },
              ],
            },
          ],
        },
      ],
    },

    // customer portal
    {
      path: '/me',
      element: <RequireRole roles={['customer']} />,
      children: [
        {
          element: <PortalLayout />,
          children: [
            { index: true, ...page(() => import('@/pages/portal/home')) },
            { path: 'shops/:shopCustomerId', ...page(() => import('@/pages/portal/shop-account')) },
            { path: 'bills/:saleId', ...page(() => import('@/pages/portal/bill')) },
            { path: 'activity', ...page(() => import('@/pages/portal/activity')) },
            { path: 'pay', ...page(() => import('@/pages/portal/pay')) },
            { path: 'payments', ...page(() => import('@/pages/portal/payments')) },
            { path: 'disputes', ...page(() => import('@/pages/portal/disputes')) },
            { path: 'disputes/new', ...page(() => import('@/pages/portal/raise-dispute')) },
            { path: 'promises', ...page(() => import('@/pages/portal/promises')) },
            { path: 'trust', ...page(() => import('@/pages/portal/trust')) },
            { path: 'spending', ...page(() => import('@/pages/portal/spending')) },
            { path: 'guarantees', ...page(() => import('@/pages/portal/guarantees')) },
            // older links: the statement now lives on each shop's page
            { path: 'statement', element: <Navigate to="/me" replace /> },
            { path: 'statement/:shopCustomerId', element: <StatementRedirect /> },
            { path: 'account', ...page(() => import('@/pages/portal/account')) },
          ],
        },
      ],
    },

    // admin
    {
      path: '/admin',
      element: <RequireRole roles={['admin']} />,
      children: [
        {
          element: <AdminLayout />,
          children: [
            { index: true, ...page(() => import('@/pages/admin/dashboard')) },
            { path: 'verifications', ...page(() => import('@/pages/admin/verifications')) },
            {
              path: 'verifications/:verificationId',
              ...page(() => import('@/pages/admin/verification-review')),
            },
            { path: 'shops', ...page(() => import('@/pages/admin/shops')) },
            { path: 'shops/:shopId', ...page(() => import('@/pages/admin/shop-detail')) },
            { path: 'users', ...page(() => import('@/pages/admin/users')) },
            { path: 'team', ...page(() => import('@/pages/admin/team')) },
            { path: 'security', ...page(() => import('@/pages/admin/security')) },
            { path: 'area-risk', ...page(() => import('@/pages/admin/area-risk')) },
            { path: 'audit', ...page(() => import('@/pages/admin/audit-log')) },
            { path: 'announcements', ...page(() => import('@/pages/admin/announcements')) },
            { path: 'settings', ...page(() => import('@/pages/admin/platform-settings')) },
            { path: 'account', ...page(() => import('@/pages/admin/account')) },
          ],
        },
      ],
    },

    { path: '/shop', element: <Navigate to="/login" replace /> },
    { path: '*', element: <NotFoundPage /> },
  ],
  // '/' locally, '/DokanKhata' on github pages
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
);
