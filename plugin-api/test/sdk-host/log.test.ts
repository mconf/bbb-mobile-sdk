import { describe, expect, it } from 'vitest';
import { errorInfo } from '../../../src/plugins/log';

describe('plugin host: errorInfo', () => {
  it('names an Error by its name and message', () => {
    expect(errorInfo(new TypeError('bad'))).toEqual({ errorName: 'TypeError', errorMessage: 'bad' });
  });

  it('gives the type and string form of a thrown value that is not an Error', () => {
    expect(errorInfo('oops')).toEqual({ errorName: 'string', errorMessage: 'oops' });
    expect(errorInfo(5)).toEqual({ errorName: 'number', errorMessage: '5' });
  });

  it('never throws, even for a value with no string form or an Error whose message throws', () => {
    expect(errorInfo(Object.create(null))).toEqual({ errorName: 'object', errorMessage: 'object' });
    const error = new Error('x');
    Object.defineProperty(error, 'message', { get: () => { throw new Error('no'); } });
    expect(errorInfo(error)).toEqual({ errorName: 'Error', errorMessage: 'object' });
  });
});
