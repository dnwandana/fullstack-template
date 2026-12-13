/**
 * Returns the string codes of an error and of its cause, never the message, because a message can hold user text.
 */
export function errorCodes(exception: unknown): {
  errorCode?: string;
  causeCode?: string;
} {
  const code =
    typeof exception === 'object' && exception !== null
      ? (exception as { code?: unknown }).code
      : undefined;
  return {
    errorCode: typeof code === 'string' ? code : undefined,
    causeCode: causeCode(exception),
  };
}

function causeCode(exception: unknown): string | undefined {
  if (!(exception instanceof Error)) return undefined;
  const cause = exception.cause;
  if (typeof cause !== 'object' || cause === null) return undefined;
  const code = (cause as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}
