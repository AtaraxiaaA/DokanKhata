// customer portal layout. most customers will be on phones, so there's a bottom tab bar on
// mobile with a "More" sheet, and a top nav with a "More" menu on bigger screens
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import {
  BadgeCheck,
  Bell,
  ChevronDown,
  Handshake,
  Home,
  LayoutGrid,
  PieChart,
  ReceiptText,
  ShieldAlert,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AnnouncementBanner } from '@/components/app/announcement-banner';
import { Logo } from '@/components/app/logo';
import { Pill } from '@/components/app/status-badge';
import { ThemeToggle } from '@/components/app/theme-toggle';
import { UserMenu } from '@/components/app/user-menu';
import { DEMO_MODE } from '@/api/demo';
import { cn } from '@/lib/utils';

const tabs = [
  { to: '/me', label: 'Home', icon: Home, end: true },
  { to: '/me/activity', label: 'Activity', icon: Bell },
  { to: '/me/pay', label: 'Pay', icon: Wallet },
  { to: '/me/trust', label: 'Trust score', icon: BadgeCheck },
];

const more = [
  { to: '/me/payments', label: 'Payments & receipts', icon: ReceiptText },
  { to: '/me/promises', label: 'Promises', icon: Handshake },
  { to: '/me/disputes', label: 'Disputes', icon: ShieldAlert },
  { to: '/me/spending', label: 'Spending', icon: PieChart },
  { to: '/me/guarantees', label: 'Guarantees', icon: Users },
  { to: '/me/account', label: 'My account', icon: UserRound },
];

export function PortalLayout() {
  const { pathname } = useLocation();
  const [sheet, setSheet] = useState(false);
  const inMore = more.some((m) => pathname.startsWith(m.to));

  return (
    <div className="min-h-svh bg-background pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4">
          <Link to="/me">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {tabs.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground',
                    isActive && 'bg-accent font-medium text-accent-foreground',
                  )
                }
              >
                {t.label}
              </NavLink>
            ))}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    'text-muted-foreground',
                    inMore && 'bg-accent font-medium text-accent-foreground',
                  )}
                >
                  More <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                {more.map((m) => (
                  <DropdownMenuItem key={m.to} asChild>
                    <Link to={m.to}>
                      <m.icon /> {m.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>
          <div className="ml-auto flex items-center gap-1">
            {DEMO_MODE && <Pill t="amber">Demo</Pill>}
            <ThemeToggle />
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4 md:p-8">
        <AnnouncementBanner className="mb-6 print:hidden" />
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t bg-background/95 backdrop-blur md:hidden print:hidden">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted-foreground',
                isActive && 'text-primary',
              )
            }
          >
            <t.icon className="size-5" />
            {t.label === 'Trust score' ? 'Trust' : t.label}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setSheet(true)}
          className={cn(
            'flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted-foreground',
            inMore && 'text-primary',
          )}
        >
          <LayoutGrid className="size-5" />
          More
        </button>
      </nav>
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent side="bottom" className="rounded-t-2xl pb-8">
          <SheetHeader>
            <SheetTitle>More</SheetTitle>
          </SheetHeader>
          <div className="grid grid-cols-3 gap-2 px-4">
            {more.map((m) => (
              <Link
                key={m.to}
                to={m.to}
                onClick={() => setSheet(false)}
                className="flex flex-col items-center gap-2 rounded-xl border bg-card px-2 py-4 text-center text-xs hover:bg-accent"
              >
                <m.icon className="size-5 text-primary" />
                {m.label}
              </Link>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
