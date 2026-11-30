import {
  BadgeCheck,
  History,
  LayoutDashboard,
  MapPinned,
  Megaphone,
  Settings2,
  ShieldHalf,
  Store,
  UserCog,
  UserRound,
  Users,
} from 'lucide-react';
import { ADMIN_ROLE_LABEL } from '@dokankhata/shared';
import { useAdminNotifications } from '@/api/queries/admin';
import { useAuth } from '@/auth/auth';
import { AdminBell } from '@/components/app/admin-bell';
import { Logo } from '@/components/app/logo';
import { AppShell, type NavGroup } from './app-shell';

export function AdminLayout() {
  const { user } = useAuth();
  const pending = useAdminNotifications().data?.pendingVerifications ?? 0;

  const nav: NavGroup[] = [
    { items: [{ label: 'Overview', to: '/admin', icon: LayoutDashboard, end: true }] },
    {
      label: 'Shops',
      items: [
        {
          label: 'Verifications',
          to: '/admin/verifications',
          icon: BadgeCheck,
          badge: pending || undefined,
        },
        { label: 'All shops', to: '/admin/shops', icon: Store },
      ],
    },
    {
      label: 'People',
      items: [
        { label: 'Users', to: '/admin/users', icon: Users },
        { label: 'Admin team', to: '/admin/team', icon: UserCog },
        { label: 'Login activity', to: '/admin/security', icon: ShieldHalf },
      ],
    },
    {
      label: 'Risk & records',
      items: [
        { label: 'Area risk', to: '/admin/area-risk', icon: MapPinned },
        { label: 'Audit log', to: '/admin/audit', icon: History },
      ],
    },
    {
      label: 'Platform',
      items: [
        { label: 'Announcements', to: '/admin/announcements', icon: Megaphone },
        { label: 'Settings', to: '/admin/settings', icon: Settings2 },
        { label: 'My account', to: '/admin/account', icon: UserRound },
      ],
    },
  ];

  return (
    <AppShell
      header={
        <div className="flex items-center justify-between px-1 py-1.5 group-data-[collapsible=icon]:px-0">
          <Logo className="group-data-[collapsible=icon]:hidden" />
          <span className="rounded-md bg-brand-amber/20 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-brand-amber-foreground uppercase group-data-[collapsible=icon]:hidden dark:text-brand-amber">
            {user?.adminRole ? ADMIN_ROLE_LABEL[user.adminRole] : 'Admin'}
          </span>
        </div>
      }
      nav={nav}
      topbar={
        <>
          <div className="ml-auto" />
          <AdminBell />
        </>
      }
    />
  );
}
