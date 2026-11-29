/**
 * Bounded-Context Database Access Helpers.
 *
 * Strictly separates Household DB queries from Vendor DB queries while
 * guaranteeing a valid zero-config default workspace even on a fresh database.
 */
import { prisma } from '@/lib/prisma';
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

/** Returns or initializes the singleton workspace session pointer. */
export async function getWorkspaceSession() {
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
  };
}

/**
 * Resolves the active Household context (Household + FamilyMembers + activeMember).
 * Strictly isolated from VendorBusiness / DeliveryRoute / RouteCustomer.
 */
export async function getActiveHousehold() {
  const session = await getWorkspaceSession();

  let household = session.activeHouseholdId
    ? await prisma.household.findUnique({
        where: { id: session.activeHouseholdId },
        include: { members: { orderBy: { createdAt: 'asc' } } },
      })
    : null;

  if (!household) {
    household = await prisma.household.findFirst({
      include: { members: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  if (!household) {
    household = await prisma.household.create({
      data: {
        name: 'Sharma Household',
        syncCode: 'SHARMA-402',
        members: {
          create: DEFAULT_MEMBERS.map((name, idx) => ({
            name,
            isActive: idx === 0,
          })),
        },
        vendors: {
          create: ['milk', 'water', 'laundry', 'maid', 'tiffin'].map((cat) => ({
            category: cat,
            displayName: DEFAULT_HOUSEHOLD_VENDORS[cat].displayName,
            unit: DEFAULT_HOUSEHOLD_VENDORS[cat].unit,
            unitRate: DEFAULT_HOUSEHOLD_VENDORS[cat].unitRate,
            jarDepositBalance: DEFAULT_HOUSEHOLD_VENDORS[cat].jarDepositBalance ?? 0,
            vendorPhone: DEFAULT_HOUSEHOLD_VENDORS[cat].vendorPhone ?? null,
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

  // Ensure at least one active member exists
  let activeMember = household.members.find((m) => m.isActive) || household.members[0];
  if (!activeMember) {
    activeMember = await prisma.familyMember.create({
      data: { householdId: household.id, name: 'Kaushal', isActive: true },
    });
    household.members.push(activeMember);
  }

  return { household, members: household.members, activeMember };
}

/**
 * Resolves the active VendorBusiness + DeliveryRoutes + activeRoute.
 * Strictly isolated from Household / FamilyMember / HouseholdVendor / DoorstepEntry.
 */
export async function getActiveVendorContext(requestedRouteId?: string | null) {
  const session = await getWorkspaceSession();

  let business = session.activeVendorBizId
    ? await prisma.vendorBusiness.findUnique({
        where: { id: session.activeVendorBizId },
        include: { routes: { orderBy: { createdAt: 'asc' } } },
      })
    : null;

  if (!business) {
    business = await prisma.vendorBusiness.findFirst({
      include: { routes: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  if (!business) {
    business = await prisma.vendorBusiness.create({
      data: {
        businessName: 'Raju Doodh Dairy',
        category: 'milk',
        defaultUnit: 'litres',
        unitRate: 68,
        upiPhone: '9876543210',
        routes: {
          create: {
            name: 'Gokuldham Heights - Tower A',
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

  return { business, routes, activeRoute, trade };
}
