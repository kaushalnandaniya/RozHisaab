import { execFileSync } from 'child_process';
import path from 'path';

// Ensures `npm run db:push` works cross-platform even without a `.env` file
const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL || `file:${path.resolve(process.cwd(), 'prisma', 'dev.db')}`,
};

const prismaCli = path.resolve(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');

execFileSync(process.execPath, [prismaCli, 'db', 'push', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env,
});
