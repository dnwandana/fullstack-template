import { z } from 'zod';

export type HttpErrorBody = {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string;
};

/** Describes the body of every 4xx and 5xx answer, except the `/ready` 503. */
export const httpErrorSchema: z.ZodType<HttpErrorBody> = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.union([z.string(), z.array(z.string())]),
  requestId: z.string(),
});
