import { readFileSync } from 'node:fs';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('OpenAPI (e2e)', () => {
  const previous = process.env.SWAGGER_ENABLED;
  let app: NestExpressApplication;

  beforeAll(async () => {
    process.env.SWAGGER_ENABLED = 'true';
    const { createTestApp } = await import('./utils.js');
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    if (previous === undefined) delete process.env.SWAGGER_ENABLED;
    else process.env.SWAGGER_ENABLED = previous;
  });

  it('serves /docs-json equal to the openapi.json file', async () => {
    const expected: unknown = JSON.parse(
      readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'),
    );

    const res = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);

    expect(res.body).toEqual(expected);
  });

  it('serves Swagger UI at /docs with the route-scoped CSP', async () => {
    const res = await request(app.getHttpServer()).get('/docs').expect(200);

    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'none';script-src 'self';style-src 'self' 'unsafe-inline';img-src 'self' data:;connect-src 'self'",
    );
  });

  it('keeps the strict CSP on the other routes', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);

    expect(res.headers['content-security-policy']).toBe("default-src 'none'");
  });
});
