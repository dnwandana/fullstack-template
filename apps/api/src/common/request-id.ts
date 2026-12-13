import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const REQUEST_ID_PATTERN: RegExp = /^[\w.-]{1,128}$/;

/**
 * Returns the request id and sets the `X-Request-Id` response header.
 * The id goes into log lines and a response header, so the function accepts only a short value with safe characters.
 */
export function genReqId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
      ? incoming
      : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}
