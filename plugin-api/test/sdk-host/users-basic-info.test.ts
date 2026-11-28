import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOST_API_VERSION, type MobilePluginHost } from '@mconf/bbb-mobile-plugin-api';
import { createPluginGraphqlState } from '../../../src/plugins/graphql-state';
import { createCustomSubscriptions } from '../../../src/plugins/custom-subscriptions';
import { USERS_BASIC_INFO_QUERY, usersBasicInfoFrom } from '../../../src/plugins/users-basic-info';
import { createPluginRegistry } from '../../../src/plugins/registry';
import type { HostLog, HostLogRecord } from '../../../src/plugins/log';
import { createFakeTransport } from './fake-transport';

const setup = () => {
  const records: HostLogRecord[] = [];
  const log: HostLog = (_level, record) => { records.push(record); };
  const fake = createFakeTransport();
  const state = createPluginGraphqlState();
  state.setTransport(fake.transport);
  state.setConnected(true);
  const hosts: MobilePluginHost[] = [];
  const definition = (name: string) => ({ name, requiredHostApi: HOST_API_VERSION, create: (h: MobilePluginHost) => { hosts.push(h); return {}; } });
  createPluginRegistry([definition('PluginA'), definition('PluginB')], {
    isBreakout: false, log, graphql: { state, subscriptions: createCustomSubscriptions(state, log) },
  });
  return { fake, records, a: hosts[0], b: hosts[1] };
};
const row = (userId: string, extra: Record<string, unknown> = {}) => ({
  userId, extId: `ext-${userId}`, name: userId, isModerator: false, bot: false, __typename: 'user', ...extra,
});
type Fake = ReturnType<typeof createFakeTransport>;
const serve = (fake: Fake, data: unknown) => act(() => fake.push(USERS_BASIC_INFO_QUERY, undefined, { loading: false, data }));

