import type { OpenAPIObject } from '@nestjs/swagger';
import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument, serializeDocument } from './openapi.js';

describe('buildOpenApiDocument', () => {
  it('builds the document without datastores', async () => {
    const doc = await buildOpenApiDocument();
    const paths = Object.keys(doc.paths);

    expect(doc.info.title).toBe('Starter API');
    expect(paths).toEqual(
      expect.arrayContaining([
        '/health',
        '/ready',
        '/v1/todos',
        '/v1/todos/{id}',
      ]),
    );
    for (const path of paths) {
      expect(path).toMatch(/^\/(health|ready)$|^\/v1\//);
    }
    expect(doc.components?.schemas).toHaveProperty('Todo');
  }, 20_000);
});

describe('serializeDocument', () => {
  it('sorts keys at every depth, keeps array order, and ends with a newline', () => {
    const doc = {
      paths: {},
      openapi: '3.0.0',
      info: { version: '1.0', title: 'x' },
      tags: [{ name: 'b' }, { name: 'a' }],
    } as unknown as OpenAPIObject;

    expect(serializeDocument(doc)).toBe(
      '{\n' +
        '  "info": {\n' +
        '    "title": "x",\n' +
        '    "version": "1.0"\n' +
        '  },\n' +
        '  "openapi": "3.0.0",\n' +
        '  "paths": {},\n' +
        '  "tags": [\n' +
        '    {\n' +
        '      "name": "b"\n' +
        '    },\n' +
        '    {\n' +
        '      "name": "a"\n' +
        '    }\n' +
        '  ]\n' +
        '}\n',
    );
  });
});
