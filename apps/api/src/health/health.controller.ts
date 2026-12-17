import { Controller, Get, Req, Res, VERSION_NEUTRAL } from '@nestjs/common';
import { HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  DbHealthIndicator,
  RedisHealthIndicator,
} from './health.indicators.js';

const probeStatus = z.enum(['up', 'down']);

export const readyBodySchema = z.object({
  status: z.enum(['ok', 'error']),
  details: z.object({
    db: z.object({ status: probeStatus }),
    redis: z.object({ status: z.enum(['up', 'down', 'disabled']) }),
  }),
  requestId: z.string(),
});

export type ReadyBody = z.infer<typeof readyBodySchema>;

// A failed or timed-out check can reject or resolve as "down". Both become "down",
// and the error text stays out of the body, so no host name or credential reaches a client.
async function probe(
  key: 'db' | 'redis',
  check: () => Promise<{
    details: Record<string, { status: string } | undefined>;
  }>,
): Promise<'up' | 'down'> {
  try {
    const result = await check();
    return result.details[key]?.status === 'up' ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

// The image healthcheck, the compose `worker` healthcheck, and nginx call /health.
// /health and /ready have no version and no rate limit, so a probe never gets a 429.
@Controller({ version: VERSION_NEUTRAL })
@SkipThrottle()
export class HealthController {
  // Keep HealthCheckService. It writes the only log line for a failed /ready, and it
  // answers 503 after beforeApplicationShutdown, for an orchestrator or a grace timeout.
  constructor(
    private readonly health_: HealthCheckService,
    private readonly db: DbHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  // Liveness touches no dependency, because a restart does not repair a database.
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }

  // The controller writes the body itself, and not through the exception filter,
  // so that the 503 keeps the ReadyBody shape and holds no error text.
  @Get('ready')
  async ready(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ReadyBody> {
    // Terminus keeps only up, degraded, and down. The controller writes
    // "disabled" itself, so an off queue does not become "down".
    const [db, redis] = await Promise.all([
      probe('db', () => this.health_.check([() => this.db.isHealthy('db')])),
      this.redis.enabled
        ? probe('redis', () =>
            this.health_.check([() => this.redis.isHealthy('redis')]),
          )
        : Promise.resolve('disabled' as const),
    ]);
    const ok = db === 'up' && (redis === 'up' || redis === 'disabled');
    res.status(ok ? 200 : 503);
    return {
      status: ok ? 'ok' : 'error',
      details: { db: { status: db }, redis: { status: redis } },
      requestId: req.id as string,
    };
  }
}
