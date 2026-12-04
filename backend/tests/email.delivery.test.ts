import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/env.ts';
import { dispatchEmail } from '../src/modules/auth/token.models.ts';

const productionEnv = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://localhost/timebank_test',
  SESSION_SECRET: 's'.repeat(32),
  CSRF_SECRET: 'c'.repeat(32),
  PUBLIC_APP_ORIGIN: 'https://timebank.example',
  RESEND_API_KEY: 'test-email-key',
  EMAIL_FROM: 'TimeBank <test@timebank.example>',
};

afterEach(() => vi.unstubAllGlobals());

describe('production authentication mail', () => {
  it('requires sender configuration at startup', () => {
    expect(() => loadConfig({ ...productionEnv, RESEND_API_KEY: undefined })).toThrow('RESEND_API_KEY');
  });

  it.each([
    ['verify', '/register#verifyToken='],
    ['reset', '/login#resetToken='],
  ] as const)('sends a %s link using the configured public origin', async (actionType, target) => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', send);
    const result = await dispatchEmail({
      to: 'member@example.com',
      subject: 'TimeBank',
      body: 'Continue in TimeBank.',
      actionType,
      actionToken: 'example-token',
      config: loadConfig(productionEnv),
    });
    expect(result).toBe(true);
    const request = send.mock.calls[0]?.[1];
    expect(JSON.parse(String(request?.body))).toMatchObject({
      to: ['member@example.com'],
      text: expect.stringContaining('https://timebank.example' + target + 'example-token'),
    });
  });
});
