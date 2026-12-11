import LoginClient from '@/components/LoginClient';
import { getOwnerName } from '@/lib/owner';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const owner = await getOwnerName();
  return <LoginClient owner={owner} />;
}
