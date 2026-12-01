import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  HOST_API_VERSION,
  definePlugin,
  type ActionsSheetItem,
  type DataChannelEntry,
  type DataChannelMode,
  type DialogAction,
  type GraphqlResult,
  type HostUserBasicInfo,
  type MobilePluginDefinition,
  type MobilePluginHost,
} from '../../src/index.js';
import { pushOf, triggerOf } from '../ready.js';

/**
 * What the conformance suite needs from the host under test, besides the host itself.
 * The mock host, and a variant of it that reports mutation failures late, provide the
 * harnesses today. A harness for the SDK's host comes with the host code, and may need more
 * than this interface has.
 */
export interface HostHarness {
  host: MobilePluginHost;
  /** Changes the app language to a BCP 47 tag. */
  setLocale(locale: string): void;
  /** Makes later calls of this mutation fail. */
  failMutation(mutation: string, error: unknown): void;
  /** How many error records the plugin's logger has received. */
  errorLogCount(): number;
  /** The ids of the dialogs shown or queued, in order. */
  dialogIds(): readonly string[];
  /** Presses a button of the shown confirm dialog with this id, as the user would. */
  pressDialogAction(id: string, actionIndex: number): void;
  /**
   * Gives the subscription with this query and these variables a result. The host may
   * pass it only to a subscription already started, and only as data or an error.
   */
  setSubscriptionResult?(
    query: string,
    variables: Record<string, unknown> | undefined,
    result: GraphqlResult<unknown>,
  ): void;
  /** How many times the host subscribed to this query text. */
  subscriptionCount?(query: string): number;
  /** Lets the host send mutations, or stops it. */
  setCanSend?(canSend: boolean): void;
  /** The host of a second plugin in the same app. */
  otherPluginHost?(): MobilePluginHost;
  /**
   * Sets the entries of one of the plugin's data channels, as the server holds them, in any
   * order. The host delivers them by its read mode.
   */
  setChannelEntries?(
    channelName: string,
    subChannelName: string,
    entries: readonly DataChannelEntry<unknown>[],
  ): void;
  /** Makes the read of one of the plugin's data channels fail. */
  failChannelRead?(channelName: string, subChannelName: string, error: unknown): void;
  /**
   * The data-channel writes the host sent to the server, in order. A delete of several ids
   * may show as one write or as one per id.
   */
  channelWrites?(): readonly ChannelWrite[];
  /** How many debug records the plugin's host has logged. */
  debugLogCount?(): number;
  /**
   * Sets the meeting's users, as the server sends them for the host's query. A case calls
   * it after the hook that reads them has mounted.
   */
  setMeetingUsers?(users: readonly HostUserBasicInfo[]): void;
  /** Sets the app language in the app's own form, which may not be a BCP 47 tag. */
  setAppLanguage?(language: string): void;
  /**
   * Sets the plugin's settings in the client settings the app loaded at join. A case calls
   * it before the hook that reads them renders.
   */
  setJoinSettings?(settings: unknown): void;
  /** How many subscriptions the host has started, for any query. */
  subscriptionTotal?(): number;
  /** The actions sheet items the host keeps for the plugin, in order. */
  actionsSheetItems?(): readonly ActionsSheetItem[];
  /**
   * The id of each selector list the host opened for the plugin, oldest first. The actions
   * sheet is closed throughout a case.
   */
  openedSelectors?(): readonly string[];
  /** How many records, at any level, the plugin's host has logged. */
  logCount?(): number;
  /** Tells the host that an app notice is on screen, until {@link hideAppNotice}. */
  showAppNotice?(): void;
  /** Tells the host that the app notice {@link showAppNotice} reported is gone. */
  hideAppNotice?(): void;
  /** The text of each plugin notice the host would draw now, of any plugin. */
  noticeTexts?(): readonly string[];
  /** Lets the time pass that the host waits for a free bar before it shows a notice. */
  settleNotices?(): void;
}

/** A data-channel write the host sent to the server. */
export type ChannelWrite =
  | { type: 'push'; channelName: string; subChannelName: string; payload: unknown }
  | { type: 'replace'; channelName: string; subChannelName: string; entryId: string; payload: unknown }
  | { type: 'delete'; channelName: string; subChannelName: string; entryIds: readonly string[] };

