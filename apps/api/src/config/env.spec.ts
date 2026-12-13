import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { configModule, envSchema, validateEnv, type Env } from './env.js';

const required = {
  DATABASE_URL:
    'postgresql://pg_user:pg_password@localhost:5432/fullstack_template',
  REDIS_URL: 'redis://localhost:6379/0',
  CORS_ALLOWED_ORIGINS: 'http://localhost:8080',
};

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected a throw');
}

describe('validateEnv', () => {
  it('applies the defaults', () => {
    expect(validateEnv(required)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      WORKER_PORT: 3001,
      DATABASE_URL: required.DATABASE_URL,
      REDIS_URL: required.REDIS_URL,
      LOG_LEVEL: 'info',
      CORS_ALLOWED_ORIGINS: ['http://localhost:8080'],
      RATE_LIMIT_MAX: 100,
      SWAGGER_ENABLED: false,
    } satisfies Env);
  });

  it('drops the variables that the schema does not name', () => {
    expect(validateEnv({ ...required, PATH: '/usr/bin' })).not.toHaveProperty(
      'PATH',
    );
  });

  it('splits CORS_ALLOWED_ORIGINS on commas and trims each origin', () => {
    const env = validateEnv({
      ...required,
      CORS_ALLOWED_ORIGINS: ' http://localhost:8080 , https://app.example.com ',
    });
    expect(env.CORS_ALLOWED_ORIGINS).toEqual([
      'http://localhost:8080',
      'https://app.example.com',
    ]);
  });

  it('refuses an origin with a path', () => {
    expect(() =>
      validateEnv({
        ...required,
        CORS_ALLOWED_ORIGINS: 'http://localhost:8080/',
      }),
    ).toThrow('CORS_ALLOWED_ORIGINS');
  });

  it('reads SWAGGER_ENABLED as a boolean', () => {
    expect(
      validateEnv({ ...required, SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED,
    ).toBe(true);
    expect(
      validateEnv({ ...required, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED,
    ).toBe(false);
    expect(() => validateEnv({ ...required, SWAGGER_ENABLED: 'yes' })).toThrow(
      'SWAGGER_ENABLED',
    );
  });

  it('reads the numbers from strings', () => {
    const env = validateEnv({
      ...required,
      PORT: '8080',
      WORKER_PORT: '8081',
      RATE_LIMIT_MAX: '5',
    });
    expect([env.PORT, env.WORKER_PORT, env.RATE_LIMIT_MAX]).toEqual([
      8080, 8081, 5,
    ]);
    expect(() => validateEnv({ ...required, RATE_LIMIT_MAX: '0' })).toThrow(
      'RATE_LIMIT_MAX',
    );
    expect(() => validateEnv({ ...required, PORT: 'abc' })).toThrow('PORT');
  });

  it.each(['DATABASE_URL', 'REDIS_URL', 'CORS_ALLOWED_ORIGINS'])(
    'requires %s',
    (key) => {
      const env = Object.fromEntries(
        Object.entries(required).filter(([name]) => name !== key),
      );
      expect(() => validateEnv(env)).toThrow(key);
    },
  );

  it('accepts TLS URLs for managed datastores', () => {
    const env = validateEnv({
      ...required,
      DATABASE_URL:
        'postgres://app:pw@db.example.com:5432/app?sslmode=verify-full',
      REDIS_URL: 'rediss://default:pw@cache.example.com:6380',
    });
    expect(env.REDIS_URL).toBe('rediss://default:pw@cache.example.com:6380');
  });

  it('names a wrong URL but never repeats its value', () => {
    const message = messageOf(() =>
      validateEnv({
        ...required,
        DATABASE_URL: 'mysql://root:s3cret-pw@db/app',
      }),
    );
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('s3cret-pw');
  });

  it('refuses an unknown LOG_LEVEL', () => {
    expect(() => validateEnv({ ...required, LOG_LEVEL: 'verbose' })).toThrow(
      'LOG_LEVEL',
    );
  });

  it('uses the same rules as envSchema', () => {
    expect(envSchema.safeParse({}).success).toBe(false);
    expect(envSchema.parse(required)).toEqual(validateEnv(required));
  });
});

describe('configModule', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('serves the typed values through ConfigService', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DATABASE_URL', required.DATABASE_URL);
    vi.stubEnv('REDIS_URL', required.REDIS_URL);
    vi.stubEnv(
      'CORS_ALLOWED_ORIGINS',
      'http://localhost:8080,https://app.example.com',
    );
    vi.stubEnv('SWAGGER_ENABLED', 'false');

    const moduleRef = await Test.createTestingModule({
      imports: [configModule()],
    }).compile();
    const config = moduleRef.get<ConfigService<Env, true>>(ConfigService);

    expect(config.get('CORS_ALLOWED_ORIGINS', { infer: true })).toEqual([
      'http://localhost:8080',
      'https://app.example.com',
    ]);
    expect(config.get('SWAGGER_ENABLED', { infer: true })).toBe(false);
    await moduleRef.close();
  });
});

describe('Env', () => {
  it('is the output type of envSchema', () => {
    expectTypeOf<Env>().toEqualTypeOf<{
      NODE_ENV: 'development' | 'production' | 'test';
      PORT: number;
      WORKER_PORT: number;
      DATABASE_URL: string;
      REDIS_URL: string;
      LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug';
      CORS_ALLOWED_ORIGINS: string[];
      RATE_LIMIT_MAX: number;
      SWAGGER_ENABLED: boolean;
    }>();
  });
});
