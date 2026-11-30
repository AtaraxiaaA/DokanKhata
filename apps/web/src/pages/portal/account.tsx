// my own account: profile, password, sessions, recent sign-ins
import { AccountSettings } from '@/components/app/account-settings';
import { PageHeader } from '@/components/app/page-header';

export default function AccountPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="My account"
        description="Your name and email, your password, and the devices you're logged in on."
      />
      <AccountSettings />
    </div>
  );
}