const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const MUTATION = 'mutation Conformance($value: String!) { conformance(value: $value) }';
const OTHER_MUTATION = 'mutation Other($value: String!) { other(value: $value) }';
const OK_ACTION: DialogAction = { label: 'OK', kind: 'primary', onPress: () => {} };
const QUERY = 'subscription Conformance($id: Int) { conformance(id: $id) { value } }';
const CHANNEL = 'conformance';
const SUB_CHANNEL = 'default';
const ALL_ITEMS: DataChannelMode = 'Hooks::DataChannel::AllItems';
const LATEST_ITEM: DataChannelMode = 'Hooks::DataChannel::LatestItem';
const NEW_ITEMS: DataChannelMode = 'Hooks::DataChannel::NewItems';
const HOUR_MS = 3600000;

// A harness member a case needs. A case fails on a harness that lacks it, so that
// harness lists the case in `skip`.
const member = <K extends keyof HostHarness>(harness: HostHarness, key: K): NonNullable<HostHarness[K]> => {
  const value = harness[key];
  if (value === undefined) throw new Error(`the harness has no ${String(key)}`);
  return value as NonNullable<HostHarness[K]>;
};

/** The groups of cases in {@link describeHostConformance}. */
export const CONFORMANCE_GROUPS = [
  'identity', 'users', 'locale', 'settings', 'custom subscription', 'custom mutation',
  'data channel', 'actions sheet', 'dialogs', 'notices', 'logger',
] as const;

export type ConformanceGroup = (typeof CONFORMANCE_GROUPS)[number];

/**
 * The cases every host must pass. A case that needs host code that does not exist yet
 * is listed as `it.todo`, so the list shows what the contract promises.
 *
 * @param groups - The groups whose members the host provides; the others are skipped.
 * @param skip - Cases, by title, that the host does not pass; each is skipped. Only the
 *   cases that need an optional harness member can be skipped this way.
 */
