import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { errorCodes } from './error-codes.js';
import type { HttpErrorBody } from './http-error.schema.js';

type ErrorResponse = {
  status: number;
  message: string | string[];
};

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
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

    const { status, message } = describeException(exception);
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
        ...errorCodes(exception),
        stack: stackFrames(exception),
      });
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
