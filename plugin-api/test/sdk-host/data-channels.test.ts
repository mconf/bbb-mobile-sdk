import { act, render, renderHook } from '@testing-library/react';
import {
  StrictMode, createElement, useEffect, useLayoutEffect,
} from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  HOST_API_VERSION,
  type DataChannel,
  type DataChannelEntry,
  type DataChannelMode,
  type MobilePluginDefinition,
  type MobilePluginHost,
} from '@mconf/bbb-mobile-plugin-api';
import { createPluginGraphqlState } from '../../../src/plugins/graphql-state';
import { createCustomSubscriptions } from '../../../src/plugins/custom-subscriptions';
import { DATA_CHANNEL_READS, DATA_CHANNEL_WRITES } from '../../../src/plugins/data-channels';
import { MAX_OPERATION_BYTES } from '../../../src/plugins/message-size';
import { createPluginRegistry } from '../../../src/plugins/registry';
import type { HostLog, HostLogLevel, HostLogRecord } from '../../../src/plugins/log';
import { createFakeTransport } from './fake-transport';

const LATEST: DataChannelMode = 'Hooks::DataChannel::LatestItem';
const NEW: DataChannelMode = 'Hooks::DataChannel::NewItems';
const HOUR_MS = 3600000;

interface Entry { level: HostLogLevel; record: HostLogRecord; message: string }

// An App with two plugins on one transport, as the app wires them.
const setup = ({ attach = true, connected = true } = {}) => {
  const entries: Entry[] = [];
  const log: HostLog = (level, record, message) => { entries.push({ level, record, message }); };
  const fake = createFakeTransport();
  const state = createPluginGraphqlState();
  if (attach) state.setTransport(fake.transport);
  state.setConnected(connected);
  const hosts: MobilePluginHost[] = [];
  const definition = (name: string): MobilePluginDefinition => ({
    name,
    requiredHostApi: HOST_API_VERSION,
    create: (host) => { hosts.push(host); return {}; },
  });
  createPluginRegistry([definition('PluginA'), definition('PluginB')], {
    isBreakout: false,
    log,
    graphql: { state, subscriptions: createCustomSubscriptions(state, log) },
  });
  const records = (code: string) => entries.filter((e) => e.record.logCode === code);
  return { fake, state, entries, records, a: hosts[0], b: hosts[1] };
};

// A row as the server sends it.
const row = (entryId: string, createdAt: number, extra: Record<string, unknown> = {}) => ({
  entryId,
  createdAt: new Date(createdAt).toISOString().replace('Z', '+00:00'),
  updatedAt: new Date(createdAt).toISOString().replace('Z', '+00:00'),
  createdBy: 'w_creator',
  pluginName: 'PluginA',
  channelName: 'channel',
  subChannelName: 'default',
  toRoles: null,
  payloadJson: { entryId },
  __typename: 'pluginDataChannelEntry_public',
  ...extra,
});

const vars = (channelName = 'channel', subChannelName = 'default', pluginName = 'PluginA') => ({ pluginName, channelName, subChannelName });
const publicKey = (view: 'public' | 'private') => `pluginDataChannelEntry_${view}`;
type Fake = ReturnType<typeof createFakeTransport>;
const serve = (fake: Fake, view: 'public' | 'private', rows: unknown[], variables = vars()) => {
  act(() => fake.push(DATA_CHANNEL_READS[view], variables, { loading: false, data: { [publicKey(view)]: rows } }));
};
const serveBoth = (fake: Fake, rows: unknown[], privateRows: unknown[] = [], variables = vars()) => {
  serve(fake, 'public', rows, variables);
  serve(fake, 'private', privateRows, variables);
};