export function describeHostConformance(
  name: string,
  createHarness: () => HostHarness,
  groups: readonly ConformanceGroup[] = CONFORMANCE_GROUPS,
  skip: readonly string[] = [],
): void {
  const group = (title: ConformanceGroup, body: () => void): void => {
    (groups.includes(title) ? describe : describe.skip)(title, body);
  };
  const testCase = (title: string, body: () => void | Promise<void>): void => {
    (skip.includes(title) ? it.skip : it)(title, body);
  };

  describe(`host conformance: ${name}`, () => {
    group('identity', () => {
      it('reports its host API version as a semver version', () => {
        const { host } = createHarness();
        expect(host.hostApiVersion).toMatch(SEMVER);
      });

      it('gives the plugin its name', () => {
        const { host } = createHarness();
        expect(typeof host.pluginName).toBe('string');
        expect(host.pluginName.trim()).not.toBe('');
      });
    });

    group('users', () => {
      testCase('lists every user in the meeting, bots included, with bot set on each bot', () => {
        const harness = createHarness();
        const setMeetingUsers = member(harness, 'setMeetingUsers');
        const { result } = renderHook(() => harness.host.useUsersBasicInfo());
        const users: HostUserBasicInfo[] = [
          { userId: 'w_person', extId: 'person', name: 'Person', isModerator: true, bot: false },
          { userId: 'w_bot', extId: 'bot', name: 'Bot', isModerator: false, bot: true },
        ];
        act(() => setMeetingUsers(users));
        expect(result.current.loading).toBe(false);
        expect(result.current.data?.user).toHaveLength(2);
        expect(result.current.data?.user).toEqual(expect.arrayContaining(users));
      });
    });

    group('locale', () => {
      it('updates when the app language changes', () => {
        const harness = createHarness();
        const { result } = renderHook(() => harness.host.useLocale());
        act(() => harness.setLocale('pt-BR'));
        expect(result.current).toBe('pt-BR');
        act(() => harness.setLocale('es'));
        expect(result.current).toBe('es');
      });

      testCase('turns an app language written with an underscore (pt_BR) into a BCP 47 tag (pt-BR)', () => {
        const harness = createHarness();
        const setAppLanguage = member(harness, 'setAppLanguage');
        const { result } = renderHook(() => harness.host.useLocale());
        act(() => setAppLanguage('pt_BR'));
        expect(result.current).toBe('pt-BR');
      });
    });

    group('settings', () => {
      testCase('serves the plugin settings from the copy loaded at join, with no new subscription', () => {
        const harness = createHarness();
        const setJoinSettings = member(harness, 'setJoinSettings');
        const subscriptionTotal = member(harness, 'subscriptionTotal');
        const settings = { greeting: 'hello', mobile: { enabled: true } };
        setJoinSettings(settings);
        const before = subscriptionTotal();
        const { result } = renderHook(() => harness.host.usePluginSettings());
        expect(result.current).toEqual({ loading: false, data: settings });
        expect(subscriptionTotal()).toBe(before);
      });
    });

    group('custom subscription', () => {
      const watch = (harness: HostHarness, variables: Record<string, unknown>, query = QUERY) => {
        const seen: GraphqlResult<unknown>[] = [];
        const view = renderHook((props: { query: string; variables: Record<string, unknown> }) => {
          const result = harness.host.useCustomSubscription(props.query, { variables: props.variables });
          seen.push(result);
          return result;
        }, { initialProps: { query, variables } });
        return { ...view, seen };
      };

      testCase('subscribes again only when the query text, or the variables JSON with sorted top-level keys, changes', () => {
        const harness = createHarness();
        const count = member(harness, 'subscriptionCount');
        const view = watch(harness, { a: 1, b: 2 });
        expect(count(QUERY)).toBe(1);
        view.rerender({ query: QUERY, variables: { b: 2, a: 1 } });
        expect(count(QUERY)).toBe(1);
        view.rerender({ query: QUERY, variables: { a: 1, b: 3 } });
        expect(count(QUERY)).toBe(2);
        view.rerender({ query: `${QUERY} `, variables: { a: 1, b: 3 } });
        expect(count(`${QUERY} `)).toBe(1);
      });

      testCase('returns the previous result, then loading with no data, then the new data after its arguments change', () => {
        const harness = createHarness();
        const set = member(harness, 'setSubscriptionResult');
        const view = watch(harness, { id: 1 });
        act(() => set(QUERY, { id: 1 }, { loading: false, data: 'one' }));
        const before = view.seen.length;
        view.rerender({ query: QUERY, variables: { id: 2 } });
        expect(view.seen[before]).toEqual({ loading: false, data: 'one' });
        expect(view.result.current).toEqual({ loading: true });
        act(() => set(QUERY, { id: 2 }, { loading: false, data: 'two' }));
        expect(view.result.current).toEqual({ loading: false, data: 'two' });
      });

      testCase('goes straight to the new data when another hook already holds the new arguments', () => {
        const harness = createHarness();
        const set = member(harness, 'setSubscriptionResult');
        watch(harness, { id: 2 });
        act(() => set(QUERY, { id: 2 }, { loading: false, data: 'two' }));
        const view = watch(harness, { id: 1 });
        act(() => set(QUERY, { id: 1 }, { loading: false, data: 'one' }));
        const before = view.seen.length;
        view.rerender({ query: QUERY, variables: { id: 2 } });
        expect(view.seen.slice(before).some((result) => result.loading)).toBe(false);
        expect(view.result.current).toEqual({ loading: false, data: 'two' });
      });
    });

    group('custom mutation', () => {
      testCase('sets the trigger only once it can send the mutation', () => {
        const harness = createHarness();
        const setCanSend = member(harness, 'setCanSend');
        setCanSend(false);
        const { result } = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        expect(result.current[0]).toBeNull();
        act(() => setCanSend(true));
        expect(result.current[0]).not.toBeNull();
      });

      it('resolves when the mutation was sent', async () => {
        const harness = createHarness();
        const { result } = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        await waitFor(() => expect(result.current[0]).not.toBeNull());
        await act(async () => {
          await expect(triggerOf(result.current)({ variables: { value: 'a' } })).resolves.toBeUndefined();
        });
        expect(result.current[1].error).toBeUndefined();
      });

      it("shares the mutation state among a plugin's hooks with the same mutation", async () => {
        const harness = createHarness();
        const failure = new Error('refused');
        harness.failMutation(MUTATION, failure);
        const first = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        const second = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        const other = renderHook(() => harness.host.useCustomMutation<{ value: string }>(OTHER_MUTATION));
        await waitFor(() => expect(first.result.current[0]).not.toBeNull());
        let sent: Promise<void> = Promise.resolve();
        act(() => { sent = triggerOf(first.result.current)({ variables: { value: 'a' } }); });
        await waitFor(() => expect(second.result.current[1].loading).toBe(true));
        await act(async () => { await sent; });
        await waitFor(() => expect(second.result.current[1]).toEqual({ loading: false, error: failure }));
        expect(other.result.current[1]).toEqual({ loading: false });
      });

      it("resets the mutation state when the plugin's last hook with that mutation unmounts", async () => {
        const harness = createHarness();
        const failure = new Error('refused');
        harness.failMutation(MUTATION, failure);
        const first = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        const second = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        await waitFor(() => expect(first.result.current[0]).not.toBeNull());
        await act(async () => { await triggerOf(first.result.current)({ variables: { value: 'a' } }); });
        await waitFor(() => expect(second.result.current[1]).toEqual({ loading: false, error: failure }));

        first.unmount();
        const third = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        expect(third.result.current[1]).toEqual({ loading: false, error: failure });

        second.unmount();
        third.unmount();
        const remounted = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        expect(remounted.result.current[1]).toEqual({ loading: false });
      });

      it("drops a call through a kept trigger once the plugin's last hook with that mutation unmounted", async () => {
        const harness = createHarness();
        harness.failMutation(MUTATION, new Error('refused'));
        const first = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        await waitFor(() => expect(first.result.current[0]).not.toBeNull());
        const kept = triggerOf(first.result.current);
        first.unmount();
        const errorsBefore = harness.errorLogCount();
        await act(async () => { await kept({ variables: { value: 'a' } }); });

        const later = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        expect(later.result.current[1]).toEqual({ loading: false });
        await waitFor(() => expect(later.result.current[0]).not.toBeNull());
        harness.failMutation(MUTATION, undefined);
        await act(async () => { await triggerOf(later.result.current)({ variables: { value: 'b' } }); });
        await waitFor(() => expect(later.result.current[1]).toEqual({ loading: false }));
        // A sent call with an error set is logged by the time a later call ends.
        expect(harness.errorLogCount()).toBe(errorsBefore);
      });

      testCase("never shows another plugin's calls in a plugin's mutation state", async () => {
        const harness = createHarness();
        const other = member(harness, 'otherPluginHost')();
        harness.failMutation(MUTATION, new Error('refused'));
        const mine = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        const theirs = renderHook(() => other.useCustomMutation<{ value: string }>(MUTATION));
        await waitFor(() => expect(theirs.result.current[0]).not.toBeNull());
        await act(async () => { await triggerOf(theirs.result.current)({ variables: { value: 'a' } }); });
        await waitFor(() => expect(theirs.result.current[1].loading).toBe(false));
        expect(mine.result.current[1]).toEqual({ loading: false });
      });

      it('never rejects: a failure is logged and shows in the mutation state', async () => {
        const harness = createHarness();
        const failure = new Error('refused');
        harness.failMutation(MUTATION, failure);
        const { result } = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        await waitFor(() => expect(result.current[0]).not.toBeNull());
        const errorsBefore = harness.errorLogCount();
        await act(async () => {
          await expect(triggerOf(result.current)({ variables: { value: 'a' } })).resolves.toBeUndefined();
        });
        await waitFor(() => expect(harness.errorLogCount()).toBe(errorsBefore + 1));
        expect(result.current[1].error).toBe(failure);
      });

      it.each([
        ['succeeded', undefined],
        ['failed', new Error('refused')],
      ])('turns loading false only once it knows the call %s, and sets error with it', async (_outcome, failure) => {
        const harness = createHarness();
        if (failure !== undefined) harness.failMutation(MUTATION, failure);
        const { result } = renderHook(() => harness.host.useCustomMutation<{ value: string }>(MUTATION));
        await waitFor(() => expect(result.current[0]).not.toBeNull());
        await act(async () => {
          await triggerOf(result.current)({ variables: { value: 'a' } });
        });
        await waitFor(() => expect(result.current[1].loading).toBe(false));
        expect(result.current[1].error).toBe(failure);
      });
    });

    group('data channel', () => {
      // An entry of the plugin's channel, created at this time (ms since the epoch).
      const entry = (
        harness: HostHarness,
        entryId: string,
        createdAt: number,
        { updatedAt = createdAt, payload = { entryId } }: { updatedAt?: number; payload?: unknown } = {},
      ): DataChannelEntry<unknown> => ({
        entryId,
        createdAt: new Date(createdAt).toISOString(),
        updatedAt: new Date(updatedAt).toISOString(),
        createdBy: 'w_conformance',
        channelName: CHANNEL,
        subChannelName: SUB_CHANNEL,
        pluginName: harness.host.pluginName,
        toRoles: [],
        payloadJson: payload,
      });
      const read = (harness: HostHarness, mode: DataChannelMode = ALL_ITEMS) => {
        const seen: GraphqlResult<readonly DataChannelEntry<unknown>[]>[] = [];
        const view = renderHook(() => {
          const channel = harness.host.useDataChannel<unknown>(CHANNEL, mode);
          seen.push(channel.data);
          return channel;
        });
        return { ...view, seen };
      };
      const ids = (result: GraphqlResult<readonly DataChannelEntry<unknown>[]>) => result.data?.map((e) => e.entryId);
      const set = (harness: HostHarness, entries: readonly DataChannelEntry<unknown>[]) => {
        const setEntries = member(harness, 'setChannelEntries');
        act(() => setEntries(CHANNEL, SUB_CHANNEL, entries));
      };

      testCase('sets pushEntry only once it can write, and drops a replace or delete made before then with a debug log', async () => {
        const harness = createHarness();
        const setCanSend = member(harness, 'setCanSend');
        const writes = member(harness, 'channelWrites');
        const debugLogCount = member(harness, 'debugLogCount');
        act(() => setCanSend(false));
        const view = read(harness);
        expect(view.result.current.pushEntry).toBeUndefined();
        const before = debugLogCount();
        act(() => view.result.current.replaceEntry('entry', { replaced: true }));
        act(() => view.result.current.deleteEntry(['entry']));
        expect(writes()).toEqual([]);
        expect(debugLogCount()).toBe(before + 2);
        act(() => setCanSend(true));
        await waitFor(() => expect(view.result.current.pushEntry).toBeDefined());
        act(() => pushOf(view.result.current)({ pushed: true }));
        expect(writes()).toEqual([{ type: 'push', channelName: CHANNEL, subChannelName: SUB_CHANNEL, payload: { pushed: true } }]);
      });

      testCase('returns entries newest first by createdAt', () => {
        const harness = createHarness();
        const now = Date.now();
        const view = read(harness);
        set(harness, [entry(harness, 'a', now - 3000), entry(harness, 'c', now - 1000), entry(harness, 'b', now - 2000)]);
        expect(ids(view.result.current.data)).toEqual(['c', 'b', 'a']);
      });

      testCase('stays loading until the first data or an error, and never returns an empty list before it', () => {
        const harness = createHarness();
        const view = read(harness);
        expect(view.result.current.data).toEqual({ loading: true });
        set(harness, []);
        expect(view.result.current.data).toEqual({ loading: false, data: [] });
        expect(view.seen.slice(0, -1).every((r) => r.loading && r.data === undefined)).toBe(true);

        const failing = createHarness();
        const failed = read(failing);
        const failure = new Error('refused');
        act(() => member(failing, 'failChannelRead')(CHANNEL, SUB_CHANNEL, failure));
        expect(failed.result.current.data.loading).toBe(false);
        expect(failed.result.current.data.error).toBe(failure);
        expect(failed.seen.every((r) => r.data === undefined)).toBe(true);
      });

      testCase('delivers every entry on each update in the all-items mode', () => {
        const harness = createHarness();
        const now = Date.now();
        const view = read(harness, ALL_ITEMS);
        set(harness, [entry(harness, 'a', now - 2000)]);
        expect(ids(view.result.current.data)).toEqual(['a']);
        set(harness, [entry(harness, 'a', now - 2000), entry(harness, 'b', now - 1000)]);
        expect(new Set(ids(view.result.current.data))).toEqual(new Set(['a', 'b']));
        set(harness, [entry(harness, 'b', now - 1000)]);
        expect(ids(view.result.current.data)).toEqual(['b']);
      });

      testCase('delivers every entry first, then only the entries each update added or replaced, in the latest-item mode', () => {
        const harness = createHarness();
        const now = Date.now();
        const a = entry(harness, 'a', now - 3000);
        const b = entry(harness, 'b', now - 2000);
        const view = read(harness, LATEST_ITEM);
        set(harness, [a, b]);
        expect(ids(view.result.current.data)).toEqual(['b', 'a']);
        const c = entry(harness, 'c', now - 1000);
        set(harness, [a, b, c]);
        expect(ids(view.result.current.data)).toEqual(['c']);
        const replaced = entry(harness, 'a', now - 3000, { updatedAt: now, payload: { replaced: true } });
        set(harness, [replaced, b, c]);
        expect(view.result.current.data.data).toEqual([replaced]);
      });

      testCase("delivers the channel's newest entry after any delete in the latest-item mode", () => {
        const harness = createHarness();
        const now = Date.now();
        const [a, b, c] = [entry(harness, 'a', now - 3000), entry(harness, 'b', now - 2000), entry(harness, 'c', now - 1000)];
        const view = read(harness, LATEST_ITEM);
        set(harness, [a, b, c]);
        set(harness, [a, b, c, entry(harness, 'd', now)]);
        expect(ids(view.result.current.data)).toEqual(['d']);
        set(harness, [a, b, c]);
        expect(ids(view.result.current.data)).toEqual(['c']);
        // A replace makes a the delivery, so the next one shows the delete's own effect.
        const replaced = entry(harness, 'a', now - 3000, { updatedAt: now, payload: { replaced: true } });
        set(harness, [replaced, b, c]);
        expect(ids(view.result.current.data)).toEqual(['a']);
        set(harness, [replaced, c]);
        expect(ids(view.result.current.data)).toEqual(['c']);
      });

      testCase('delivers only entries created at or after the moment the hook subscribed, by the device clock, in the new-items mode', () => {
        const harness = createHarness();
        const now = Date.now();
        const old = entry(harness, 'old', now - HOUR_MS);
        const view = read(harness, NEW_ITEMS);
        set(harness, [old]);
        expect(view.result.current.data).toEqual({ loading: false, data: [] });
        const fresh = entry(harness, 'fresh', now + HOUR_MS);
        set(harness, [old, fresh]);
        expect(ids(view.result.current.data)).toEqual(['fresh']);
        // A replace of an older entry is not new.
        set(harness, [entry(harness, 'old', now - HOUR_MS, { updatedAt: now + HOUR_MS }), fresh]);
        expect(ids(view.result.current.data)).toEqual(['fresh']);
        // A replace of an entry created after the subscribe is.
        const replaced = entry(harness, 'fresh', now + HOUR_MS, { updatedAt: now + 2 * HOUR_MS, payload: { replaced: true } });
        set(harness, [entry(harness, 'old', now - HOUR_MS, { updatedAt: now + HOUR_MS }), replaced]);
        expect(view.result.current.data.data).toEqual([replaced]);
      });

      testCase('delivers nothing for a delete that leaves entries in the channel, in the new-items mode', () => {
        const harness = createHarness();
        const now = Date.now();
        const [first, second] = [entry(harness, 'first', now + HOUR_MS), entry(harness, 'second', now + 2 * HOUR_MS)];
        const view = read(harness, NEW_ITEMS);
        set(harness, []);
        set(harness, [first, second]);
        const delivered = view.result.current.data;
        expect(new Set(ids(delivered))).toEqual(new Set(['first', 'second']));
        set(harness, [second]);
        expect(view.result.current.data).toBe(delivered);
      });

      testCase('delivers an empty list on a reset, or when deletes empty the channel, in the latest-item and new-items modes', () => {
        const harness = createHarness();
        const now = Date.now();
        const old = entry(harness, 'old', now - HOUR_MS);
        const fresh = entry(harness, 'fresh', now + HOUR_MS);
        const latest = read(harness, LATEST_ITEM);
        const fromNow = read(harness, NEW_ITEMS);
        set(harness, [old]);
        set(harness, [old, fresh]);
        expect(ids(fromNow.result.current.data)).toEqual(['fresh']);
        set(harness, []);
        expect(latest.result.current.data).toEqual({ loading: false, data: [] });
        expect(fromNow.result.current.data).toEqual({ loading: false, data: [] });
      });

      testCase("shares one reader among the hooks of a plugin that read one channel, sub-channel and mode: a later hook gets the last delivery and the first hook's subscribe time", async () => {
        const harness = createHarness();
        const now = Date.now();
        const [a, b] = [entry(harness, 'a', now - 3000), entry(harness, 'b', now - 2000)];
        read(harness, LATEST_ITEM);
        set(harness, [a, b]);
        set(harness, [a, b, entry(harness, 'c', now - 1000)]);
        const later = read(harness, LATEST_ITEM);
        expect(ids(later.seen[0])).toEqual(['c']);

        const first = read(harness, NEW_ITEMS);
        const subscribedBy = Date.now();
        await new Promise((resolve) => { setTimeout(resolve, 50); });
        const second = read(harness, NEW_ITEMS);
        // Created after the first hook subscribed, and before the second one did.
        const between = entry(harness, 'between', subscribedBy + 25);
        set(harness, [a, b, entry(harness, 'c', now - 1000), between]);
        expect(ids(first.result.current.data)).toEqual(['between']);
        expect(ids(second.result.current.data)).toEqual(['between']);
      });

      testCase('sends nothing to the hooks already mounted when another hook of the same reader mounts', () => {
        const harness = createHarness();
        const view = read(harness);
        set(harness, [entry(harness, 'a', Date.now())]);
        const renders = view.seen.length;
        read(harness);
        expect(view.seen.length).toBe(renders);
      });
    });

    group('actions sheet', () => {
      const item = (id: string, label: string, pending?: boolean): ActionsSheetItem => ({
        type: 'selector',
        id,
        icon: 'translate',
        label,
        value: 'a',
        options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }],
        pending,
        onChange: () => {},
      });

      testCase('keeps the first item with an id, and logs and drops each later item with that id', () => {
        const harness = createHarness();
        const logs = member(harness, 'logCount');
        harness.host.setActionsSheetItems([item('x', 'First'), item('y', 'Other')]);
        const before = logs();
        harness.host.setActionsSheetItems([
          item('x', 'First'), item('y', 'Other'), item('x', 'Second'), item('x', 'Third'),
        ]);
        expect(member(harness, 'actionsSheetItems')().map((kept) => kept.label)).toEqual(['First', 'Other']);
        expect(logs()).toBeGreaterThanOrEqual(before + 2);
      });

      testCase('opens a selector even when the actions sheet is closed', () => {
        const harness = createHarness();
        harness.host.setActionsSheetItems([item('x', 'Item')]);
        harness.host.openSelector('x');
        expect(member(harness, 'openedSelectors')()).toEqual(['x']);
      });

      testCase('logs and ignores openSelector for an id with no selector item, or a pending one', () => {
        const harness = createHarness();
        const logs = member(harness, 'logCount');
        harness.host.setActionsSheetItems([item('x', 'Item'), item('busy', 'Busy', true)]);
        const before = logs();
        harness.host.openSelector('missing');
        const afterMissing = logs();
        harness.host.openSelector('busy');
        expect(member(harness, 'openedSelectors')()).toEqual([]);
        expect(afterMissing).toBeGreaterThan(before);
        expect(logs()).toBeGreaterThan(afterMissing);
      });
    });

    group('dialogs', () => {
      it('keeps every dialog asked for, in order', () => {
        const harness = createHarness();
        harness.host.dialogs.info({ id: 'first', title: 'First', body: 'Body' });
        harness.host.dialogs.confirm({
          id: 'second', title: 'Second', body: ['Body'], actions: [OK_ACTION],
        });
        expect(harness.dialogIds()).toEqual(['first', 'second']);
      });

      it('drops a confirm dialog with no buttons or no actions list and logs an error', () => {
        const harness = createHarness();
        const errorsBefore = harness.errorLogCount();
        harness.host.dialogs.confirm({
          id: 'empty',
          title: 'Empty',
          body: ['Body'],
          // @ts-expect-error The type needs a button; a plugin that bypasses the type can send none.
          actions: [],
        });
        // @ts-expect-error The type needs actions; a plugin that bypasses the type can leave them out.
        harness.host.dialogs.confirm({ id: 'missing', title: 'Missing', body: ['Body'] });
        expect(harness.dialogIds()).toEqual([]);
        expect(harness.errorLogCount()).toBe(errorsBefore + 2);
      });

      it('replaces a dialog shown or queued with the same id in place', () => {
        const harness = createHarness();
        const pressed: string[] = [];
        const ask = (id: string, label: string): void => harness.host.dialogs.confirm({
          id,
          title: id,
          body: ['Body'],
          actions: [{ label, kind: 'primary', onPress: () => { pressed.push(label); } }],
        });
        ask('first', 'A');
        ask('second', 'B');
        harness.host.dialogs.info({ id: 'third', title: 'Third', body: 'Body' });
        ask('second', 'C');
        ask('first', 'D');
        expect(harness.dialogIds()).toEqual(['first', 'second', 'third']);
        harness.pressDialogAction('first', 0);
        harness.pressDialogAction('second', 0);
        expect(pressed).toEqual(['D', 'C']);
      });

      it('closes the dialog before it calls the pressed action', () => {
        const harness = createHarness();
        const seen: (readonly string[])[] = [];
        harness.host.dialogs.confirm({
          id: 'ask',
          title: 'Ask',
          body: ['Body'],
          actions: [
            OK_ACTION,
            { label: 'Not now', kind: 'link', onPress: () => { seen.push(harness.dialogIds()); } },
          ],
        });
        harness.pressDialogAction('ask', 1);
        expect(seen).toEqual([[]]);
        expect(harness.dialogIds()).toEqual([]);
      });

      it('closes only the dialog with the given id, shown or queued', () => {
        const harness = createHarness();
        harness.host.dialogs.info({ id: 'first', title: 'First', body: 'Body' });
        harness.host.dialogs.info({ id: 'second', title: 'Second', body: 'Body' });
        harness.host.dialogs.info({ id: 'third', title: 'Third', body: 'Body' });
        harness.host.dialogs.close('second');
        expect(harness.dialogIds()).toEqual(['first', 'third']);
        harness.host.dialogs.close('first');
        expect(harness.dialogIds()).toEqual(['third']);
      });

      it.todo('shows a queued dialog only after the one before it closes');
      it.todo('drops a confirm dialog whose isStillRelevant returns false when its turn comes');
      it.todo('closes a dialog the user dismisses without a button, and calls no action');
    });

    group('notices', () => {
      testCase('shows a plugin notice after an app notice, never in its place', () => {
        const harness = createHarness();
        const showAppNotice = member(harness, 'showAppNotice');
        const hideAppNotice = member(harness, 'hideAppNotice');
        const noticeTexts = member(harness, 'noticeTexts');
        const settleNotices = member(harness, 'settleNotices');

        showAppNotice();
        harness.host.notify({ message: 'Plugin notice' });
        settleNotices();
        expect(noticeTexts()).toEqual([]);

        hideAppNotice();
        settleNotices();
        expect(noticeTexts()).toEqual(['Plugin notice']);

        showAppNotice();
        expect(noticeTexts()).toEqual([]);
      });
    });

    group('logger', () => {
      it('accepts a record at every level', () => {
        const { host } = createHarness();
        (['debug', 'info', 'warn', 'error'] as const).forEach((level) => {
          expect(() => host.logger[level]({ logCode: 'conformance_log' }, 'message')).not.toThrow();
        });
      });
    });
  });
}

