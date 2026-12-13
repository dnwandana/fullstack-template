import { ConfigModule } from '@nestjs/config';
import type { DynamicModule } from '@nestjs/common';
import { z } from 'zod';

export type Env = {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  WORKER_PORT: number;
  DATABASE_URL: string;
  REDIS_URL: string;
  LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug';
  CORS_ALLOWED_ORIGINS: string[];
  RATE_LIMIT_MAX: number;
  SWAGGER_ENABLED: boolean;
};

const port = z.coerce.number().int().min(1).max(65535);

// The browser sends the Origin header with no path, so an entry with a path never matches.
const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => new URL(value).origin === value, {
    message:
      'Must be an origin with no path, for example https://app.example.com',
  });

export const envSchema: z.ZodType<Env> = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: port.default(3000),
  WORKER_PORT: port.default(3001),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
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
});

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
