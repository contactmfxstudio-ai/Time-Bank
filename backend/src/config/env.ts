import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().min(1).optional(),
    SESSION_SECRET: z.string().min(32).optional(),
    CSRF_SECRET: z.string().min(32).optional(),
    PUBLIC_APP_ORIGIN: z.url().refine((url) => URL.canParse(url) && new URL(url).origin === url && url.startsWith('https://'), 'Use an HTTPS origin without a trailing slash.').optional(),
    RESEND_API_KEY: z.string().trim().min(1).optional(),
    EMAIL_FROM: z.string().trim().min(1).optional(),
    CORS_ORIGIN: z.string().default('http://localhost:3000,http://127.0.0.1:3000'),
    SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
    SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(720).default(168),
    LOGIN_LOCKOUT_THRESHOLD: z.coerce.number().int().min(3).max(20).default(5),
    LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
    ALLOW_DEV_SEED: z.enum(['true', 'false']).default('false'),
    TRUST_PROXY: z.enum(['true', 'false']).default('false'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production') {
      for (const name of ['PUBLIC_APP_ORIGIN', 'RESEND_API_KEY', 'EMAIL_FROM'] as const) {
        if (!val[name]) {
          ctx.addIssue({ code: 'custom', path: [name], message: 'Required in production.' });
        }
      }
      if (!val.MONGODB_URI) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message: 'MONGODB_URI is required in production.',
        });
      }
      if (!val.SESSION_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SESSION_SECRET'],
          message: 'SESSION_SECRET (>= 32 chars) is required in production.',
        });
      }
      if (!val.CSRF_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CSRF_SECRET'],
          message: 'CSRF_SECRET (>= 32 chars) is required in production.',
        });
      }
    }
  });

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  email?: { appOrigin: string; apiKey: string; from: string };
  port: number;
  mongodbUri: string;
  sessionSecret: string;
  csrfSecret: string;
  corsOrigins: string[];
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  loginLockoutThreshold: number;
  loginLockoutMinutes: number;
  allowDevSeed: boolean;
  trustProxy: boolean;
  logLevel: string;
}

const DEV_FALLBACK_SESSION_SECRET = 'timebank-local-dev-session-secret-change-me-32chars';
const DEV_FALLBACK_CSRF_SECRET = 'timebank-local-dev-csrf-secret-change-me-32chars';
const DEV_FALLBACK_MONGODB_URI = 'mongodb://127.0.0.1:27017/timebank_dev?replicaSet=rs0';

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const formatted = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid backend environment configuration: ${formatted}`);
  }

  const data = parsed.data;
  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    nodeEnv: data.NODE_ENV,
    email: data.PUBLIC_APP_ORIGIN && data.RESEND_API_KEY && data.EMAIL_FROM
      ? { appOrigin: data.PUBLIC_APP_ORIGIN, apiKey: data.RESEND_API_KEY, from: data.EMAIL_FROM }
      : undefined,
    port: data.PORT,
    mongodbUri: data.MONGODB_URI ?? DEV_FALLBACK_MONGODB_URI,
    sessionSecret: data.SESSION_SECRET ?? DEV_FALLBACK_SESSION_SECRET,
    csrfSecret: data.CSRF_SECRET ?? DEV_FALLBACK_CSRF_SECRET,
    corsOrigins,
    sessionIdleMinutes: data.SESSION_IDLE_MINUTES,
    sessionAbsoluteHours: data.SESSION_ABSOLUTE_HOURS,
    loginLockoutThreshold: data.LOGIN_LOCKOUT_THRESHOLD,
    loginLockoutMinutes: data.LOGIN_LOCKOUT_MINUTES,
    allowDevSeed: data.ALLOW_DEV_SEED === 'true' && data.NODE_ENV !== 'production',
    trustProxy: data.TRUST_PROXY === 'true',
    logLevel: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
  };
}
