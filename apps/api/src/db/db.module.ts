import { ConfigService } from '@nestjs/config';
import type { DynamicModule } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PoolConfig } from 'pg';
import type { Env } from '../config/env.js';
import { dbSchema } from './schema.js';

export type Database = NodePgDatabase<typeof dbSchema>;

export function buildPoolConfig(databaseUrl: string): PoolConfig {
  return {
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  };
}

export const DbModule: DynamicModule = DrizzleModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>) => ({
    drizzle,
    connection: buildPoolConfig(config.get('DATABASE_URL', { infer: true })),
    schema: dbSchema,
  }),
});
