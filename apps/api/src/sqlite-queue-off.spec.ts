import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../test/utils.js';
import { sqlitePath } from './db/dialect.js';
import type { ReadyBody } from './health/health.controller.js';
import { runMigrations } from './migrate.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The goal of the SQLite feature in one test: a SQLite file, the queue off, and no service.
describe('SQLite with QUEUE_ENABLED=false (no service)', () => {
  let dir: string;
  let databaseUrl: string;
  let app: NestExpressApplication;
  let id: string;

  beforeAll(async () => {
    // A new temp folder holds only the test file, so the cleanup cannot delete a user file.
    dir = mkdtempSync(join(tmpdir(), 'sqlite-queue-off-'));
    databaseUrl = `file:${join(dir, 't.db')}`;
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DATABASE_URL', databaseUrl);
    vi.stubEnv('QUEUE_ENABLED', 'false');
    vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://localhost:8080');
    vi.stubEnv('REDIS_URL', undefined);
    await runMigrations(databaseUrl);
    // createTestApp imports app.module.js after the stubs, so configModule() sees them.
    app = await createTestApp();
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  const http = () => request(app.getHttpServer());

  it('runs the migrations into the SQLite file', () => {
    expect(existsSync(sqlitePath(databaseUrl))).toBe(true);
  });

  it('creates a to-do with a lowercase UUID', async () => {
    const res = await http()
      .post('/v1/todos')
      .send({ title: 'Buy milk' })
      .expect(201);

    expect(res.body.id).toMatch(UUID);
    expect(res.body).toMatchObject({ title: 'Buy milk', done: false });
    id = res.body.id;
  });

  it('lists the to-do', async () => {
    const res = await http().get('/v1/todos').expect(200);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].title).toBe('Buy milk');
  });

  it('updates the to-do through an uppercase id', async () => {
    const res = await http()
      .patch(`/v1/todos/${id.toUpperCase()}`)
      .send({ done: true })
      .expect(200);

    expect(res.body).toMatchObject({ id, done: true });
  });

  it('answers /ready with 200, db up, and redis disabled', async () => {
    const res = await http().get('/ready').expect(200);
    const body = res.body as ReadyBody;

    expect(body.status).toBe('ok');
    expect(body.details).toEqual({
      db: { status: 'up' },
      redis: { status: 'disabled' },
    });
  });

  it('deletes the to-do', async () => {
    await http().delete(`/v1/todos/${id}`).expect(204);

    const res = await http().get('/v1/todos').expect(200);
    expect(res.body).toEqual({ items: [] });
  });
});
