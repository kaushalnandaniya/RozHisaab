import { redirect } from 'next/navigation';
import { getWorkspaceSession } from '@/lib/db/context';

export const dynamic = 'force-dynamic';

export default async function LegacySettleRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const session = await getWorkspaceSession();
  const qs = new URLSearchParams();

  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string') qs.set(k, v);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  // Respect explicit deep-link query params first, then active persona
  if (typeof params.customerId === 'string') {
    redirect(`/vendor/invoices${suffix}`);
  }
  if (typeof params.vendorId === 'string') {
    redirect(`/household/settle${suffix}`);
  }
  redirect(session.activePersona === 'vendor' ? `/vendor/invoices${suffix}` : `/household/settle${suffix}`);
}
