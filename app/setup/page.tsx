import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/auth';
import { demoMode } from '@/lib/demo';
import SetupWizard from '@/components/SetupWizard';

export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  // الديمو مالوش ويزارد: أي حد يفتح /setup بيروح على الدخول.
  if (demoMode()) redirect('/login');
  if (await getAuth()) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <div className="mark">ل</div>
          <h1>اللوحة متسجلة خلاص</h1>
          <p>فيها كلمة سر بالفعل. لو نسيتها، استخدم صفحة الاسترجاع.</p>
          <a href="/login">ادخل</a>
        </div>
      </div>
    );
  }
  return <SetupWizard recoveryConfigured={Boolean((process.env.RECOVERY_CODE || '').trim())} />;
}