const use = (host: MobilePluginHost, mode?: DataChannelMode, subChannelName?: string, channelName = 'channel') => {
  const seen: DataChannel<unknown>[] = [];
  const view = renderHook((props: { channelName: string; mode?: DataChannelMode }) => {
    const channel = host.useDataChannel<unknown>(props.channelName, props.mode, subChannelName);
    seen.push(channel);
    return channel;
  }, { initialProps: { channelName, mode } });
  return { ...view, seen };
};
const ids = (channel: DataChannel<unknown>) => channel.data.data?.map((e) => e.entryId);
const sentOf = (fake: Fake, mutation: string) => fake.sent.filter((s) => s.mutation === mutation).map((s) => s.variables);
const active = (fake: Fake) => fake.subscribed.length - fake.unsubscribed.length;
// A reader ends one microtask after its last hook unmounts.
const settle = () => act(async () => { await Promise.resolve(); });

describe('plugin host: data-channel reads', () => {
  it('reads nothing until a hook mounts, then both views of its channel', () => {
    const { fake, a } = setup();
    expect(fake.subscribed).toEqual([]);
    use(a);
    expect(fake.subscribed).toEqual([
      { query: DATA_CHANNEL_READS.public, variables: vars() },
      { query: DATA_CHANNEL_READS.private, variables: vars() },
    ]);
  });

  it("reads the all-items mode and the 'default' sub-channel when the plugin names neither", () => {
    const { fake, a } = setup();
    const view = use(a);
    const now = Date.now();
    serveBoth(fake, [row('a', now - 1000)]);
    serveBoth(fake, [row('a', now - 1000), row('b', now)]);
    expect(ids(view.result.current)).toEqual(['b', 'a']);
  });

  it('subscribes once the app gives it a transport', () => {
    const { fake, state, a } = setup({ attach: false });
    const view = use(a);
    expect(fake.subscribed).toEqual([]);
    act(() => state.setTransport(fake.transport));
    expect(fake.subscribed).toHaveLength(2);
    serveBoth(fake, []);
    expect(view.result.current.data).toEqual({ loading: false, data: [] });
  });

  it('stays loading until both views sent their first result, then merges them newest first', () => {
    const { fake, a } = setup();
    const view = use(a);
    const now = Date.now();
    serve(fake, 'public', [row('pub', now - 2000)]);
    expect(view.result.current.data).toEqual({ loading: true });
    serve(fake, 'private', [row('mine', now - 1000, { toRoles: ['VIEWER'] }), row('older', now - 3000)]);
    expect(ids(view.result.current)).toEqual(['mine', 'pub', 'older']);
  });

  it('gives each entry the contract fields only, with no roles as an empty list, frozen', () => {
    const { fake, a } = setup();
    const view = use(a);
    const now = Date.now();
    serveBoth(fake, [row('a', now)], [row('b', now - 1000, { toRoles: ['MODERATOR'] })]);
    const [first, second] = view.result.current.data.data as DataChannelEntry<unknown>[];
    expect(first).toEqual({
      entryId: 'a',
      createdAt: row('a', now).createdAt,
      updatedAt: row('a', now).updatedAt,
      createdBy: 'w_creator',
      pluginName: 'PluginA',
      channelName: 'channel',
      subChannelName: 'default',
      toRoles: [],
      payloadJson: { entryId: 'a' },
    });
    expect(second.toRoles).toEqual(['MODERATOR']);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(view.result.current.data.data)).toBe(true);
  });

  it('compares times as dates, whatever the number of fraction digits', () => {
    const { fake, a } = setup();
    const view = use(a);
    // As strings these sort 'whole', 'two', 'three', 'one'.
    serveBoth(fake, [
      row('two', 0, { createdAt: '2026-11-27T22:49:21.27Z' }),
      row('three', 0, { createdAt: '2026-11-27T22:49:21.268Z' }),
      row('one', 0, { createdAt: '2026-11-27T22:49:21.3Z' }),
      row('whole', 0, { createdAt: '2026-11-27T22:49:21Z' }),
    ]);
    expect(ids(view.result.current)).toEqual(['one', 'two', 'three', 'whole']);
  });

  it('keeps the same data when an update holds the same entries, in any order', () => {
    const { fake, a } = setup();
    const view = use(a);
    const now = Date.now();
    serveBoth(fake, [row('a', now), row('b', now)]);
    const before = view.result.current.data;
    serveBoth(fake, [row('b', now), row('a', now)]);
    expect(view.result.current.data).toBe(before);
  });

  it('keeps the last data with the error when a view fails, logs it once, and reads it no more', () => {
    const { fake, records, a } = setup();
    const view = use(a);
    const failure = new Error('validation-failed');
    act(() => fake.push(DATA_CHANNEL_READS.private, vars(), { loading: false, error: failure }));
    expect(view.result.current.data).toEqual({ loading: false, error: failure });
    const now = Date.now();
    serve(fake, 'public', [row('a', now)]);
    expect(view.result.current.data).toEqual({ loading: false, data: [expect.objectContaining({ entryId: 'a' })], error: failure });
    serve(fake, 'public', [row('a', now), row('b', now + 1)]);
    expect(ids(view.result.current)).toEqual(['b', 'a']);
    expect(fake.unsubscribed).toEqual([DATA_CHANNEL_READS.private]);
    act(() => fake.push(DATA_CHANNEL_READS.private, vars(), { loading: false, error: new Error('again') }));
    const failed = records('plugin_host_data_channel_read_failed');
    expect(failed).toHaveLength(1);
    expect(failed[0].level).toBe('warn');
    expect(failed[0].record.extraInfo).toMatchObject({ pluginName: 'PluginA', channelName: 'channel', subChannelName: 'default' });
    expect(fake.subscriptionCount(DATA_CHANNEL_READS.private)).toBe(1);
  });

  it('ends both reads with the last hook of the channel, and a later hook starts again with a new subscribe time', async () => {
    const { fake, a } = setup();
    const first = use(a, NEW);
    serveBoth(fake, []);
    first.unmount();
    await settle();
    expect(fake.unsubscribed).toEqual([DATA_CHANNEL_READS.public, DATA_CHANNEL_READS.private]);
    const before = Date.now();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    const later = use(a, NEW);
    expect(later.result.current.data).toEqual({ loading: true });
    // Created after the first hook subscribed, and before the later one did.
    serveBoth(fake, [row('between', before + 10)]);
    expect(later.result.current.data).toEqual({ loading: false, data: [] });
  });

  it("keeps reading another mode of the channel when the first mode's last hook unmounts", async () => {
    const { fake, a } = setup();
    const all = use(a);
    const latest = use(a, LATEST);
    const now = Date.now();
    serveBoth(fake, [row('a', now - 1000)]);
    all.unmount();
    await settle();
    serveBoth(fake, [row('a', now - 1000), row('b', now)]);
    expect(ids(latest.result.current)).toEqual(['b']);
    expect(fake.unsubscribed).toEqual([]);
  });

  it('keeps the reader when a hook unmounts and mounts again in one commit', async () => {
    const { fake, a } = setup();
    const seen: DataChannel<unknown>['data'][] = [];
    const Reader = () => {
      seen.push(a.useDataChannel<unknown>('channel', LATEST).data);
      return null;
    };
    const view = render(createElement(Reader, { key: 1 }));
    const now = Date.now();
    serveBoth(fake, [row('a', now - 2000), row('b', now - 1000)]);
    serveBoth(fake, [row('a', now - 2000), row('b', now - 1000), row('c', now)]);
    const before = seen.length;
    view.rerender(createElement(Reader, { key: 2 }));
    expect(seen.slice(before).map((d) => d.data?.map((e) => e.entryId))).toEqual(seen.slice(before).map(() => ['c']));
    await settle();
    expect(fake.unsubscribed).toEqual([]);
    serveBoth(fake, [row('a', now - 2000), row('b', now - 1000), row('c', now), row('d', now + 1)]);
    expect(seen.at(-1)?.data?.map((e) => e.entryId)).toEqual(['d']);
  });

  it('reads and writes under StrictMode', async () => {
    const { fake, a } = setup();
    let channel: DataChannel<unknown> | undefined;
    const Reader = () => {
      channel = a.useDataChannel<unknown>('channel');
      return null;
    };
    const view = render(createElement(StrictMode, null, createElement(Reader)));
    await settle();
    expect(active(fake)).toBe(2);
    serveBoth(fake, [row('a', Date.now())]);
    expect(channel?.data.data?.map((e) => e.entryId)).toEqual(['a']);
    act(() => channel?.pushEntry?.({ n: 1 }));
    expect(sentOf(fake, DATA_CHANNEL_WRITES.push)).toHaveLength(1);
    view.unmount();
    await settle();
    expect(active(fake)).toBe(0);
  });

  it('delivers an entry created at the subscribe time in the new-items mode', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const at = Date.parse('2026-11-27T22:49:21.268Z');
      vi.setSystemTime(at);
      const { fake, a } = setup();
      const view = use(a, NEW);
      serveBoth(fake, [row('before', at - 1)]);
      serveBoth(fake, [row('before', at - 1), row('at', at)]);
      expect(ids(view.result.current)).toEqual(['at']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('delivers an empty list when the channel empties, also to a new-items reader that delivered none', () => {
    const { fake, a } = setup();
    const view = use(a, NEW);
    serveBoth(fake, [row('old', Date.now() - HOUR_MS)]);
    const empty = view.result.current.data;
    expect(empty).toEqual({ loading: false, data: [] });
    serveBoth(fake, []);
    expect(view.result.current.data).toEqual({ loading: false, data: [] });
    expect(view.result.current.data).not.toBe(empty);
  });

  it('keeps reading the arguments of its first render, and logs a change once', () => {
    const { fake, records, a } = setup();
    const view = use(a);
    view.rerender({ channelName: 'other', mode: LATEST });
    view.rerender({ channelName: 'third', mode: NEW });
    expect(fake.subscribed).toHaveLength(2);
    serveBoth(fake, [row('a', Date.now())]);
    expect(ids(view.result.current)).toEqual(['a']);
    const ignored = records('plugin_host_data_channel_arguments_ignored');
    expect(ignored).toHaveLength(1);
    expect(ignored[0].level).toBe('debug');
  });

  it("keeps each plugin's channels apart", () => {
    const { fake, a, b } = setup();
    const mine = use(a);
    const theirs = use(b);
    expect(fake.subscribed.map((s) => s.variables)).toEqual([vars(), vars(), vars('channel', 'default', 'PluginB'), vars('channel', 'default', 'PluginB')]);
    serveBoth(fake, [row('a', Date.now())]);
    expect(ids(mine.result.current)).toEqual(['a']);
    expect(theirs.result.current.data).toEqual({ loading: true });
  });

  it('keeps sub-channels apart', () => {
    const { fake, a } = setup();
    const defaultSub = use(a);
    const other = use(a, undefined, 'other');
    serveBoth(fake, [row('o', Date.now(), { subChannelName: 'other' })], [], vars('channel', 'other'));
    expect(ids(other.result.current)).toEqual(['o']);
    expect(defaultSub.result.current.data).toEqual({ loading: true });
  });

  it('gives a new-items reader that mounts on a channel another mode reads its first result once mounted', () => {
    const { fake, a } = setup();
    use(a);
    serveBoth(fake, [row('old', Date.now() - HOUR_MS)]);
    const fresh = use(a, NEW);
    expect(fresh.result.current.data).toEqual({ loading: false, data: [] });
  });
});

describe('plugin host: data-channel writes', () => {
  it('sets pushEntry once its hook has mounted and the socket first opened, and keeps it while the socket is closed', () => {
    const { state, a } = setup({ connected: false });
    const view = use(a);
    expect(view.seen[0].pushEntry).toBeUndefined();
    expect(view.result.current.pushEntry).toBeUndefined();
    act(() => state.setConnected(true));
    const push = view.result.current.pushEntry;
    expect(push).toBeTypeOf('function');
    act(() => state.setConnected(false));
    expect(view.result.current.pushEntry).toBe(push);
    act(() => state.setTransport(null));
    expect(view.result.current.pushEntry).toBeUndefined();
  });

  it('has no pushEntry on the first render, before its hook is registered', () => {
    const { a } = setup();
    const view = use(a);
    expect(view.seen[0].pushEntry).toBeUndefined();
    expect(view.result.current.pushEntry).toBeTypeOf('function');
  });

  it('drops a replace or delete made before its hook is registered, also while another hook writes the channel', () => {
    const { fake, records, a } = setup();
    use(a);
    renderHook(() => {
      const channel = a.useDataChannel<unknown>('channel');
      useLayoutEffect(() => {
        channel.replaceEntry('e1', { n: 1 });
        channel.deleteEntry(['e1']);
      }, []);
    });
    expect(fake.sent).toEqual([]);
    expect(records('plugin_host_data_channel_write_dropped')).toHaveLength(2);
  });

  it('keeps the same write functions across renders', () => {
    const { fake, a } = setup();
    const view = use(a);
    const first = view.result.current;
    serveBoth(fake, [row('a', Date.now())]);
    view.rerender({ channelName: 'channel', mode: undefined });
    expect(view.seen.length).toBeGreaterThan(2);
    expect(view.result.current.pushEntry).toBeTypeOf('function');
    expect(view.result.current.pushEntry).toBe(first.pushEntry);
    expect(view.result.current.replaceEntry).toBe(first.replaceEntry);
    expect(view.result.current.deleteEntry).toBe(first.deleteEntry);
  });

  it('pushes to every user, or to the roles and users it names', () => {
    const { fake, a } = setup();
    const view = use(a);
    act(() => view.result.current.pushEntry?.({ n: 1 }));
    act(() => view.result.current.pushEntry?.({ n: 2 }, { receivers: [{ role: 'moderator' }, { userId: 'w_1' }, { role: 'PRESENTER' }] }));
    expect(sentOf(fake, DATA_CHANNEL_WRITES.push)).toEqual([
      { ...vars(), payloadJson: { n: 1 }, toRoles: [], toUserIds: [] },
      { ...vars(), payloadJson: { n: 2 }, toRoles: ['moderator', 'PRESENTER'], toUserIds: ['w_1'] },
    ]);
  });

  it('replaces an entry, deletes each id, and resets the channel for RESET_DATA_CHANNEL', () => {
    const { fake, a } = setup();
    const view = use(a);
    act(() => view.result.current.replaceEntry('e1', { n: 3 }));
    act(() => view.result.current.deleteEntry(['e1', 'e2']));
    act(() => view.result.current.deleteEntry(['e3', 'RESET_DATA_CHANNEL']));
    act(() => view.result.current.deleteEntry([]));
    expect(sentOf(fake, DATA_CHANNEL_WRITES.replace)).toEqual([{ ...vars(), entryId: 'e1', payloadJson: { n: 3 } }]);
    expect(sentOf(fake, DATA_CHANNEL_WRITES.delete)).toEqual([{ ...vars(), entryId: 'e1' }, { ...vars(), entryId: 'e2' }, { ...vars(), entryId: 'e3' }]);
    expect(sentOf(fake, DATA_CHANNEL_WRITES.reset)).toEqual([vars()]);
  });

  it('drops a replace or delete made before pushEntry is set, with a debug record', () => {
    const { fake, records, a } = setup({ attach: false });
    const view = use(a);
    act(() => view.result.current.replaceEntry('e1', { n: 1 }));
    act(() => view.result.current.deleteEntry(['e1']));
    expect(fake.sent).toEqual([]);
    const dropped = records('plugin_host_data_channel_write_dropped');
    expect(dropped).toHaveLength(2);
    expect(dropped.every((d) => d.level === 'debug')).toBe(true);
  });

  it('drops a replace or delete made in the effects of the render that had no pushEntry', () => {
    const { fake, records, a } = setup();
    renderHook(() => {
      const channel = a.useDataChannel<unknown>('channel');
      useEffect(() => {
        channel.replaceEntry('e1', { n: 1 });
        channel.deleteEntry(['e1']);
      }, []);
    });
    expect(fake.sent).toEqual([]);
    expect(records('plugin_host_data_channel_write_dropped')).toHaveLength(2);
  });

  it("sends a replace from a child's layout effect once the child sees pushEntry", () => {
    const { fake, a } = setup();
    const Child = ({ channel }: { channel: DataChannel<unknown> }) => {
      useLayoutEffect(() => {
        if (channel.pushEntry) channel.replaceEntry('e1', { n: 1 });
      }, [channel.pushEntry]);
      return null;
    };
    const Parent = () => createElement(Child, { channel: a.useDataChannel<unknown>('channel') });
    render(createElement(Parent));
    expect(sentOf(fake, DATA_CHANNEL_WRITES.replace)).toHaveLength(1);
  });

  it('sends a kept replace or delete while another hook of the channel is mounted', () => {
    const { fake, a } = setup();
    use(a);
    const view = use(a);
    const { replaceEntry, deleteEntry } = view.result.current;
    view.unmount();
    act(() => replaceEntry('e1', { n: 2 }));
    act(() => deleteEntry(['e1']));
    expect(fake.sent).toHaveLength(2);
  });

  it('sends a push through a kept pushEntry after its hook unmounted, and drops a kept replace or delete', () => {
    const { fake, records, a } = setup();
    const view = use(a);
    const { pushEntry, replaceEntry, deleteEntry } = view.result.current;
    view.unmount();
    act(() => pushEntry?.({ n: 1 }));
    act(() => replaceEntry('e1', { n: 2 }));
    act(() => deleteEntry(['e1']));
    expect(sentOf(fake, DATA_CHANNEL_WRITES.push)).toHaveLength(1);
    expect(fake.sent).toHaveLength(1);
    expect(records('plugin_host_data_channel_write_dropped')).toHaveLength(2);
  });

  it('drops a push with a falsy payload, with a debug record, and sends such a replace', () => {
    const { fake, records, a } = setup();
    const view = use(a);
    act(() => view.result.current.pushEntry?.(null));
    act(() => view.result.current.pushEntry?.(0));
    expect(fake.sent).toEqual([]);
    expect(records('plugin_host_data_channel_write_dropped')).toHaveLength(2);
    act(() => view.result.current.replaceEntry('e1', ''));
    expect(sentOf(fake, DATA_CHANNEL_WRITES.replace)).toEqual([{ ...vars(), entryId: 'e1', payloadJson: '' }]);
  });

  it('fails a write made while the socket is closed at once, without sending it', async () => {
    const { fake, state, records, a } = setup();
    const view = use(a);
    act(() => state.setConnected(false));
    act(() => view.result.current.pushEntry?.({ n: 1 }));
    expect(fake.sent).toEqual([]);
    await act(async () => { await Promise.resolve(); });
    const failed = records('plugin_host_data_channel_write_failed');
    expect(failed).toHaveLength(1);
    expect(failed[0].level).toBe('error');
  });

  it('logs a write the server refuses at error level, with no payload', async () => {
    const { fake, records, a } = setup();
    fake.failMutation(DATA_CHANNEL_WRITES.push, new Error("Parameter 'payloadJson' should be of type json"));
    const view = use(a);
    act(() => view.result.current.pushEntry?.({ secret: 'w_secret' }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const failed = records('plugin_host_data_channel_write_failed');
    expect(failed).toHaveLength(1);
    expect(failed[0].record.extraInfo).toMatchObject({ pluginName: 'PluginA', channelName: 'channel', subChannelName: 'default', write: 'push' });
    expect(JSON.stringify(failed)).not.toContain('w_secret');
  });

  it("uses the transport's own size of the message when it has one", async () => {
    const { fake, records, a } = setup();
    fake.transport.mutationBytes = () => MAX_OPERATION_BYTES + 1;
    const view = use(a);
    act(() => view.result.current.pushEntry?.({ n: 1 }));
    await act(async () => { await Promise.resolve(); });
    expect(fake.sent).toEqual([]);
    expect(records('plugin_host_data_channel_write_failed')).toHaveLength(1);
  });

  it('fails a write whose variables are too large at once, without sending it', async () => {
    const { fake, records, a } = setup();
    const view = use(a);
    act(() => view.result.current.pushEntry?.({ s: 'x'.repeat(MAX_OPERATION_BYTES) }));
    await act(async () => { await Promise.resolve(); });
    expect(fake.sent).toEqual([]);
    expect(records('plugin_host_data_channel_write_failed')).toHaveLength(1);
  });
});