/**
 * What the loader cases need from a host that loads plugin definitions, as a meeting
 * starts. The mock host loads none: a plugin test passes its own definition to it.
 */
export interface LoaderHarness {
  /** Loads the plugins as a meeting starts, and returns the names of those loaded. */
  load(definitions: readonly MobilePluginDefinition[]): readonly string[];
  /** How many warn and error records the host has logged. */
  problemLogCount(): number;
}

// Ranges in npm's grammar that include the host version, whatever it is. For a release
// version they add x-ranges, which never include a pre-release.
const [MAJOR, MINOR] = HOST_API_VERSION.split('.');
const MATCHING_RANGES = [
  HOST_API_VERSION,
  `=${HOST_API_VERSION}`,
  `>=${HOST_API_VERSION}`,
  `${HOST_API_VERSION} - ${HOST_API_VERSION}`,
  `>=${HOST_API_VERSION} <99999.0.0`,
  `^${HOST_API_VERSION}`,
  `~${HOST_API_VERSION}`,
  `99999.0.0 || ${HOST_API_VERSION}`,
  ...(HOST_API_VERSION.includes('-') ? [] : [`${MAJOR}.${MINOR}.x`, `${MAJOR}.x`]),
];

const definitionNamed = (name: string, requiredHostApi = HOST_API_VERSION) => definePlugin({
  name,
  requiredHostApi,
  create: () => ({}),
});

