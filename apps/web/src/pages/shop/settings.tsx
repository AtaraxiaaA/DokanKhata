// shop settings, one tab per area: profile, verification, payments, reminders,
// my account, and data. the tab is in the URL (?tab=verification) so other pages can link to it
import { useSearchParams } from 'react-router';
import { BadgeCheck, BellRing, Building2, Database, Store, UserRound, Wallet } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useShopSettings } from '@/api/queries/settings';
import { AccountSettings } from '@/components/app/account-settings';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { useShop } from '@/lib/use-shop';
import { DataTab } from './settings-tabs/data';
import { PaymentsTab } from './settings-tabs/payments';
import { ProfileTab } from './settings-tabs/profile';
import { RemindersTab } from './settings-tabs/reminders';
import { VerificationTab } from './settings-tabs/verification';

const STATUS_PILL = {
  pending: <Pill t="amber">Not verified</Pill>,
  active: <Pill t="green">Verified</Pill>,
  suspended: <Pill t="red">Suspended</Pill>,
  closed: <Pill t="gray">Closed</Pill>,
} as const;

export default function SettingsPage() {
  const shop = useShop();
  const settings = useShopSettings(shop.shopId);
  const [params, setParams] = useSearchParams();

  // cashiers only get their own account; everything else is for the owner and managers
  const tabs = shop.isManager
    ? [
        { value: 'profile', label: 'Shop profile', icon: Store },
        { value: 'verification', label: 'Verification', icon: BadgeCheck },
        { value: 'payments', label: 'Payments', icon: Wallet },
        { value: 'reminders', label: 'Reminders & receipts', icon: BellRing },
        { value: 'account', label: 'My account', icon: UserRound },
        { value: 'data', label: 'Data', icon: Database },
      ]
    : [{ value: 'account', label: 'My account', icon: UserRound }];
  const asked = params.get('tab');
  const tab = tabs.some((t) => t.value === asked) ? asked! : tabs[0]!.value;

  const data = settings.data;
  const needsShopData = tab !== 'account' && tab !== 'verification';

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Settings"
        description="Your shop's profile, verification, payment methods, reminders and your own login."
        eyebrow={
          <span className="flex items-center gap-1.5">
            <Building2 className="size-3.5" /> {shop.shopName}
            {data && <span className="normal-case">{STATUS_PILL[data.status]}</span>}
          </span>
        }
      />

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        {/* scrolls sideways on phones instead of squashing */}
        <div className="-mx-4 mb-6 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList className="w-max">
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="gap-1.5">
                <t.icon className="size-4" /> {t.label}
                {t.value === 'verification' && data?.status === 'pending' && (
                  <span className="size-1.5 rounded-full bg-warning" aria-label="needs attention" />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {needsShopData && settings.isError ? (
          <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
        ) : needsShopData && !data ? (
          <div className="space-y-4">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
        ) : (
          <>
            {/* key on the saved data so each form starts fresh after a save */}
            <TabsContent value="profile">
              {data && (
                <ProfileTab
                  key={
                    data.name +
                    data.address +
                    data.email +
                    data.phone +
                    data.areaId +
                    data.defaultCreditLimit +
                    data.defaultDueDays +
                    data.shopType
                  }
                  data={data}
                />
              )}
            </TabsContent>
            <TabsContent value="verification">
              <VerificationTab />
            </TabsContent>
            <TabsContent value="payments">
              {data && (
                <PaymentsTab
                  key={JSON.stringify([
                    data.acceptBkash,
                    data.acceptNagad,
                    data.acceptRocket,
                    data.bkashNumber,
                    data.nagadNumber,
                    data.rocketNumber,
                  ])}
                  data={data}
                />
              )}
            </TabsContent>
            <TabsContent value="reminders">
              {data && (
                <RemindersTab
                  key={JSON.stringify([
                    data.remindersEnabled,
                    data.reminderDaysBefore,
                    data.overdueReminderDays,
                    data.receiptNote,
                  ])}
                  data={data}
                />
              )}
            </TabsContent>
            <TabsContent value="account">
              <AccountSettings />
            </TabsContent>
            <TabsContent value="data">{data && <DataTab data={data} />}</TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
