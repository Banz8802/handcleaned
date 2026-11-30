import { requireAdminSession } from '@/services/adminAuthService';
import { AccountSettingsView } from './AccountSettingsView';

export const metadata = {
  title: 'Account Settings | Handcleaned Admin',
  robots: { index: false, follow: false },
};

export default async function AccountPage() {
  await requireAdminSession();
  return <AccountSettingsView />;
}
