import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOST_API_VERSION, type MobilePluginHost } from '@mconf/bbb-mobile-plugin-api';
import { createPluginCurrentUserState } from '../../../src/plugins/current-user';
import { createPluginRegistry } from '../../../src/plugins/registry';
import type { HostLog } from '../../../src/plugins/log';

const ROW = { userId: 'w_1', extId: 'ext-1', name: 'Ana', role: 'VIEWER', presenter: false, isModerator: false };
// The app's hook result (useDeduplicatedSubscription): data and error are null when unset.
const delivered = (rows: unknown[], error: unknown = null) => ({ data: { user_current: rows }, loading: false, error });
const PENDING = { data: null, loading: true, error: null };

const setup = () => {
  const state = createPluginCurrentUserState();
  const log: HostLog = () => {};
  const hosts: MobilePluginHost[] = [];
  createPluginRegistry([{ name: 'PluginA', requiredHostApi: HOST_API_VERSION, create: (h: MobilePluginHost) => { hosts.push(h); return {}; } }], {
    isBreakout: false, log, useCurrentUser: state.useCurrentUser,
  });
  const view = renderHook(() => hosts[0].useCurrentUser());
  return { state, view };
};

describe('plugin host: current user', () => {
  it('is loading until the row arrives, then gives the five contract fields', () => {
    const { state, view } = setup();
    expect(view.result.current).toEqual({ loading: true });
    act(() => state.set(PENDING));
    expect(view.result.current).toEqual({ loading: true });
    act(() => state.set(delivered([{ ...ROW, authToken: 'secret', __typename: 'user_current' }])));
    expect(view.result.current).toEqual({
      loading: false,
      data: { userId: 'w_1', extId: 'ext-1', name: 'Ana', role: 'VIEWER', presenter: false },
    });
    expect(Object.isFrozen(view.result.current.data)).toBe(true);
  });

  it('never goes back to loading once it delivered', () => {
    const { state, view } = setup();
    act(() => state.set(delivered([ROW])));
    const before = view.result.current;
    act(() => state.set(PENDING));
    expect(view.result.current).toBe(before);
  });

  it('keeps the same object while the five fields are equal, and a new one when any changes', () => {
    const { state, view } = setup();
    act(() => state.set(delivered([ROW])));
    const before = view.result.current;
    act(() => state.set(delivered([{ ...ROW, isModerator: true }])));
    expect(view.result.current).toBe(before);
    const changes = [{ userId: 'w_2' }, { extId: 'ext-2' }, { name: 'Bia' }, { role: 'MODERATOR' }, { presenter: true }];
    changes.forEach((change) => {
      act(() => state.set(delivered([ROW])));
      const base = view.result.current;
      act(() => state.set(delivered([{ ...ROW, ...change }])));
      expect(view.result.current).not.toBe(base);
      expect(view.result.current.data).toMatchObject(change);
    });
  });

  it('turns a presenter that is not true into false', () => {
    const { state, view } = setup();
    act(() => state.set(delivered([{ ...ROW, presenter: null }])));
    expect(view.result.current.data?.presenter).toBe(false);
  });

  it('keeps the last data with the error after a failed read, and gives no error key for null', () => {
    const { state, view } = setup();
    act(() => state.set(delivered([ROW])));
    expect('error' in view.result.current).toBe(false);
    const before = view.result.current.data;
    const failure = new Error('socket closed');
    act(() => state.set(delivered([ROW], failure)));
    expect(view.result.current).toEqual({ loading: false, data: before, error: failure });
    expect(view.result.current.data).toBe(before);
    act(() => state.set(delivered([ROW])));
    expect(view.result.current).toEqual({ loading: false, data: before });
    expect(view.result.current.data).toBe(before);
  });

  it('gives an error with no data when the read fails before any row, and drops the error once rows come again', () => {
    const { state, view } = setup();
    const failure = new Error('validation-failed');
    act(() => state.set({ data: null, loading: false, error: failure }));
    expect(view.result.current).toEqual({ loading: false, error: failure });
    act(() => state.set(delivered([ROW])));
    expect(view.result.current).toEqual({
      loading: false,
      data: { userId: 'w_1', extId: 'ext-1', name: 'Ana', role: 'VIEWER', presenter: false },
    });
    expect('error' in view.result.current).toBe(false);
  });

  it('gives no data, not loading, for an empty or malformed row', () => {
    const { state, view } = setup();
    act(() => state.set(delivered([])));
    expect(view.result.current).toEqual({ loading: false });
    act(() => state.set(delivered([{ ...ROW, name: null }])));
    expect(view.result.current).toEqual({ loading: false });
    act(() => state.set({ data: { other: [] }, loading: false, error: null }));
    expect(view.result.current).toEqual({ loading: false });
  });

  it('gives a part that mounts later the current user on its first render', () => {
    const state = createPluginCurrentUserState();
    state.set(delivered([ROW]));
    const seen: unknown[] = [];
    renderHook(() => { const result = state.useCurrentUser(); seen.push(result); return result; });
    expect(seen[0]).toMatchObject({ loading: false, data: { name: 'Ana' } });
  });
});
