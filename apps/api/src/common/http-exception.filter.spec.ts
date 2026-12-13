import {
  type ArgumentsHost,
  BadRequestException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import { httpErrorSchema } from './http-error.schema.js';
import { HttpExceptionFilter } from './http-exception.filter.js';

const TITLE = 'my secret title';

function run(exception: unknown) {
  const req = {
    id: 'req-1',
    method: 'POST',
    url: '/v1/todos?x=1',
    originalUrl: '/v1/todos?x=1',
  };
  const res = {
    headersSent: false,
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  const host = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return {
    status: res.status.mock.calls[0]?.[0] as number,
    body: res.json.mock.calls[0]?.[0] as unknown,
  };
}

class FakeDrizzleQueryError extends Error {
  constructor(
    readonly query: string,
    readonly params: unknown[],
    cause: unknown,
  ) {
    super(`Failed query: ${query}\nparams: ${params.join(',')}`, { cause });
    this.name = 'DrizzleQueryError';
  }
}

describe('HttpExceptionFilter', () => {
  let errorLog: MockInstance;
  let warnLog: MockInstance;

  beforeEach(() => {
    errorLog = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    warnLog = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the message of an object body', () => {
    const { status, body } = run(new NotFoundException('Todo 0193 not found'));
    expect(status).toBe(404);
    expect(body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Todo 0193 not found',
      requestId: 'req-1',
    });
    expect(httpErrorSchema.parse(body)).toEqual(body);
    expect(errorLog).not.toHaveBeenCalled();
    expect(warnLog).not.toHaveBeenCalled();
  });

  it('keeps a string array message', () => {
    const { body } = run(
      new BadRequestException(['title: Too small', 'Unrecognized key: "age"']),
    );
    expect(body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: ['title: Too small', 'Unrecognized key: "age"'],
      requestId: 'req-1',
    });
  });

  it('answers "Too many requests" for a 429 with a string body', () => {
    const { status, body } = run(
      new HttpException('ThrottlerException: Too Many Requests', 429),
    );
    expect(status).toBe(429);
    expect(body).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many requests',
      requestId: 'req-1',
    });
  });

  it('uses the status text for another string body', () => {
    const { body } = run(new HttpException('raw text', 418));
    expect(body).toEqual({
      statusCode: 418,
      error: "I'm a Teapot",
      message: "I'm a Teapot",
      requestId: 'req-1',
    });
  });

  it('answers 413 "Payload too large" for a body-parser size error', () => {
    const error = Object.assign(new Error('request entity too large'), {
      status: 413,
      statusCode: 413,
      expose: true,
      type: 'entity.too.large',
      limit: 102400,
      length: 200000,
    });
    const { status, body } = run(error);
    expect(status).toBe(413);
    expect(body).toEqual({
      statusCode: 413,
      error: 'Payload Too Large',
      message: 'Payload too large',
      requestId: 'req-1',
    });
    expect(warnLog).toHaveBeenCalledTimes(1);
  });

  it('answers 400 "Malformed JSON body" and never logs the raw body', () => {
    const error = Object.assign(
      new SyntaxError(`Unexpected token in JSON: {"title":"${TITLE}"`),
      {
        status: 400,
        statusCode: 400,
        expose: true,
        type: 'entity.parse.failed',
        body: `{"title":"${TITLE}"`,
      },
    );
    const { status, body } = run(error);
    expect(status).toBe(400);
    expect(body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Malformed JSON body',
      requestId: 'req-1',
    });
    expect(warnLog).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warnLog.mock.calls)).not.toContain(TITLE);
    expect(JSON.stringify(warnLog.mock.calls)).toContain('req-1');
  });

  it('hides an unknown error behind a generic 500', () => {
    const { status, body } = run(new Error(`boom: ${TITLE}`));
    expect(status).toBe(500);
    expect(body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Internal server error',
      requestId: 'req-1',
    });
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(TITLE);
  });

  it('answers 500 for a thrown value that is not an Error', () => {
    const { status, body } = run('a plain string');
    expect(status).toBe(500);
    expect(httpErrorSchema.parse(body)).toEqual(body);
  });

  it('logs the codes of a database error but never its title', () => {
    const cause = Object.assign(
      new Error(`value too long for type character varying(255): ${TITLE}`),
      {
        code: '22001',
      },
    );
    const error = new FakeDrizzleQueryError(
      'insert into "todos" ("title") values ($1)',
      [TITLE],
      cause,
    );
    const { status } = run(error);
    expect(status).toBe(500);
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain(TITLE);
    expect(logged).toContain('22001');
    expect(logged).toContain('DrizzleQueryError');
    expect(logged).toContain('req-1');
    expect(logged).toContain('/v1/todos');
  });

  it('ends the response when the headers are already sent', () => {
    const res = {
      headersSent: true,
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      end: vi.fn(),
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ id: 'req-1', method: 'GET', url: '/v1/todos' }),
        getResponse: () => res,
      }),
    } as unknown as ArgumentsHost;
    new HttpExceptionFilter().catch(new Error('stream failed'), host);
    expect(res.end).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});
