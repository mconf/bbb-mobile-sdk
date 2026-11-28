import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type {
  DataChannel,
  DataChannelEntry,
  DataChannelMode,
  DataChannelReceiver,
  GraphqlResult,
} from '@mconf/bbb-mobile-plugin-api';
import type { PluginGraphqlState } from './graphql-state';
import { errorInfo, type HostLog } from './log';
import { MAX_OPERATION_BYTES, operationBytes } from './message-size';

type Entry = DataChannelEntry<unknown>;
type Result = GraphqlResult<readonly Entry[]>;
type View = 'public' | 'private';
type Write = 'push' | 'replace' | 'delete' | 'reset';
interface Channel { channelName: string; subChannelName: string }

const ALL_ITEMS: DataChannelMode = 'Hooks::DataChannel::AllItems';
const LATEST_ITEM: DataChannelMode = 'Hooks::DataChannel::LatestItem';
const NEW_ITEMS: DataChannelMode = 'Hooks::DataChannel::NewItems';
const DEFAULT_SUB_CHANNEL = 'default';
const RESET_ID = 'RESET_DATA_CHANNEL';
const VIEWS: readonly View[] = ['public', 'private'];

const LOADING: Result = Object.freeze({ loading: true });

const CHANNEL_VARIABLES = '$pluginName: String!, $channelName: String!, $subChannelName: String!';
const CHANNEL_ARGUMENTS = 'pluginName: $pluginName, channelName: $channelName, '
  + 'subChannelName: $subChannelName';
const FIELDS = 'entryId createdAt updatedAt createdBy pluginName channelName subChannelName '
  + 'toRoles payloadJson';
const WHERE = 'where: { pluginName: { _eq: $pluginName }, channelName: { _eq: $channelName }, '
  + 'subChannelName: { _eq: $subChannelName } }, order_by: { createdAt: desc }';

// The server's two views of a channel. The public one holds the entries sent to every
// user; the private one holds those sent to this user by id or role.
export const DATA_CHANNEL_READS: Readonly<Record<View, string>> = Object.freeze({
  public: `subscription PluginDataChannelPublicEntries(${CHANNEL_VARIABLES}) { `
    + `pluginDataChannelEntry_public(${WHERE}) { ${FIELDS} } }`,
  private: `subscription PluginDataChannelPrivateEntries(${CHANNEL_VARIABLES}) { `
    + `pluginDataChannelEntry_private(${WHERE}) { ${FIELDS} } }`,
});

// The GraphQL middleware hands a mutation to graphql-actions, which reads its one root
// field and the variables its arguments name. It checks the values, not the types the
// operation declares.
export const DATA_CHANNEL_WRITES: Readonly<Record<Write, string>> = Object.freeze({
  push: `mutation PluginDataChannelPush(${CHANNEL_VARIABLES}, $payloadJson: json!, `
    + '$toRoles: [String]!, $toUserIds: [String]!) { '
    + `pluginDataChannelPushEntry(${CHANNEL_ARGUMENTS}, payloadJson: $payloadJson, `
    + 'toRoles: $toRoles, toUserIds: $toUserIds) }',
  replace: `mutation PluginDataChannelReplace(${CHANNEL_VARIABLES}, $entryId: String!, `
    + '$payloadJson: json!) { '
    + `pluginDataChannelReplaceEntry(${CHANNEL_ARGUMENTS}, entryId: $entryId, `
    + 'payloadJson: $payloadJson) }',
  delete: `mutation PluginDataChannelDelete(${CHANNEL_VARIABLES}, $entryId: String!) { `
    + `pluginDataChannelDeleteEntry(${CHANNEL_ARGUMENTS}, entryId: $entryId) }`,
  reset: `mutation PluginDataChannelReset(${CHANNEL_VARIABLES}) { `
    + `pluginDataChannelReset(${CHANNEL_ARGUMENTS}) }`,
});

// Times come with 0 to 3 fraction digits, so they are compared as dates. A time that does
// not parse counts as 0; the sort is stable, so those entries keep the server's order.
const time = (iso: string): number => {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
};
const newestFirst = (entries: readonly Entry[]): readonly Entry[] => Object.freeze(
  [...entries].sort((x, y) => time(y.createdAt) - time(x.createdAt)),
);

