/**
 * Multi-User & Bounded-Context Database Access Helpers.
 *
 * Strictly isolates:
 *  1. Different authenticated Accounts (each Account gets its own WorkspaceSession,
 *     Household, and VendorBusiness — never bleeding into another user's records).
 *  2. Household vs Vendor bounded contexts within each Account.
 *  3. Zero-config guest/demo mode (`default-session`) when unauthenticated.
 */
import { randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getCurrentAccountId } from '@/lib/auth';
import { normalizePersona, Persona, tradeMeta } from '@/lib/persona';

export const DEFAULT_HOUSEHOLD_VENDORS: Record<
  string,
  { displayName: string; unit: string; unitRate: number; icon: string; color: string; vendorPhone?: string; jarDepositBalance?: number }
> = {
  milk: { displayName: 'Doodh Wala (Raju Bhai)', unit: 'litres', unitRate: 68, icon: '🥛', color: '#3B82F6', vendorPhone: '9876543210' },
  water: { displayName: 'Paani Wala (Shree Jal)', unit: 'cans', unitRate: 40, icon: '💧', color: '#06B6D4', vendorPhone: '9876543211', jarDepositBalance: 2 },
  laundry: { displayName: 'Presswala (Mohan Dhobi)', unit: 'pieces', unitRate: 10, icon: '👔', color: '#8B5CF6', vendorPhone: '9876543212' },
  maid: { displayName: 'Kaam Wali (Sunita Didi)', unit: 'day', unitRate: 150, icon: '🧹', color: '#F59E0B', vendorPhone: '9876543213' },
  tiffin: { displayName: 'Tiffin Service (Maa Ki Rasoi)', unit: 'meals', unitRate: 90, icon: '🍱', color: '#10B981', vendorPhone: '9876543214' },
  newspaper: { displayName: 'Akhbar Wala', unit: 'copies', unitRate: 8, icon: '📰', color: '#64748B' },
};

const DEFAULT_MEMBERS = ['Kaushal', 'Mummy', 'Papa', 'Sister', 'Grandpa'];

function generateUniqueSyncCode(prefix: string = 'HOME'): string {
  const clean = prefix.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'HOME';
  const suffix = randomBytes(2).toString('hex').toUpperCase();
  return `${clean}-${suffix}`;
}

export class WorkspaceForbiddenError extends Error {
  status = 403;
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceForbiddenError';
  }
}

export function getErrorStatus(error: unknown, defaultStatus: number = 500): number {
  if (error instanceof WorkspaceForbiddenError) return 403;
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const s = (error as { status?: unknown }).status;
    if (typeof s === 'number') return s;
  }
  return defaultStatus;
}

/**
 * Provisions a fresh, strictly isolated single-persona WorkspaceSession
 * for a newly registered Account (ONLY Household OR ONLY VendorBusiness).
 */
export async function provisionAccountWorkspace(
  account: { id: string; displayName: string },
  startingPersona: Persona = 'household'
) {
  const persona = normalizePersona(startingPersona);

  if (persona === 'vendor') {
    const business = await prisma.vendorBusiness.create({
      data: {
        businessName: `${account.displayName} Dairy`,
        category: 'milk',
        defaultUnit: 'litres',
        unitRate: 68,
        upiPhone: '9876543210',
        routes: {
          create: { name: 'Main Delivery Route', isActive: true },
        },
      },
      include: { routes: true },
    });

    return prisma.workspaceSession.create({
      data: {
        accountId: account.id,
        activePersona: 'vendor',
        activeHouseholdId: null,
        activeVendorBizId: business.id,
        activeRouteId: business.routes[0]?.id ?? null,
        language: 'hi',
      },
    });
  }

  const syncCode = generateUniqueSyncCode(account.displayName);
  const household = await prisma.household.create({
    data: {
      name: `${account.displayName}'s Household`,
      syncCode,
      members: {
        create: [{ name: account.displayName, isActive: true }],
      },
      vendors: {
        create: ['milk', 'water', 'laundry', 'maid', 'tiffin'].map((cat) => ({
          category: cat,
          displayName: DEFAULT_HOUSEHOLD_VENDORS[cat].displayName,
          unit: DEFAULT_HOUSEHOLD_VENDORS[cat].unit,
          unitRate: DEFAULT_HOUSEHOLD_VENDORS[cat].unitRate,
          jarDepositBalance: 0,
          icon: DEFAULT_HOUSEHOLD_VENDORS[cat].icon,
          color: DEFAULT_HOUSEHOLD_VENDORS[cat].color,
        })),
      },
    },
  });

  return prisma.workspaceSession.create({
    data: {
      accountId: account.id,
      activePersona: 'household',
      activeHouseholdId: household.id,
      activeVendorBizId: null,
      activeRouteId: null,
      language: 'hi',
    },
  });
}

/**
 * Resolves the active WorkspaceSession for the authenticated Account
 * (or the zero-config `default-session` demo workspace when unauthenticated).
 */
export async function getWorkspaceSession() {
  const accountId = await getCurrentAccountId();

  if (accountId) {
    const account = await prisma.account.findUnique({
      where: { id: accountId },
      include: { session: true },
    });
    if (account) {
      const session = account.session || (await provisionAccountWorkspace(account));
      return {
        ...session,
        activePersona: normalizePersona(session.activePersona) as Persona,
        account: { id: account.id, identifier: account.identifier, displayName: account.displayName },
      };
    }
  }

  // Zero-config guest/demo workspace
  let session = await prisma.workspaceSession.findUnique({
    where: { id: 'default-session' },
  });

  if (!session) {
    session = await prisma.workspaceSession.create({
      data: {
        id: 'default-session',
        activePersona: 'household',
        language: 'hi',
      },
    });
  }

  return {
    ...session,
    activePersona: normalizePersona(session.activePersona) as Persona,
    account: null as { id: string; identifier: string; displayName: string } | null,
  };
}

