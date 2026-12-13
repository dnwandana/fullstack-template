import { Controller, Get, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { buildLoggerParams } from './common/logger.js';
import { validateEnv } from './config/env.js';
import { buildOpenApiConfig, configureApp } from './configure-app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

@Controller('probe')
class ProbeController {
  @Get()
  read(): { ok: true } {
    return { ok: true };
  }

  @Post()
  write(): { ok: true } {
    return { ok: true };
  }
}

describe('buildOpenApiConfig', () => {
  it('names the API and adds no auth scheme', () => {
    const config = buildOpenApiConfig();
    expect(config.info.title).toBe('Starter API');
    expect(config.components?.securitySchemes).toBeUndefined();
  });
});

describe('configureApp', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: () =>
            validateEnv({
              NODE_ENV: 'production',
              LOG_LEVEL: 'fatal',
              DATABASE_URL: 'postgresql://user:pass@localhost:5432/unused',
              REDIS_URL: 'redis://localhost:6379/1',
              CORS_ALLOWED_ORIGINS: 'http://localhost:8080',
            }),
        }),
        LoggerModule.forRoot({
          ...buildLoggerParams({ NODE_ENV: 'production', LOG_LEVEL: 'fatal' }),
          useExisting: true,
        }),
      ],
      controllers: [ProbeController],
      providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves routes under /v1 only', async () => {
    await http().get('/v1/probe').expect(200, { ok: true });
    const res = await http().get('/probe');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Cannot GET /probe',
      requestId: res.headers['x-request-id'],
    });
  });

  it('sets X-Request-Id, echoes a valid one, and replaces a hostile one', async () => {
    expect((await http().get('/v1/probe')).headers['x-request-id']).toMatch(
      UUID,
    );
    expect(
      (await http().get('/v1/probe').set('X-Request-Id', 'abc-123')).headers[
        'x-request-id'
      ],
    ).toBe('abc-123');
    expect(
      (await http().get('/v1/probe').set('X-Request-Id', 'a'.repeat(129)))
        .headers['x-request-id'],
    ).toMatch(UUID);
  });

  it('answers 413 with the error body and X-Request-Id', async () => {
    const res = await http()
      .post('/v1/probe')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ title: 'x'.repeat(101 * 1024) }));
    expect(res.status).toBe(413);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.body).toEqual({
      statusCode: 413,
      error: 'Payload Too Large',
      message: 'Payload too large',
      requestId: res.headers['x-request-id'],
    });
  });

  it('answers 400 "Malformed JSON body" without the raw body', async () => {
    const res = await http()
      .post('/v1/probe')
      .set('Content-Type', 'application/json')
      .send('{"title": "my secret title"');
    expect(res.status).toBe(400);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Malformed JSON body',
      requestId: res.headers['x-request-id'],
    });
    expect(res.text).not.toContain('my secret title');
  });

  it('allows the configured origin, the four route verbs, and no credentials', async () => {
    const preflight = await http()
      .options('/v1/probe')
      .set('Origin', 'http://localhost:8080')
      .set('Access-Control-Request-Method', 'PATCH');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(
      'http://localhost:8080',
    );
    expect(preflight.headers['access-control-allow-methods']).toBe(
      'GET,POST,PATCH,DELETE',
    );
    expect(preflight.headers['access-control-allow-headers']).toBe(
      'Content-Type,X-Request-Id',
    );
    expect(
      preflight.headers['access-control-allow-credentials'],
    ).toBeUndefined();
    const res = await http()
      .get('/v1/probe')
      .set('Origin', 'http://localhost:8080');
    expect(res.headers['access-control-expose-headers']).toBe('X-Request-Id');
  });

  it('sets the strict CSP and trusts one proxy hop', async () => {
    const res = await http().get('/v1/probe');
    expect(res.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
    expect(app.getHttpAdapter().getInstance().get('trust proxy')).toBe(1);
  });
});
