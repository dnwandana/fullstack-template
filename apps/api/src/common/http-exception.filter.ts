import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { HttpErrorBody } from './http-error.schema.js';

type ErrorResponse = {
  status: number;
  message: string | string[];
  /** Set for an error from Express middleware, such as body-parser. */
  middlewareType?: string;
};

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function middlewareStatus(exception: unknown): number | undefined {
  if (typeof exception !== 'object' || exception === null) return undefined;
  const { status, statusCode } = exception as {
    status?: unknown;
    statusCode?: unknown;
  };
  const value = typeof status === 'number' ? status : statusCode;
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 400 &&
    value < 500
    ? value
    : undefined;
}

function describeException(exception: unknown): ErrorResponse {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status === 500) return { status, message: 'Internal server error' };
    if (status === 429) return { status, message: 'Too many requests' };
    const body = exception.getResponse();
    const message =
      typeof body === 'object' && body !== null
        ? (body as { message?: unknown }).message
        : undefined;
    if (typeof message === 'string' || isStringArray(message))
      return { status, message };
    return { status, message: STATUS_CODES[status] ?? 'Error' };
  }

  const status = middlewareStatus(exception);
  if (status !== undefined) {
    const type = (exception as { type?: unknown }).type;
    const middlewareType = typeof type === 'string' ? type : undefined;
    if (middlewareType === 'entity.parse.failed')
      return { status, message: 'Malformed JSON body', middlewareType };
    if (status === 413)
      return { status, message: 'Payload too large', middlewareType };
    return { status, message: STATUS_CODES[status] ?? 'Error', middlewareType };
  }

  return { status: 500, message: 'Internal server error' };
}

function stackFrames(exception: unknown): string[] {
  if (!(exception instanceof Error) || typeof exception.stack !== 'string')
    return [];
  return exception.stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '));
}

function causeCode(exception: unknown): string | undefined {
  if (!(exception instanceof Error)) return undefined;
  const cause = exception.cause;
  if (typeof cause !== 'object' || cause === null) return undefined;
  const code = (cause as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<{
      id?: unknown;
      method: string;
      originalUrl?: string;
      url: string;
    }>();
    const res = http.getResponse<{
      headersSent: boolean;
      status(code: number): { json(body: unknown): unknown };
      end(): unknown;
    }>();

    const { status, message, middlewareType } = describeException(exception);
    const isMiddleware =
      !(exception instanceof HttpException) &&
      middlewareStatus(exception) !== undefined;
    const requestId = typeof req.id === 'string' ? req.id : '';

    // The log holds no message, params, or body, because they can hold a title.
    const entry: Record<string, unknown> = {
      requestId,
      method: req.method,
      path: (req.originalUrl ?? req.url).split('?')[0],
      status,
      errorName: exception instanceof Error ? exception.name : typeof exception,
    };
    if (status >= 500) {
      this.logger.error({
        ...entry,
        ...codes(exception),
        stack: stackFrames(exception),
      });
    } else if (isMiddleware) {
      this.logger.warn({ ...entry, errorType: middlewareType });
    }

    // A partial response cannot get an error body. End it, so that the connection does not stay open.
    if (res.headersSent) {
      res.end();
      return;
    }

    const body: HttpErrorBody = {
      statusCode: status,
      error: STATUS_CODES[status] ?? 'Error',
      message,
      requestId,
    };
    res.status(status).json(body);
  }
}

function codes(exception: unknown): { errorCode?: string; causeCode?: string } {
  const code =
    typeof exception === 'object' && exception !== null
      ? (exception as { code?: unknown }).code
      : undefined;
  return {
    errorCode: typeof code === 'string' ? code : undefined,
    causeCode: causeCode(exception),
  };
}
