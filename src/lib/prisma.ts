import path from 'path';
import { PrismaClient } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

// Zero-config fallback so the app starts cleanly even without a `.env` file
const resolvedDatabaseUrl =
  process.env.DATABASE_URL || `file:${path.resolve(process.cwd(), 'prisma', 'dev.db')}`;

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    datasources: {
      db: { url: resolvedDatabaseUrl },
    },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