// The contract's fields only: Apollo adds __typename, and the server sends no roles as null.
const toEntry = (row: Record<string, unknown>): Entry => Object.freeze({
  entryId: row.entryId as string,
  createdAt: row.createdAt as string,
  updatedAt: row.updatedAt as string,
  createdBy: row.createdBy as string,
  channelName: row.channelName as string,
  subChannelName: row.subChannelName as string,
  pluginName: row.pluginName as string,
  toRoles: Object.freeze(Array.isArray(row.toRoles) ? [...row.toRoles] : []),
  payloadJson: row.payloadJson,
});

interface ViewState {
  rows: readonly Entry[] | undefined;
  failed: boolean;
  started: boolean;
  end: (() => void) | null;
}

interface Reader {
  readonly mode: DataChannelMode;
  readonly since: number;
  hooks: number;
  // The whole channel at the reader's last update, to find what the next one changed.
  seen: readonly Entry[] | undefined;
  result: Result;
}

interface Source extends Channel {
  readonly key: string;
  readonly views: Record<View, ViewState>;
  error: { value: unknown } | null;
  entries: readonly Entry[] | undefined;
  readonly readers: Map<DataChannelMode, Reader>;
}

const channelKey = (channelName: string, subChannelName: string): string => (
  JSON.stringify([channelName, subChannelName])
);

// What an update delivers in the reader's mode (DataChannelMode in the contract).
// Undefined means there is nothing to deliver, so the reader keeps its data.
const delivery = (reader: Reader, next: readonly Entry[]): readonly Entry[] | undefined => {
  const { mode, seen } = reader;
  const isNew = (entry: Entry) => time(entry.createdAt) >= reader.since;
  if (seen === undefined) return mode === NEW_ITEMS ? newestFirst(next.filter(isNew)) : next;
  if (next.length === 0) return seen.length > 0 ? next : undefined;
  const before = new Map(seen.map((entry) => [entry.entryId, entry.updatedAt]));
  const changed = next.filter((entry) => before.get(entry.entryId) !== entry.updatedAt);
  const ids = new Set(next.map((entry) => entry.entryId));
  const deleted = seen.some((entry) => !ids.has(entry.entryId));
  if (mode === LATEST_ITEM) {
    if (deleted && !changed.includes(next[0])) return newestFirst([next[0], ...changed]);
    return changed.length > 0 ? newestFirst(changed) : undefined;
  }
  if (mode === NEW_ITEMS) {
    const fresh = changed.filter(isNew);
    return fresh.length > 0 ? newestFirst(fresh) : undefined;
  }
  return changed.length > 0 || deleted ? next : undefined;
};

const NOT_SET = 'pushEntry is not set';

