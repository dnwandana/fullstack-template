import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { isEntryModule } from './entry.js';

const dir = mkdtempSync(join(tmpdir(), 'entry-spec-'));
const file = join(dir, 'main.js');
const link = join(dir, 'link.js');
writeFileSync(file, '');
symlinkSync(file, link);
const moduleUrl = pathToFileURL(file).href;

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('isEntryModule', () => {
  it('is true when Node runs the file itself', () => {
    expect(isEntryModule(moduleUrl, file)).toBe(true);
  });

  it('is true when Node runs the file through a symlink', () => {
    expect(isEntryModule(moduleUrl, link)).toBe(true);
  });

  it('is false for another entry file', () => {
    expect(isEntryModule(moduleUrl, join(dir, 'other.js'))).toBe(false);
  });

  it('is false when there is no entry file', () => {
    expect(isEntryModule(moduleUrl, undefined)).toBe(false);
  });
});
