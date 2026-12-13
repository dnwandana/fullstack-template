import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { genReqId, REQUEST_ID_PATTERN } from './request-id.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function call(header: string | string[] | undefined) {
  const req = {
    headers: header === undefined ? {} : { 'x-request-id': header },
  } as IncomingMessage;
  const setHeader = vi.fn();
  const id = genReqId(req, { setHeader } as unknown as ServerResponse);
  return { id, setHeader };
}

describe('REQUEST_ID_PATTERN', () => {
  it('is the pattern of the spec', () => {
    expect(REQUEST_ID_PATTERN.source).toBe('^[\\w.-]{1,128}$');
  });
});

describe('genReqId', () => {
  it.each([
    ['a short id', 'abc-123'],
    ['exactly 128 characters', 'a'.repeat(128)],
    ['dots and underscores', 'A1_b.c-D'],
    ['the 32 hex characters of nginx', '0f3a9c2b7e614d58a1b2c3d4e5f60718'],
  ])('echoes a valid incoming id: %s', (_name, value) => {
    const { id, setHeader } = call(value);
    expect(id).toBe(value);
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', value);
  });

  it.each([
    ['over 128 characters', 'a'.repeat(129)],
    ['a space', 'abc def'],
    ['a newline', 'abc\ndef'],
    ['a trailing newline', 'abc\n'],
    ['a header injection', 'abc\r\nSet-Cookie: x=1'],
    ['a comma list from repeated headers', 'abc, def'],
    ['an empty string', ''],
    ['an array', ['abc', 'def']],
  ])('replaces a hostile incoming id: %s', (_name, value) => {
    const { id, setHeader } = call(value);
    expect(id).toMatch(UUID);
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', id);
  });

  it('makes a new UUID when the header is missing', () => {
    const first = call(undefined).id;
    const second = call(undefined).id;
    expect(first).toMatch(UUID);
    expect(second).not.toBe(first);
  });
});
