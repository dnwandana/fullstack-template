import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DynamicModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule, type Params } from 'nestjs-pino';
import type { Env } from '../config/env.js';
import { genReqId } from './request-id.js';

/** Returns the nestjs-pino parameters that the API and the worker share. */
export function buildLoggerParams(
  env: Pick<Env, 'NODE_ENV' | 'LOG_LEVEL'>,
): Params {
  return {
    pinoHttp: {
      level: env.LOG_LEVEL,
      genReqId,
      quietReqLogger: true,
      customAttributeKeys: { reqId: 'requestId' },
      // No IP, no user agent, no referer, no headers, and no body (decision R2).
      serializers: {
        req: (req: IncomingMessage & { id?: unknown }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: ServerResponse) => ({ statusCode: res.statusCode }),
      },
      // This protects a log call that adds headers later.
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie'],
        remove: true,
      },
      transport:
        env.NODE_ENV === 'production'
          ? undefined
          : { target: 'pino-pretty', options: { singleLine: true } },
    },
  };
}

/**
 * Returns the nestjs-pino module for the API and the worker.
 * The API passes `true`, because `configureApp` mounts pino-http ahead of the body parser and nestjs-pino reuses its `req.log`.
 * The worker passes `false`, because the worker has no `configureApp`.
 */
export function loggerModule(options: {
  reuseHttpLogger: boolean;
}): DynamicModule {
  return LoggerModule.forRootAsync({
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) => ({
      ...buildLoggerParams({
        NODE_ENV: config.get('NODE_ENV', { infer: true }),
        LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
      }),
      ...(options.reuseHttpLogger ? { useExisting: true as const } : {}),
    }),
  });
}
