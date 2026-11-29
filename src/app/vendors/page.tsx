import { redirect } from 'next/navigation';
import { getWorkspaceSession } from '@/lib/db/context';

export const dynamic = 'force-dynamic';

export default async function LegacyVendorsRedirect() {
  const session = await getWorkspaceSession();
  redirect(session.activePersona === 'vendor' ? '/vendor/settings' : '/household/settings');
}
