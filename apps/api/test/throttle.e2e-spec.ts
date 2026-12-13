import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('Rate limit (e2e)', () => {
  const previous = process.env.RATE_LIMIT_MAX;
  let app: NestExpressApplication;

  beforeAll(async () => {
    process.env.RATE_LIMIT_MAX = '2';
    const { createTestApp, resetState } = await import('./utils.js');
    app = await createTestApp();
    await resetState(app);
  });

  afterAll(async () => {
    await app.close();
    if (previous === undefined) delete process.env.RATE_LIMIT_MAX;
    else process.env.RATE_LIMIT_MAX = previous;
  });

  it('answers 429 with the error body on the third request', async () => {
    await request(app.getHttpServer()).get('/v1/todos').expect(200);
    await request(app.getHttpServer()).get('/v1/todos').expect(200);

    const res = await request(app.getHttpServer()).get('/v1/todos').expect(429);

    expect(res.body).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many requests',
      requestId: expect.any(String),
    });
    expect(res.headers['x-request-id']).toBe(res.body.requestId);
  });
});
