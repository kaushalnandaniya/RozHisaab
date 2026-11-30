import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Self-contained flat normalizer so `prisma/seed.ts` runs inside slim Docker runner images without `src/`
function normalizeFlatKey(value: string): string {
  const match = value.toUpperCase().match(/(?:^|[^A-Z0-9])([A-Z])?\s*-?\s*(\d{1,4})(?![0-9])/);
  return match ? `${match[1] || ''}${match[2]}` : value.trim().toUpperCase();
}

export async function seedDefaults() {
  // 1. Seed Household Bounded Context
  let household = await prisma.household.findUnique({
    where: { syncCode: 'SHARMA-402' },
  });

  if (!household) {
    household = await prisma.household.create({
      data: {
        name: 'Sharma Household',
        syncCode: 'SHARMA-402',
      },
    });
  }

  const defaultMembers = ['Kaushal', 'Mummy', 'Papa', 'Sister', 'Grandpa'];
  for (let i = 0; i < defaultMembers.length; i++) {
    const name = defaultMembers[i];
    await prisma.familyMember.upsert({
      where: { householdId_name: { householdId: household.id, name } },
      update: {},
      create: {
        householdId: household.id,
        name,
        isActive: i === 0,
      },
    });
  }

  const defaultVendors = [
    {
      category: 'milk',
      displayName: 'Doodh Wala (Raju Bhai)',
      unit: 'litres',
      unitRate: 68,
      jarDepositBalance: 0,
      icon: '🥛',
      color: '#3B82F6',
      vendorPhone: '9876543210',
    },
    {
      category: 'water',
      displayName: 'Paani Wala (Shree Jal)',
      unit: 'cans',
      unitRate: 40,
      jarDepositBalance: 2,
      icon: '💧',
      color: '#06B6D4',
      vendorPhone: '9876543211',
    },
    {
      category: 'laundry',
      displayName: 'Presswala (Mohan Dhobi)',
      unit: 'pieces',
      unitRate: 10,
      jarDepositBalance: 0,
      icon: '👔',
      color: '#8B5CF6',
      vendorPhone: '9876543212',
    },
    {
      category: 'maid',
      displayName: 'Kaam Wali (Sunita Didi)',
      unit: 'day',
      unitRate: 150,
      jarDepositBalance: 0,
      icon: '🧹',
      color: '#F59E0B',
      vendorPhone: '9876543213',
    },
    {
      category: 'tiffin',
      displayName: 'Tiffin Service (Maa Ki Rasoi)',
      unit: 'meals',
      unitRate: 90,
      jarDepositBalance: 0,
      icon: '🍱',
      color: '#10B981',
      vendorPhone: '9876543214',
    },
  ];

  for (const v of defaultVendors) {
    const existing = await prisma.householdVendor.findFirst({
      where: { householdId: household.id, category: v.category },
    });
    if (!existing) {
      await prisma.householdVendor.create({
        data: {
          householdId: household.id,
          ...v,
        },
      });
    }
  }

  // 2. Seed Vendor Bounded Context (Business + Route + Customers + Event-Sourced Deliveries)
  let business = await prisma.vendorBusiness.findFirst();
  if (!business) {
    business = await prisma.vendorBusiness.create({
      data: {
        businessName: 'Raju Doodh Dairy',
        category: 'milk',
        defaultUnit: 'litres',
        unitRate: 68,
        upiPhone: '9876543210',
      },
    });
  }

  let route = await prisma.deliveryRoute.findFirst({
    where: { businessId: business.id },
  });
  if (!route) {
    route = await prisma.deliveryRoute.create({
      data: {
        businessId: business.id,
        name: 'Gokuldham Heights - Tower A',
        isActive: true,
      },
    });
  }

  const defaultCustomers = [
    { flatNumber: 'Flat 402', customerName: 'Sharma Ji', phone: '9876543210', dailyQuantity: 1.5, linkedHouseholdCode: 'SHARMA-402' },
    { flatNumber: 'Flat 501', customerName: 'Verma Ji', phone: '9876543222', dailyQuantity: 2.0, linkedHouseholdCode: null },
    { flatNumber: 'Flat 104', customerName: 'Patel Ji', phone: '9876543233', dailyQuantity: 1.0, linkedHouseholdCode: null },
    { flatNumber: 'Flat 302', customerName: 'Gupta Ji', phone: '9876543244', dailyQuantity: 1.5, linkedHouseholdCode: null },
  ];

  // Seed deliveries for the current IST month (days 1..min(26, todayDay - 1)) so balances are 100% event-sourced!
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const monthPrefix = todayStr.slice(0, 7);
  const currentDay = parseInt(todayStr.slice(8, 10), 10);
  const seedUpToDay = Math.min(26, Math.max(1, currentDay - 1));

  for (const c of defaultCustomers) {
    const normFlat = normalizeFlatKey(c.flatNumber);
    let customer = await prisma.routeCustomer.findUnique({
      where: { routeId_normalizedFlat: { routeId: route.id, normalizedFlat: normFlat } },
    });

    if (!customer) {
      customer = await prisma.routeCustomer.create({
        data: {
          routeId: route.id,
          flatNumber: c.flatNumber,
          normalizedFlat: normFlat,
          customerName: c.customerName,
          phone: c.phone,
          dailyQuantity: c.dailyQuantity,
          linkedHouseholdCode: c.linkedHouseholdCode,
        },
      });
    }

    const existingDeliveries = await prisma.customerDelivery.findFirst({
      where: { customerId: customer.id },
    });

    if (!existingDeliveries) {
      const batchRows = [];
      for (let day = 1; day <= seedUpToDay; day++) {
        const dayStr = String(day).padStart(2, '0');
        const dateStr = `${monthPrefix}-${dayStr}`;
        const isAbsent = (c.flatNumber === 'Flat 104' && day === 15) || (c.flatNumber === 'Flat 501' && day === 10);
        const isExtra = c.flatNumber === 'Flat 302' && day === 20;
        const qty = isAbsent ? 0 : isExtra ? c.dailyQuantity + 1.0 : c.dailyQuantity;
        const rate = business.unitRate;
        const amount = qty * rate;

        batchRows.push({
          customerId: customer.id,
          deliveryDate: dateStr,
          quantity: qty,
          unit: business.defaultUnit,
          action: isAbsent ? 'absent' : isExtra ? 'extra' : 'received',
          rateApplied: rate,
          amount,
          notes: isAbsent ? 'Chhutti' : isExtra ? 'Extra 1L' : 'Regular supply',
        });
      }
      if (batchRows.length > 0) {
        await prisma.customerDelivery.createMany({ data: batchRows });
      }
    }
  }

  // 3. Seed WorkspaceSession pointer
  await prisma.workspaceSession.upsert({
    where: { id: 'default-session' },
    update: {
      activeHouseholdId: household.id,
      activeVendorBizId: business.id,
      activeRouteId: route.id,
    },
    create: {
      id: 'default-session',
      activePersona: 'household',
      activeHouseholdId: household.id,
      activeVendorBizId: business.id,
      activeRouteId: route.id,
      language: 'hi',
    },
  });

  console.log('RozHisaab bounded-context Household & Vendor workspaces seeded successfully!');
}

seedDefaults()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
