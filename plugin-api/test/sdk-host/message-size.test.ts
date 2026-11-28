import { describe, expect, it } from 'vitest';
import { MAX_OPERATION_BYTES, operationBytes } from '../../../src/plugins/message-size';

// The GraphQL middleware closes the app's whole socket on a WebSocket message over this.
const MIDDLEWARE_MAX_MESSAGE_BYTES = 9999999;

describe('plugin host: message size', () => {
  it('leaves room under the middleware limit for the rest of the frame of an operation at the limit', () => {
    const query = 'mutation Write($a: String!) { write(a: $a) }';
    const variables = { a: 'x'.repeat(MAX_OPERATION_BYTES - operationBytes(query, { a: '' })) };
    expect(operationBytes(query, variables)).toBe(MAX_OPERATION_BYTES);
    const frame = JSON.stringify({
      id: '00000000-0000-0000-0000-000000000000',
      type: 'subscribe',
      payload: { query, operationName: 'Write', variables, extensions: {} },
    });
    expect(frame.length).toBeLessThan(MIDDLEWARE_MAX_MESSAGE_BYTES);
  });

  it('counts the query and the variables as the JSON frame holds them, in UTF-8 bytes', () => {
    const base = operationBytes('m', { a: 'x' });
    expect(base).toBe(JSON.stringify({ query: 'm', variables: { a: 'x' } }).length);
    expect(operationBytes('m', { a: '\u00e9' })).toBe(base + 1);
    expect(operationBytes('m', { a: '\u20ac' })).toBe(base + 2);
    expect(operationBytes('m', { a: '\ud83d\ude00' })).toBe(base + 3);
    expect(operationBytes('"', { a: 'x' })).toBe(base + 1);
    expect(operationBytes('\n', { a: 'x' })).toBe(base + 1);
  });
});
