import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  BadRequestException,
  type INestApplication,
  PayloadTooLargeException,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger, PARAMS_PROVIDER_TOKEN, type Params } from 'nestjs-pino';
import { type Options, pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';

const DOCS_CSP = {
  useDefaults: false,
  directives: {
    defaultSrc: ["'none'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
  },
};

export function applyVersioning(app: INestApplication): void {
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
}

export function buildOpenApiConfig(): Omit<OpenAPIObject, 'paths'> {
  return new DocumentBuilder()
    .setTitle('Starter API')
    .setVersion('1.0')
    .build();
}

// Nest turns a body-parser SyntaxError into BadRequestException(err.message), and that
// message quotes the raw body. This function owns the body-parser errors. It gives each one
// a fixed message and writes one warn line. The line has no body, because the body can hold a title.
export function hideBodyParserDetails(
  err: unknown,
  req: IncomingMessage,
  _res: ServerResponse,
  next: (err?: unknown) => void,
): void {
  const type =
    typeof err === 'object' && err !== null
      ? (err as { type?: unknown }).type
      : undefined;
  if (type === 'entity.parse.failed' || type === 'entity.too.large') {
    const path = (req.url ?? '').split('?')[0];
    req.log.warn(
      { errorType: type, method: req.method, path },
      'Request body rejected',
    );
    // Nest maps an http-errors 413 to an HttpException with its own message. The filter
    // then answers with the status text "Payload Too Large", not "Payload too large".
    next(
      type === 'entity.parse.failed'
        ? new BadRequestException('Malformed JSON body')
        : new PayloadTooLargeException('Payload too large'),
    );
    return;
  }
  next(err);
}

export function configureApp(app: NestExpressApplication): void {
  app.useLogger(app.get(Logger));

  // pino-http runs first, so the body parser errors (413, malformed JSON) already carry
  // req.id and the X-Request-Id header. AppModule sets useExisting: true, so nestjs-pino
  // mounts no second pino-http and only binds the req.log that this one creates.
  const { pinoHttp: options } = app.get<Params>(PARAMS_PROVIDER_TOKEN);
  app.use(pinoHttp(options as Options));

  // The API trusts exactly one proxy hop (the edge or the local nginx).
  // A CDN in front of the edge changes this value.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // useDefaults: false, or helmet adds its own directives beside default-src.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"] },
      },
    }),
  );

  const config = app.get<ConfigService, ConfigService<Env, true>>(
    ConfigService,
  );
  app.enableCors({
    origin: config.get('CORS_ALLOWED_ORIGINS', { infer: true }),
    // A new route verb must go into this list, or the browser preflight refuses it.
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    credentials: false,
  });

  // The body parser comes after pino-http, helmet, and CORS, so a 413 keeps the
  // request id, the security headers, and the CORS headers.
  app.useBodyParser('json', { limit: '100kb' });
  app.use(hideBodyParserDetails);

  applyVersioning(app);
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    // Swagger UI needs scripts, styles, and images from 'self'. Only /docs gets this CSP.
    app.use('/docs', helmet({ contentSecurityPolicy: DOCS_CSP }));
    SwaggerModule.setup('docs', app, () =>
      SwaggerModule.createDocument(app, buildOpenApiConfig()),
    );
  }
}
