import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { connectDatabase, disconnectDatabase } from '../src/config/db.ts';
import { loadConfig, type AppConfig } from '../src/config/env.ts';
import { seedDatabase } from '../src/seed/devSeed.ts';

export function createTestConfig(): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '4001',
    MONGODB_URI:
      process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27018/timebank_test?replicaSet=rs0',
    SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars',
    CSRF_SECRET: 'test-csrf-secret-must-be-at-least-32-characters',
    CORS_ORIGIN: 'http://localhost:3000,http://127.0.0.1:3000',
    SESSION_IDLE_MINUTES: '60',
    SESSION_ABSOLUTE_HOURS: '168',
    LOGIN_LOCKOUT_THRESHOLD: '5',
    LOGIN_LOCKOUT_MINUTES: '15',
    ALLOW_DEV_SEED: 'true',
    LOG_LEVEL: 'silent',
  });
}

export async function initTestApp(): Promise<{ app: Express; config: AppConfig }> {
  const config = createTestConfig();
  await connectDatabase(config.mongodbUri);
  await seedDatabase({ reset: true });
  const app = createApp(config);
  return { app, config };
}

export async function teardownTestApp(): Promise<void> {
  await disconnectDatabase();
}

export async function getCsrfToken(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf').expect(200);
  return res.body.csrfToken as string;
}

export async function signInAs(
  agent: ReturnType<typeof request.agent>,
  email: string,
  password: string,
  tenantSlug?: string
) {
  const csrf = await getCsrfToken(agent);
  return agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ email, password, ...(tenantSlug ? { tenantSlug } : {}) });
}
