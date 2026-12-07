import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveVendorContext, getErrorStatus, getWorkspaceSession } from '@/lib/db/context';
import { tradeMeta } from '@/lib/persona';

export async function GET() {
  try {
    const { session, business, routes, activeRoute, trade } = await getActiveVendorContext();
    const counts = await prisma.routeCustomer.groupBy({
      by: ['routeId'],
      where: { routeId: { in: routes.map((r) => r.id) } },
      _count: { id: true },
    });
    const countMap = new Map(counts.map((c) => [c.routeId, c._count.id]));

    return NextResponse.json({
      account: session.account,
      business: {
        id: business.id,
        businessName: business.businessName,
        category: business.category,
        defaultUnit: business.defaultUnit,
        unitRate: business.unitRate,
        upiPhone: business.upiPhone,
      },
      routes: routes.map((r) => ({
        ...r,
        customerCount: countMap.get(r.id) || 0,
      })),
      activeRoute,
      trade,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load vendor profile';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      businessName,
      category,
      unitRate,
      upiPhone,
      routeName,
      activeRouteId,
      newRouteName,
      deleteRouteId,
    } = body;

    const session = await getWorkspaceSession();
    const { business, routes, activeRoute } = await getActiveVendorContext();

    // 1. Update VendorBusiness fields
    const bizData: Record<string, unknown> = {};
    if (typeof businessName === 'string' && businessName.trim()) {
      bizData.businessName = businessName.trim();
    }
    if (typeof category === 'string' && category.trim()) {
      const cat = category.trim();
      bizData.category = cat;
      bizData.defaultUnit = tradeMeta(cat).unit;
    }
    if (unitRate !== undefined && unitRate !== '') {
      const parsed = parseFloat(unitRate);
      if (Number.isFinite(parsed) && parsed >= 0) {
        bizData.unitRate = parsed;
      }
    }
    if (typeof upiPhone === 'string' && upiPhone.trim()) {
      bizData.upiPhone = upiPhone.trim();
    }

    if (Object.keys(bizData).length > 0) {
      await prisma.vendorBusiness.update({
        where: { id: business.id },
        data: bizData,
      });
    }

    // 2. Rename current active route
    if (typeof routeName === 'string' && routeName.trim() && routeName.trim() !== activeRoute.name) {
      await prisma.deliveryRoute.update({
        where: { id: activeRoute.id },
        data: { name: routeName.trim() },
      });
    }

    // 3. Create a brand new DeliveryRoute & activate it
    if (typeof newRouteName === 'string' && newRouteName.trim()) {
      const createdRoute = await prisma.deliveryRoute.create({
        data: {
          businessId: business.id,
          name: newRouteName.trim(),
          isActive: true,
        },
      });
      await prisma.workspaceSession.update({
        where: { id: session.id },
        data: { activeRouteId: createdRoute.id },
      });
    }

    // 4. Switch active route
    if (typeof activeRouteId === 'string' && activeRouteId.trim()) {
      const target = routes.find((r) => r.id === activeRouteId);
      if (target) {
        await prisma.workspaceSession.update({
          where: { id: session.id },
          data: { activeRouteId: target.id },
        });
      }
    }

    // 5. Delete a route (keep at least 1 route)
    if (typeof deleteRouteId === 'string' && deleteRouteId.trim() && routes.length > 1) {
      const target = routes.find((r) => r.id === deleteRouteId);
      if (target) {
        await prisma.deliveryRoute.delete({ where: { id: target.id } });
        if (session.activeRouteId === target.id) {
          const fallback = routes.find((r) => r.id !== target.id);
          await prisma.workspaceSession.update({
            where: { id: session.id },
            data: { activeRouteId: fallback?.id ?? null },
          });
        }
      }
    }

    const refreshed = await getActiveVendorContext();
    const counts = await prisma.routeCustomer.groupBy({
      by: ['routeId'],
      where: { routeId: { in: refreshed.routes.map((r) => r.id) } },
      _count: { id: true },
    });
    const countMap = new Map(counts.map((c) => [c.routeId, c._count.id]));

    return NextResponse.json({
      success: true,
      account: refreshed.session.account,
      business: {
        id: refreshed.business.id,
        businessName: refreshed.business.businessName,
        category: refreshed.business.category,
        defaultUnit: refreshed.business.defaultUnit,
        unitRate: refreshed.business.unitRate,
        upiPhone: refreshed.business.upiPhone,
      },
      routes: refreshed.routes.map((r) => ({
        ...r,
        customerCount: countMap.get(r.id) || 0,
      })),
      activeRoute: refreshed.activeRoute,
      trade: refreshed.trade,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update vendor profile';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
