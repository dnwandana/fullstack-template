import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { isEntryModule } from './common/entry.js';
import { applyVersioning, buildOpenApiConfig } from './configure-app.js';

// The env schema requires these. Preview mode opens no connection, so placeholders are enough.
const PLACEHOLDER_ENV = {
  DATABASE_URL: 'postgres://openapi:openapi@localhost:5432/openapi',
  REDIS_URL: 'redis://localhost:6379/0',
  CORS_ALLOWED_ORIGINS: 'http://localhost:8080',
} as const;

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value === 'object' && value !== null) {
    const source = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(source)
        .sort()
        .map((key) => [key, sortKeys(source[key])]),
    );
  }
  return value;
}

export async function buildOpenApiDocument(): Promise<OpenAPIObject> {
  for (const [key, value] of Object.entries(PLACEHOLDER_ENV)) {
    process.env[key] ??= value;
  }
  // The import comes after the placeholders, because configModule() validates process.env on load.
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create(AppModule, {
    preview: true,
    logger: false,
    abortOnError: false,
  });
  applyVersioning(app);
  const document = SwaggerModule.createDocument(app, buildOpenApiConfig());
  await app.close();
  return document;
}

export function serializeDocument(doc: OpenAPIObject): string {
  return `${JSON.stringify(sortKeys(doc), null, 2)}\n`;
}

if (isEntryModule(import.meta.url)) {
  const document = await buildOpenApiDocument();
  // dist/openapi.js writes to apps/api/openapi.json.
  writeFileSync(
    fileURLToPath(new URL('../openapi.json', import.meta.url)),
    serializeDocument(document),
  );
}
