import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, resetState } from './utils.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TITLE = 'my secret title';

describe('HTTP pipeline (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('uses Redis database 1', () => {
    expect(process.env.REDIS_URL).toMatch(/\/1$/);
  });

  it('answers an unknown route with the error body and X-Request-Id', async () => {
    const res = await http().get('/v1/nope');
    expect(res.status).toBe(404);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Cannot GET /v1/nope',
      requestId: res.headers['x-request-id'],
    });
  });

  it('answers 413 for a body over 100 KB, with X-Request-Id and requestId', async () => {
    const res = await http()
      .post('/v1/todos')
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

  it('reads JSON bodies only: a form-encoded body gets 400 and creates nothing', async () => {
    const res = await http()
      .post('/v1/todos')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('title=Buy%20milk');
    expect(res.status).toBe(400);
    const list = await http().get('/v1/todos').expect(200);
    expect(list.body).toEqual({ items: [] });
  });

  it('answers 400 "Malformed JSON body" with X-Request-Id and no raw body', async () => {
    const res = await http()
      .post('/v1/todos')
      .set('Content-Type', 'application/json')
      .send(`{"title": "${TITLE}"`);
    expect(res.status).toBe(400);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Malformed JSON body',
      requestId: res.headers['x-request-id'],
    });
    expect(res.text).not.toContain(TITLE);
  });

  it('echoes a valid incoming X-Request-Id', async () => {
    const res = await http().get('/health').set('X-Request-Id', 'abc-123');
    expect(res.headers['x-request-id']).toBe('abc-123');
  });

  it('replaces a hostile incoming X-Request-Id', async () => {
    const res = await http()
      .get('/health')
      .set('X-Request-Id', 'bad id with spaces');
    expect(res.headers['x-request-id']).toMatch(UUID);
  });

  it('answers /health', async () => {
    await http().get('/health').expect(200, { status: 'ok' });
  });

  it('answers /ready 200 when PostgreSQL and Redis answer', async () => {
    const res = await http().get('/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      details: { db: { status: 'up' }, redis: { status: 'up' } },
      requestId: res.headers['x-request-id'],
    });
  });
});
