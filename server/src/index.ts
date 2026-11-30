import 'dotenv/config';
import { createDbAdapter } from './db/adapter';
import { seedDatabase } from './db/seed';
import { createApp } from './app';

async function bootstrap(): Promise<void> {
  const port = Number(process.env.PORT || 3000);
  const db = await createDbAdapter();

  await db.initSchema();
  const shouldSeed =
    process.env.SKIP_SEED !== 'true' &&
    process.env.SEED_ON_BOOT !== 'false' &&
    (process.env.NODE_ENV !== 'production' || process.env.SEED_ON_BOOT === 'true');
  if (shouldSeed) {
    await seedDatabase(db);
  }

  const app = createApp(db);
  const server = app.listen(port, () => {
    console.log(
      `[IKPP T&D Platform] Server listening on port ${port} (db=${db.client}, env=${process.env.NODE_ENV || 'development'})`
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
