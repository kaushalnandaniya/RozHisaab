import { redirect } from 'next/navigation';
import { hasWorkspaceAccess } from '@/lib/auth';
import { getWorkspaceSession } from '@/lib/db/context';

export const dynamic = 'force-dynamic';

export default async function RootRedirectPage() {
  const access = await hasWorkspaceAccess();
  if (!access.allowed) {
    redirect('/login');
  }

  const session = await getWorkspaceSession();
  redirect(session.activePersona === 'vendor' ? '/vendor' : '/household');
}
