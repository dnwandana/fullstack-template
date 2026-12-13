import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RedisHealthIndicator } from '../src/health/health.indicators.js';
import {
  jobIdFor,
  TODO_CREATED_JOB,
  TODOS_QUEUE,
} from '../src/todos/todos.queue.js';
import { TodosService } from '../src/todos/todos.service.js';
import { createTestApp, resetState } from './utils.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function expectErrorBody(
  res: request.Response,
  statusCode: number,
  error: string,
): void {
  expect(res.status).toBe(statusCode);
  expect(res.headers['x-request-id']).toEqual(expect.any(String));
  expect(res.body).toEqual({
    statusCode,
    error,
    message: expect.anything(),
    requestId: res.headers['x-request-id'],
  });
}

describe('Todos routes (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const create = (title: string) => http().post('/v1/todos').send({ title });

  it('injects one todos Queue into TodosService and RedisHealthIndicator', () => {
    const serviceQueue = app.get(TodosService)['queue'];
    const healthQueue = app.get(RedisHealthIndicator)['queue'];

    expect(serviceQueue).toBeDefined();
    expect(healthQueue).toBe(serviceQueue);
    // resetState() obliterates this Queue, so it must be the same instance.
    expect(app.get<Queue>(getQueueToken(TODOS_QUEUE))).toBe(serviceQueue);
  });

  describe('GET /v1/todos', () => {
    it('answers 200 { items: [] } and X-Request-Id on an empty table', async () => {
      const res = await http().get('/v1/todos').expect(200);

      expect(res.body).toEqual({ items: [] });
      expect(res.headers['x-request-id']).toEqual(expect.any(String));
    });

    it('lists the newest to-do first', async () => {
      const first = (await create('first').expect(201)).body;
      const second = (await create('second').expect(201)).body;

      const res = await http().get('/v1/todos').expect(200);

      expect(res.body.items.map((todo: { id: string }) => todo.id)).toEqual([
        second.id,
        first.id,
      ]);
    });
  });

  describe('POST /v1/todos', () => {
    it('answers 201 with the trimmed to-do', async () => {
      const res = await create('  Buy milk  ').expect(201);

      expect(res.body).toEqual({
        id: expect.stringMatching(UUID),
        title: 'Buy milk',
        done: false,
        createdAt: expect.stringMatching(ISO_8601),
        updatedAt: expect.stringMatching(ISO_8601),
      });
    });

    it('puts the job todo.created-<id> in the queue', async () => {
      const { body } = await create('Buy milk').expect(201);
      const queue = app.get<Queue>(getQueueToken(TODOS_QUEUE));

      const job = await queue.getJob(jobIdFor(body.id));

      expect(job?.id).toBe(`todo.created-${body.id}`);
      expect(job?.name).toBe(TODO_CREATED_JOB);
      expect(job?.data).toEqual({ todoId: body.id });
    });

    it.each([
      ['an empty title', { title: '' }],
      ['a whitespace-only title', { title: '   ' }],
      ['a control character', { title: 'a\u0000b' }],
      ['an unknown key', { title: 'Buy milk', extra: 1 }],
      ['a missing title', {}],
    ])('answers 400 for %s', async (_case, body) => {
      const res = await http().post('/v1/todos').send(body);

      expectErrorBody(res, 400, 'Bad Request');
    });
  });

  describe('PATCH /v1/todos/:id', () => {
    it('answers 200 with the changed to-do', async () => {
      const { body: todo } = await create('Buy milk').expect(201);

      const res = await http()
        .patch(`/v1/todos/${todo.id}`)
        .send({ done: true })
        .expect(200);

      expect(res.body).toEqual({
        ...todo,
        done: true,
        updatedAt: expect.stringMatching(ISO_8601),
      });
    });

    it('answers 400 "Nothing to update" for {}', async () => {
      const { body: todo } = await create('Buy milk').expect(201);

      const res = await http().patch(`/v1/todos/${todo.id}`).send({});

      expectErrorBody(res, 400, 'Bad Request');
      expect([res.body.message].flat().join(' ')).toContain(
        'Nothing to update',
      );
    });

    it('answers 400 for an unknown key', async () => {
      const { body: todo } = await create('Buy milk').expect(201);

      const res = await http()
        .patch(`/v1/todos/${todo.id}`)
        .send({ done: true, extra: 1 });

      expectErrorBody(res, 400, 'Bad Request');
    });

    it('answers 400 for a control character in the title', async () => {
      const { body: todo } = await create('Buy milk').expect(201);

      const res = await http()
        .patch(`/v1/todos/${todo.id}`)
        .send({ title: 'a\u0000b' });

      expectErrorBody(res, 400, 'Bad Request');
      expect(res.body.message).toEqual([
        'title: Title must not contain control characters',
      ]);
    });

    it('answers 400 for an id that is not a UUID', async () => {
      const res = await http().patch('/v1/todos/123').send({ done: true });

      expectErrorBody(res, 400, 'Bad Request');
    });

    it('answers 404 for a missing id', async () => {
      const res = await http()
        .patch(`/v1/todos/${MISSING_ID}`)
        .send({ done: true });

      expectErrorBody(res, 404, 'Not Found');
      expect(res.body.message).toBe(`Todo ${MISSING_ID} not found`);
    });
  });

  describe('DELETE /v1/todos/:id', () => {
    it('answers 204 with no body, then 404', async () => {
      const { body: todo } = await create('Buy milk').expect(201);

      const res = await http().delete(`/v1/todos/${todo.id}`).expect(204);
      expect(res.text).toBe('');

      const again = await http().delete(`/v1/todos/${todo.id}`);
      expectErrorBody(again, 404, 'Not Found');
      expect(again.body.message).toBe(`Todo ${todo.id} not found`);
    });

    it('answers 400 for an id that is not a UUID', async () => {
      const res = await http().delete('/v1/todos/123');

      expectErrorBody(res, 400, 'Bad Request');
    });
  });
});
