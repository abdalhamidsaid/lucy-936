import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAuth, sessionValid, SESSION_COOKIE } from '@/lib/auth';
import { getOwnerName } from '@/lib/owner';
import Dashboard from '@/components/Dashboard';
import { demoMode } from '@/lib/demo';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const auth = await getAuth();
  if (!auth) redirect('/setup');
  const jar = await cookies();
  if (!(await sessionValid(jar.get(SESSION_COOKIE)?.value))) redirect('/login');
  const owner = await getOwnerName();
  return <Dashboard owner={owner} demo={demoMode()} />;
}
