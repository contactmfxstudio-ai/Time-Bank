import { connectDatabase, disconnectDatabase } from './config/db.ts';
import { loadConfig } from './config/env.ts';
import { createLogger } from './config/logger.ts';
import { startBookingSweepScheduler } from './jobs/bookingSweep.ts';
import { createApp } from './app.ts';

async function start(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);

  await connectDatabase(config.mongodbUri, logger);
  const app = createApp(config, logger);
  const sweepTimer = startBookingSweepScheduler(logger);

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port, env: config.nodeEnv }, 'TimeBank API listening');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down TimeBank API');
    clearInterval(sweepTimer);
    server.close(async () => {
      await disconnectDatabase(logger);
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('Failed to start TimeBank backend:', err);
  process.exit(1);
});
