import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';
import { configureApp } from './configure-app.js';

// bufferLogs holds the boot logs until configureApp installs the pino logger.
// bodyParser: false removes the default json and urlencoded parsers. configureApp mounts the
// JSON parser only, so the API never reads a form body.
const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bufferLogs: true,
  bodyParser: false,
});
configureApp(app);
const config = app.get<ConfigService, ConfigService<Env, true>>(ConfigService);
// app.listen gets no host, so Node listens on IPv4 and IPv6. The healthcheck calls localhost, which is ::1 in the image.
await app.listen(config.get('PORT', { infer: true }));