/** The cases every host that loads plugin definitions must pass. */
export function describeLoaderConformance(name: string, createHarness: () => LoaderHarness): void {
  describe(`loader conformance: ${name}`, () => {
    describe('identity', () => {
      it("gives the plugin the definition's name as pluginName", () => {
        const names: string[] = [];
        const definition = definePlugin({
          name: 'ConformanceNamedPlugin',
          requiredHostApi: HOST_API_VERSION,
          create: (host: MobilePluginHost) => {
            names.push(host.pluginName);
            return {};
          },
        });
        createHarness().load([definition]);
        expect(names).toEqual(['ConformanceNamedPlugin']);
      });
    });

    describe('host API range', () => {
      it("loads a plugin whose range, in npm's full grammar, matches the host version", () => {
        const harness = createHarness();
        const definitions = MATCHING_RANGES.map((range, i) => definitionNamed(`Matching${i}`, range));
        expect(harness.load(definitions)).toEqual(definitions.map((d) => d.name));
        expect(harness.problemLogCount()).toBe(0);
      });

      it('skips and logs a plugin whose range does not match the host version', () => {
        const harness = createHarness();
        let created = 0;
        const tooNew = definePlugin({
          name: 'TooNew',
          requiredHostApi: '>=99999.0.0',
          create: () => { created += 1; return {}; },
        });
        expect(harness.load([tooNew])).toEqual([]);
        expect(created).toBe(0);
        expect(harness.problemLogCount()).toBeGreaterThan(0);
      });

      it.todo('lets a pre-release host version satisfy only a range naming a pre-release of the same major.minor.patch');
    });
  });
}
