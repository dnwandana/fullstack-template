import { describe, expect, it } from 'vitest';
import { errorCodes } from './error-codes.js';

const TITLE = 'my secret title';

describe('errorCodes', () => {
  it('returns the code of the error and the code of its cause', () => {
    const cause = Object.assign(
      new Error(`value too long for type character varying(255): ${TITLE}`),
      { code: '22001' },
    );
    const error = Object.assign(new Error('Failed query', { cause }), {
      code: 'E_QUERY',
    });
    expect(errorCodes(error)).toEqual({
      errorCode: 'E_QUERY',
      causeCode: '22001',
    });
  });

  it('returns only the codes, never the message', () => {
    const cause = Object.assign(new Error(TITLE), { code: '22001' });
    const error = new Error(`Failed query: ${TITLE}`, { cause });
    expect(JSON.stringify(errorCodes(error))).not.toContain(TITLE);
  });

  it('returns no codes for a plain error', () => {
    expect(errorCodes(new Error('boom'))).toEqual({
      errorCode: undefined,
      causeCode: undefined,
    });
  });

  it('ignores a code that is not a string', () => {
    const error = Object.assign(new Error('boom', { cause: { code: 7 } }), {
      code: 42,
    });
    expect(errorCodes(error)).toEqual({
      errorCode: undefined,
      causeCode: undefined,
    });
  });

  it('reads the cause only from an Error', () => {
    expect(
      errorCodes({ code: 'ECONNREFUSED', cause: { code: '22001' } }),
    ).toEqual({ errorCode: 'ECONNREFUSED', causeCode: undefined });
  });

  it.each([undefined, null, 'a plain string', 42])(
    'returns no codes for %j',
    (value) => {
      expect(errorCodes(value)).toEqual({
        errorCode: undefined,
        causeCode: undefined,
      });
    },
  );
});