/**
 * Resolves the active Household context for the current session.
 * Authenticated accounts ONLY ever resolve their own Household (or one they joined by syncCode).
 */
export async function getActiveHousehold() {
  const session = await getWorkspaceSession();
  if (session.activePersona !== 'household') {
    throw new WorkspaceForbiddenError(
      'Household workspace is strictly isolated from Vendor sessions.'
    );
  }

  let household = session.activeHouseholdId
    ? await prisma.household.findUnique({
        where: { id: session.activeHouseholdId },
        include: { members: { orderBy: { createdAt: 'asc' } } },
      })
    : null;

  // Demo workspace may attach to the seeded SHARMA-402 household; authenticated accounts create their own
  if (!household && !session.accountId) {
    household = await prisma.household.findFirst({
      where: { syncCode: 'SHARMA-402' },
      include: { members: { orderBy: { createdAt: 'asc' } } },
    });
  }

  if (!household) {
    const isDemo = !session.accountId;
    const syncCode = isDemo ? 'SHARMA-402' : generateUniqueSyncCode(session.account?.displayName || 'HOME');
    household = await prisma.household.create({
      data: {
        name: isDemo ? 'Sharma Household' : `${session.account?.displayName || 'My'}'s Household`,
        syncCode,
        members: {
          create: isDemo
            ? DEFAULT_MEMBERS.map((name, idx) => ({ name, isActive: idx === 0 }))
            : [{ name: session.account?.displayName || 'Owner', isActive: true }],
        },
        vendors: {
          create: ['milk', 'water', 'laundry', 'maid', 'tiffin'].map((cat) => ({
            category: cat,
            displayName: DEFAULT_HOUSEHOLD_VENDORS[cat].displayName,
            unit: DEFAULT_HOUSEHOLD_VENDORS[cat].unit,
            unitRate: DEFAULT_HOUSEHOLD_VENDORS[cat].unitRate,
            jarDepositBalance: isDemo ? (DEFAULT_HOUSEHOLD_VENDORS[cat].jarDepositBalance ?? 0) : 0,
            vendorPhone: isDemo ? (DEFAULT_HOUSEHOLD_VENDORS[cat].vendorPhone ?? null) : null,
            icon: DEFAULT_HOUSEHOLD_VENDORS[cat].icon,
            color: DEFAULT_HOUSEHOLD_VENDORS[cat].color,
          })),
        },
      },
      include: { members: { orderBy: { createdAt: 'asc' } } },
    });
  }

  if (session.activeHouseholdId !== household.id) {
    await prisma.workspaceSession.update({
      where: { id: session.id },
      data: { activeHouseholdId: household.id },
    });
  }

  let activeMember = household.members.find((m) => m.isActive) || household.members[0];
  if (!activeMember) {
    activeMember = await prisma.familyMember.create({
      data: { householdId: household.id, name: session.account?.displayName || 'Kaushal', isActive: true },
    });
    household.members.push(activeMember);
  }

  return { session, household, members: household.members, activeMember };
}

/**
 * Resolves the active VendorBusiness + DeliveryRoutes + activeRoute for the current session.
 * Authenticated accounts ONLY ever resolve their own VendorBusiness.
 */
export async function getActiveVendorContext(requestedRouteId?: string | null) {
  const session = await getWorkspaceSession();
  if (session.activePersona !== 'vendor') {
    throw new WorkspaceForbiddenError(
      'Vendor workspace is strictly isolated from Household sessions.'
    );
  }

  let business = session.activeVendorBizId
    ? await prisma.vendorBusiness.findUnique({
        where: { id: session.activeVendorBizId },
        include: { routes: { orderBy: { createdAt: 'asc' } } },
      })
    : null;

  if (!business && !session.accountId) {
    business = await prisma.vendorBusiness.findFirst({
      include: { routes: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  if (!business) {
    const isDemo = !session.accountId;
    business = await prisma.vendorBusiness.create({
      data: {
        businessName: isDemo ? 'Raju Doodh Dairy' : `${session.account?.displayName || 'My'} Dairy`,
        category: 'milk',
        defaultUnit: 'litres',
        unitRate: 68,
        upiPhone: '9876543210',
        routes: {
          create: {
            name: isDemo ? 'Gokuldham Heights - Tower A' : 'Main Delivery Route',
            isActive: true,
          },
        },
      },
      include: { routes: { orderBy: { createdAt: 'asc' } } },
    });
  }

  let routes = business.routes;
  if (routes.length === 0) {
    const defaultRoute = await prisma.deliveryRoute.create({
      data: {
        businessId: business.id,
        name: 'Gokuldham Heights - Tower A',
        isActive: true,
      },
    });
    routes = [defaultRoute];
  }

  const activeRoute =
    (requestedRouteId ? routes.find((r) => r.id === requestedRouteId) : null) ||
    (session.activeRouteId ? routes.find((r) => r.id === session.activeRouteId) : null) ||
    routes.find((r) => r.isActive) ||
    routes[0];

  if (session.activeVendorBizId !== business.id || session.activeRouteId !== activeRoute.id) {
    await prisma.workspaceSession.update({
      where: { id: session.id },
      data: { activeVendorBizId: business.id, activeRouteId: activeRoute.id },
    });
  }

  const trade = tradeMeta(business.category);

  return { session, business, routes, activeRoute, trade };
}
