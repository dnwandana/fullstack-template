import type { FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import { PARAMS_PROVIDER_TOKEN, type Params } from 'nestjs-pino';
import { type Options, pinoHttp } from 'pino-http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { buildLoggerParams, loggerModule } from './logger.js';
import { genReqId, REQUEST_ID_PATTERN } from './request-id.js';

function options(env: Pick<Env, 'NODE_ENV' | 'LOG_LEVEL'>): Options {
  return buildLoggerParams(env).pinoHttp as Options;
}

describe('buildLoggerParams', () => {
  it('uses LOG_LEVEL and the shared genReqId', () => {
    const opts = options({ NODE_ENV: 'production', LOG_LEVEL: 'warn' });
    expect(opts.level).toBe('warn');
    expect(opts.genReqId).toBe(genReqId);
  });

  it('writes plain JSON in production', () => {
    expect(
      options({ NODE_ENV: 'production', LOG_LEVEL: 'info' }).transport,
    ).toBeUndefined();
  });

  it.each(['development', 'test'] as const)(
    'uses pino-pretty when NODE_ENV is %s',
    (NODE_ENV) => {
      expect(options({ NODE_ENV, LOG_LEVEL: 'info' }).transport).toEqual({
        target: 'pino-pretty',
        options: { singleLine: true },
      });
    },
  );

  it('redacts the authorization and cookie headers', () => {
    expect(
      options({ NODE_ENV: 'production', LOG_LEVEL: 'info' }).redact,
    ).toEqual({
      paths: ['req.headers.authorization', 'req.headers.cookie'],
      remove: true,
    });
  });
});

function paramsProvider(reuseHttpLogger: boolean): FactoryProvider<Params> {
  const provider = loggerModule({ reuseHttpLogger }).providers?.find(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      'provide' in item &&
      item.provide === PARAMS_PROVIDER_TOKEN,
  );
  return provider as FactoryProvider<Params>;
}

const config = {
  get: (key: 'NODE_ENV' | 'LOG_LEVEL') =>
    ({ NODE_ENV: 'production', LOG_LEVEL: 'warn' })[key],
};

describe('loggerModule', () => {
  it('reads NODE_ENV and LOG_LEVEL from ConfigService', () => {
    const provider = paramsProvider(false);
    expect(provider.inject).toEqual([ConfigService]);
    const params = provider.useFactory(config) as Params;
    const opts = params.pinoHttp as Options;
    expect(opts.level).toBe('warn');
    expect(opts.transport).toBeUndefined();
    expect(opts.genReqId).toBe(genReqId);
  });

  it('reuses the pino-http of configureApp when reuseHttpLogger is true', () => {
    const params = paramsProvider(true).useFactory(config) as Params;
    expect(params.useExisting).toBe(true);
  });

  it('sets no useExisting key when reuseHttpLogger is false', () => {
    const params = paramsProvider(false).useFactory(config) as Params;
    expect(params).not.toHaveProperty('useExisting');
  });
});

describe('the request log line', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await new Promise<void>((resolve) =>
      server ? server.close(() => resolve()) : resolve(),
    );
    server = undefined;
  });

  async function send(
    headers: Record<string, string>,
  ): Promise<Record<string, unknown>> {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(String(chunk));
        callback();
      },
    });
    const middleware = pinoHttp(
      options({ NODE_ENV: 'production', LOG_LEVEL: 'info' }),
      stream,
    );
    const listening = createServer((req, res) =>
      middleware(req, res, () => res.end('ok')),
    );
    server = listening;
    await new Promise<void>((resolve) =>
      listening.listen(0, '127.0.0.1', resolve),
    );
    const { port } = listening.address() as AddressInfo;
    await fetch(`http://127.0.0.1:${port}/v1/todos?limit=1`, { headers });
    await vi.waitFor(() => expect(lines).toHaveLength(1));
    const line = lines[0] ?? '';
    expect(line).not.toMatch(
      /secret-token|secret-cookie|agent-007|referer\.example|127\.0\.0\.1|remoteAddress/,
    );
    return JSON.parse(line) as Record<string, unknown>;
  }

  it('keeps method, url, id, status and duration only', async () => {
    const entry = await send({
      'X-Request-Id': 'abc-123',
      Authorization: 'Bearer secret-token',
      Cookie: 'sid=secret-cookie',
      'User-Agent': 'agent-007',
      Referer: 'https://referer.example',
    });
    expect(entry.requestId).toBe('abc-123');
    expect(entry.req).toEqual({
      id: 'abc-123',
      method: 'GET',
      url: '/v1/todos?limit=1',
    });
    expect(entry.res).toEqual({ statusCode: 200 });
    expect(entry.responseTime).toEqual(expect.any(Number));
  });

  it('logs a new id in place of a hostile one', async () => {
    const entry = await send({ 'X-Request-Id': 'bad id with spaces' });
    expect(entry.requestId).not.toBe('bad id with spaces');
    expect(entry.requestId).toMatch(REQUEST_ID_PATTERN);
  });
});