describe('plugin host: basic user info', () => {
  it('reads every user, bots included, ordered as on the web client, with the contract fields', () => {
    const { fake, a } = setup();
    const view = renderHook(() => a.useUsersBasicInfo());
    expect(view.result.current).toEqual({ loading: true });
    expect(fake.subscribed).toEqual([{ query: USERS_BASIC_INFO_QUERY, variables: undefined }]);
    // The query reads every row the server shows, with the contract's fields.
    expect(USERS_BASIC_INFO_QUERY).toContain('user(order_by: [{ nameSortable: asc }, { userId: asc }]) {');
    expect(USERS_BASIC_INFO_QUERY).not.toContain('where');
    expect(USERS_BASIC_INFO_QUERY).toMatch(/\{ userId extId name isModerator bot \}/);
    serve(fake, { user: [row('w_bot', { bot: true }), row('w_mod', { isModerator: true })] });
    expect(view.result.current).toEqual({
      loading: false,
      data: {
        user: [
          { userId: 'w_bot', extId: 'ext-w_bot', name: 'w_bot', isModerator: false, bot: true },
          { userId: 'w_mod', extId: 'ext-w_mod', name: 'w_mod', isModerator: true, bot: false },
        ],
      },
    });
    expect(Object.isFrozen(view.result.current.data?.user)).toBe(true);
  });

  it('shares one subscription among plugins', () => {
    const { fake, a, b } = setup();
    renderHook(() => a.useUsersBasicInfo());
    renderHook(() => b.useUsersBasicInfo());
    expect(fake.subscriptionCount(USERS_BASIC_INFO_QUERY)).toBe(1);
  });

  it('turns flags that are not true into false, and skips a row whose ids or name are not strings', () => {
    const { fake, a } = setup();
    const view = renderHook(() => a.useUsersBasicInfo());
    serve(fake, { user: [row('w_1', { bot: null, isModerator: 'yes' }), { name: 'nobody' }, row('w_2', { extId: null }), row('w_3', { name: 7 }), null] });
    expect(view.result.current.data?.user).toEqual([
      { userId: 'w_1', extId: 'ext-w_1', name: 'w_1', isModerator: false, bot: false },
    ]);
  });

  it('gives no data, not loading, for a result with no list', () => {
    const { fake, a } = setup();
    const view = renderHook(() => a.useUsersBasicInfo());
    serve(fake, { user: 'none' });
    expect(view.result.current).toEqual({ loading: false });
  });

  it('keeps the last list with the error after a failed read, logged under the host query', () => {
    const { fake, records, a } = setup();
    const view = renderHook(() => a.useUsersBasicInfo());
    serve(fake, { user: [row('w_1')] });
    const before = view.result.current;
    const failure = new Error('validation-failed');
    act(() => fake.push(USERS_BASIC_INFO_QUERY, undefined, { loading: false, error: failure }));
    expect(view.result.current.error).toBe(failure);
    expect(view.result.current.data?.user.map((u) => u.userId)).toEqual(['w_1']);
    expect(view.result.current.data).toBe(before.data);
    const failed = records.filter((r) => r.logCode === 'plugin_host_subscription_failed');
    expect(failed[0].extraInfo).toMatchObject({ operationName: 'PluginHostUsersBasicInfo' });
  });

  it('keeps the list object when only the error changes, and drops the error when a read succeeds', () => {
    const list = { user: [row('w_1')] };
    const first = usersBasicInfoFrom({ loading: false, data: list });
    const errorA = new Error('a');
    const withA = usersBasicInfoFrom({ loading: false, data: list, error: errorA }, first);
    expect(withA).toEqual({ loading: false, data: first.data, error: errorA });
    expect(withA.data).toBe(first.data);
    const withB = usersBasicInfoFrom({ loading: false, data: list, error: new Error('b') }, withA);
    expect(withB.data).toBe(first.data);
    expect(withB).not.toBe(withA);
    expect(usersBasicInfoFrom({ loading: false, data: list, error: errorA }, withA)).toBe(withA);
    const clean = usersBasicInfoFrom({ loading: false, data: list }, withB);
    expect(clean).toEqual({ loading: false, data: first.data });
    expect('error' in clean).toBe(false);
  });

  it('keeps the same result for an equal resend, as after a reconnect, and gives one result to every hook', () => {
    const { fake, a } = setup();
    const view = renderHook(() => a.useUsersBasicInfo());
    const other = renderHook(() => a.useUsersBasicInfo());
    serve(fake, { user: [row('w_1')] });
    const before = view.result.current;
    expect(other.result.current).toBe(before);
    view.rerender();
    expect(view.result.current).toBe(before);
    serve(fake, { user: [row('w_1')] });
    expect(view.result.current).toBe(before);
    serve(fake, { user: [row('w_1', { name: 'renamed' })] });
    expect(view.result.current).not.toBe(before);
    expect(view.result.current.data?.user[0].name).toBe('renamed');
  });

  it('gives a new result when a user joins or leaves, or a row changes', () => {
    const { fake, a } = setup();
    const view = renderHook(() => a.useUsersBasicInfo());
    const base = [row('w_1'), row('w_2')];
    const changes = [
      [...base, row('w_3')],
      [row('w_1')],
      [row('w_2'), row('w_1')],
      [row('w_1'), { ...row('w_2'), userId: 'w_9' }],
      [row('w_1'), row('w_2', { extId: 'ext-other' })],
      [row('w_1'), row('w_2', { isModerator: true })],
      [row('w_1'), row('w_2', { bot: true })],
    ];
    changes.forEach((user) => {
      serve(fake, { user: base });
      const before = view.result.current;
      serve(fake, { user });
      expect(view.result.current).not.toBe(before);
      expect(view.result.current.data?.user).toEqual(user.map(({ __typename, ...u }) => u));
    });
  });

  it('gives the error with no data when the first read fails', () => {
    const { fake, a } = setup();
    const view = renderHook(() => a.useUsersBasicInfo());
    const failure = new Error('validation-failed');
    act(() => fake.push(USERS_BASIC_INFO_QUERY, undefined, { loading: false, error: failure }));
    expect(view.result.current).toEqual({ loading: false, error: failure });
    expect('data' in view.result.current).toBe(false);
  });
});
