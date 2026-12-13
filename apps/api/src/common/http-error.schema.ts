import { z } from 'zod';

/** Describes the body of every 4xx and 5xx answer, except the `/ready` 503. */
export const httpErrorSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.union([z.string(), z.array(z.string())]),
  requestId: z.string(),
});

export type HttpErrorBody = z.infer<typeof httpErrorSchema>;