// One plugin's data channels. The hooks that read one channel, sub-channel and mode share a
// reader; the readers of one channel and sub-channel share its two server subscriptions.
export function createDataChannels(
  pluginName: string,
  graphql: PluginGraphqlState,
  log: HostLog,
) {
  const sources = new Map<string, Source>();
  // How many hooks of each channel are mounted, for the writes kept after an unmount.
  const writers = new Map<string, number>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const current = (source: Source) => sources.get(source.key) === source;
  const variablesOf = ({ channelName, subChannelName }: Channel) => ({
    pluginName, channelName, subChannelName,
  });

  const deliver = (source: Source, reader: Reader) => {
    const { entries, error } = source;
    if (entries === undefined) {
      reader.result = error ? Object.freeze({ loading: false, error: error.value }) : LOADING;
      return;
    }
    const data = delivery(reader, entries) ?? reader.result.data;
    reader.seen = entries;
    if (data === reader.result.data && error?.value === reader.result.error) return;
    reader.result = Object.freeze(error
      ? { loading: false, data, error: error.value }
      : { loading: false, data });
  };

  // Delivers once each view has sent rows or failed, and one has rows. A failed view keeps
  // its last rows, and is not read again while the reader lives.
  const update = (source: Source) => {
    const { views } = source;
    const ready = VIEWS.every((view) => views[view].rows !== undefined || views[view].failed);
    const some = VIEWS.some((view) => views[view].rows !== undefined);
    source.entries = ready && some
      ? newestFirst(VIEWS.flatMap((view) => views[view].rows ?? []))
      : undefined;
    source.readers.forEach((reader) => deliver(source, reader));
    notify();
  };

  const fail = (source: Source, view: View, error: unknown) => {
    const state = source.views[view];
    if (state.failed) return;
    state.failed = true;
    state.end?.();
    source.error = { value: error };
    log('warn', {
      logCode: 'plugin_host_data_channel_read_failed',
      extraInfo: { ...variablesOf(source), view, ...errorInfo(error) },
    }, `Plugin ${pluginName}: data channel ${source.channelName} could not be read`);
    update(source);
  };

  const start = (source: Source) => {
    const { transport } = graphql.get();
    if (!transport) return;
    VIEWS.forEach((view) => {
      const state = source.views[view];
      if (state.started) return;
      state.started = true;
      try {
        state.end = transport.subscribe(DATA_CHANNEL_READS[view], variablesOf(source), {
          next: (data) => {
            if (!current(source) || state.failed) return;
            const rows = (data as Record<string, unknown> | null)?.[`pluginDataChannelEntry_${view}`];
            if (!Array.isArray(rows)) {
              fail(source, view, new Error(`The ${view} view sent no list of entries`));
              return;
            }
            state.rows = Object.freeze(rows.map((row) => toEntry(row as Record<string, unknown>)));
            update(source);
          },
          error: (error) => { if (current(source)) fail(source, view, error); },
        });
      } catch (error) {
        fail(source, view, error);
      }
    });
  };
  // Hooks can mount before the app has a client; their reads start with it.
  graphql.subscribe(() => sources.forEach(start));

  const acquire = ({ channelName, subChannelName }: Channel, mode: DataChannelMode) => {
    const key = channelKey(channelName, subChannelName);
    let source = sources.get(key);
    if (!source) {
      const idle = (): ViewState => ({
        rows: undefined, failed: false, started: false, end: null,
      });
      source = {
        key,
        channelName,
        subChannelName,
        views: { public: idle(), private: idle() },
        error: null,
        entries: undefined,
        readers: new Map(),
      };
      sources.set(key, source);
    }
    let reader = source.readers.get(mode);
    if (!reader) {
      reader = {
        mode, since: Date.now(), hooks: 0, seen: undefined, result: LOADING,
      };
      source.readers.set(mode, reader);
      // A reader that mounts on a channel another mode reads has its first data already.
      deliver(source, reader);
    }
    reader.hooks += 1;
    start(source);
    return { source, reader };
  };

  // The reader ends one microtask later, so a remount in the same commit keeps it, as on
  // the web client.
  const release = (source: Source, reader: Reader) => {
    reader.hooks -= 1;
    if (reader.hooks > 0) return;
    queueMicrotask(() => {
      if (reader.hooks > 0 || source.readers.get(reader.mode) !== reader) return;
      source.readers.delete(reader.mode);
      if (source.readers.size > 0 || !current(source)) return;
      sources.delete(source.key);
      VIEWS.forEach((view) => source.views[view].end?.());
    });
  };

  const send = (channel: Channel, write: Write, variables: Record<string, unknown>) => {
    let outcome: Promise<unknown>;
    try {
      // No write is held for a reconnect, as for mutations (custom-mutations.ts).
      const { transport } = graphql.get();
      if (!transport || !graphql.canSend()) {
        throw new Error('The GraphQL socket is closed; the write was not sent');
      }
      const bytes = transport.mutationBytes?.(DATA_CHANNEL_WRITES[write], variables)
        ?? operationBytes(DATA_CHANNEL_WRITES[write], variables);
      if (bytes > MAX_OPERATION_BYTES) {
        throw new Error(`The write is ${bytes} bytes; at most ${MAX_OPERATION_BYTES} can be sent`);
      }
      outcome = transport.mutate(DATA_CHANNEL_WRITES[write], variables);
    } catch (error) {
      outcome = Promise.reject(error);
    }
    outcome.catch((error) => {
      log('error', {
        logCode: 'plugin_host_data_channel_write_failed',
        extraInfo: { ...variablesOf(channel), write, ...errorInfo(error) },
      }, `Plugin ${pluginName}: data channel ${channel.channelName}: ${write} failed`);
    });
  };

  const drop = (channel: Channel, write: Write, reason: string) => {
    log('debug', {
      logCode: 'plugin_host_data_channel_write_dropped',
      extraInfo: { ...variablesOf(channel), write, reason },
    }, `Plugin ${pluginName}: data channel ${channel.channelName}: ${write} dropped: ${reason}`);
  };

  // The writes of one hook, as in the BBB web client. A replace or delete needs a render
  // of the hook that gave the plugin a pushEntry, and a mounted hook of the channel. A
  // push through a kept pushEntry is still sent after its hook unmounted. A push with a
  // falsy payload is dropped.
  const createWrites = (channel: Channel, key: string) => {
    const hook = { ready: false, unmounted: false };
    const blocked = (): string | null => {
      if (!hook.ready || !graphql.triggersSet()) return NOT_SET;
      if (hook.unmounted && !writers.has(key)) return 'no hook of the channel is mounted';
      return null;
    };
    const push = (payload: unknown, options?: { receivers?: readonly DataChannelReceiver[] }) => {
      if (!payload) {
        drop(channel, 'push', 'the payload is falsy');
        return;
      }
      const receivers = options?.receivers ?? [];
      send(channel, 'push', {
        ...variablesOf(channel),
        payloadJson: payload,
        toRoles: receivers.flatMap((r) => ('role' in r ? [r.role] : [])),
        toUserIds: receivers.flatMap((r) => ('userId' in r ? [r.userId] : [])),
      });
    };
    const replaceEntry = (entryId: string, payload: unknown) => {
      const reason = blocked();
      if (reason) {
        drop(channel, 'replace', reason);
        return;
      }
      send(channel, 'replace', { ...variablesOf(channel), entryId, payloadJson: payload });
    };
    const deleteEntry = (entryIds: readonly string[]) => {
      const reason = blocked();
      if (reason) {
        drop(channel, 'delete', reason);
        return;
      }
      entryIds.forEach((entryId) => {
        if (entryId === RESET_ID) send(channel, 'reset', variablesOf(channel));
        else send(channel, 'delete', { ...variablesOf(channel), entryId });
      });
    };
    return {
      hook, push, replaceEntry, deleteEntry,
    };
  };

  const useDataChannel = <T>(
    channelName: string,
    mode: DataChannelMode = ALL_ITEMS,
    subChannelName: string = DEFAULT_SUB_CHANNEL,
  ): DataChannel<T> => {
    // Later arguments are ignored. The BBB web client ignores them for its reads and
    // pushEntry.
    const [first] = useState(() => ({ channelName, mode, subChannelName }));
    const key = channelKey(first.channelName, first.subChannelName);
    const changed = channelName !== first.channelName || mode !== first.mode
      || subChannelName !== first.subChannelName;
    const logged = useRef(false);
    useEffect(() => {
      if (!changed || logged.current) return;
      logged.current = true;
      log('debug', {
        logCode: 'plugin_host_data_channel_arguments_ignored',
        extraInfo: variablesOf(first),
      }, `Plugin ${pluginName}: data channel ${first.channelName}: new arguments ignored`);
    }, [changed, first]);

    const [writes] = useState(() => createWrites(first, key));
    const [held, setHeld] = useState<Reader | null>(null);
    useEffect(() => {
      const { source, reader } = acquire(first, first.mode);
      writers.set(key, (writers.get(key) ?? 0) + 1);
      setHeld(reader);
      return () => {
        writes.hook.unmounted = true;
        const count = (writers.get(key) ?? 1) - 1;
        if (count > 0) writers.set(key, count);
        else writers.delete(key);
        release(source, reader);
      };
    }, [first, key, writes]);

    // A first render shows what the reader already delivered, when another hook reads it.
    const data = useSyncExternalStore(
      subscribe,
      () => held?.result ?? sources.get(key)?.readers.get(first.mode)?.result ?? LOADING,
    ) as GraphqlResult<readonly DataChannelEntry<T>[]>;
    const triggersSet = useSyncExternalStore(graphql.subscribe, graphql.triggersSet);
    const pushEntry = held !== null && triggersSet ? writes.push : undefined;
    // Set in render, so every effect that follows, a child's too, sees it.
    if (pushEntry !== undefined) writes.hook.ready = true;
    return useMemo(() => ({
      data,
      pushEntry,
      replaceEntry: writes.replaceEntry,
      deleteEntry: writes.deleteEntry,
    }), [data, pushEntry, writes]);
  };

  return { useDataChannel };
}
