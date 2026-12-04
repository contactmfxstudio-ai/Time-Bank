import mongoose from 'mongoose';
import type { AppLogger } from './logger.ts';

export async function connectDatabase(uri: string, logger?: AppLogger): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  mongoose.set('sanitizeFilter', false); // Inputs are strictly validated with Zod before queries

  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });

  logger?.info({ dbName: conn.connection.name }, 'Connected to MongoDB');
  return conn;
}

export async function checkDatabaseReadiness(): Promise<{ ready: boolean; detail?: string }> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return { ready: false, detail: 'MongoDB connection is not open' };
  }
  try {
    await mongoose.connection.db.admin().command({ ping: 1 });
    return { ready: true };
  } catch (err) {
    return { ready: false, detail: err instanceof Error ? err.message : 'MongoDB ping failed' };
  }
}

export async function disconnectDatabase(logger?: AppLogger): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger?.info('Disconnected from MongoDB');
  }
}
