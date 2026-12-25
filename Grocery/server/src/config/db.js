const { PrismaClient } = require('@prisma/client');

// Supabase's session pooler has a shared connection limit. Keeping the
// application pool bounded also makes simultaneous dashboard/report requests
// wait for an available connection instead of failing with EMAXCONNSESSION.
function withPoolSettings(databaseUrl) {
  if (!databaseUrl) return databaseUrl;

  const separator = databaseUrl.includes('?') ? '&' : '?';
  return `${databaseUrl}${separator}connection_limit=5&pool_timeout=30`;
}

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: withPoolSettings(process.env.DATABASE_URL),
    },
  },
  log: process.env.PRISMA_LOG_QUERIES === 'true' ? ['query', 'error', 'warn'] : ['error'],
});

module.exports = prisma;
