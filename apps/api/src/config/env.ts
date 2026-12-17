import { ConfigModule } from '@nestjs/config';
import type { DynamicModule } from '@nestjs/common';
import { z } from 'zod';
import { dialectOf, sqlitePathError, type Dialect } from '../db/dialect.js';

const port = z.coerce.number().int().min(1).max(65535);

// The browser sends the Origin header with no path, so an entry with a path never matches.
const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => new URL(value).origin === value, {
    message:
      'Must be an origin with no path, for example https://app.example.com',
  });

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ });

// Each message is fixed text, because the value can hold a password.
const databaseUrl = z.string().superRefine((value, ctx) => {
  let dialect: Dialect;
  try {
    dialect = dialectOf(value);
  } catch {
    ctx.addIssue({
      code: 'custom',
      message: 'Use postgres://, postgresql://, or file:<path>.',
    });
    return;
  }
  const error =
    dialect === 'sqlite'
      ? sqlitePathError(value)
      : postgresUrl.safeParse(value).success
        ? undefined
        : 'Must be a valid postgres:// or postgresql:// URL.';
  if (error !== undefined) {
    ctx.addIssue({ code: 'custom', message: error });
  }
});

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: port.default(3000),
    WORKER_PORT: port.default(3001),
    DATABASE_URL: databaseUrl,
    // Compose writes an empty value for "REDIS_URL=", so the empty value means unset.
    REDIS_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url({ protocol: /^rediss?$/ }).optional(),
    ),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug'])
      .default('info'),
    CORS_ALLOWED_ORIGINS: z
      .string()
      .transform((value) =>
        value
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0),
      )
      .pipe(z.array(origin).min(1)),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(100),
    // z.coerce.boolean() reads "false" as true, so the schema takes the two words only.
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    // An unset value means on.
    QUEUE_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
  })
  .superRefine((env, ctx) => {
    if (env.QUEUE_ENABLED && env.REDIS_URL === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message:
          'REDIS_URL is required when QUEUE_ENABLED is true. Set REDIS_URL, or set QUEUE_ENABLED=false.',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    // prettifyError names each variable and rule, never the value: a URL can hold a password.
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}\nCorrect apps/api/.env or the process environment, then start again.`,
    );
  }
  return result.data;
}

export function configModule(): Promise<DynamicModule> {
  return ConfigModule.forRoot({
    isGlobal: true,
    validate: validateEnv,
    // e2e tests read .env.test only, so the dev database in .env never fills a gap.
    ignoreEnvFile: process.env.NODE_ENV === 'test',
  });
}
