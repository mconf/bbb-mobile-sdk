import { HOST_API_VERSION, definePlugin, type MobilePluginHost } from '@mconf/bbb-mobile-plugin-api';
import { createPluginRegistry } from '../../../src/plugins/registry';
import { createPluginGraphqlState } from '../../../src/plugins/graphql-state';
import { createCustomSubscriptions } from '../../../src/plugins/custom-subscriptions';
import { DATA_CHANNEL_READS, DATA_CHANNEL_WRITES } from '../../../src/plugins/data-channels';
import { USERS_BASIC_INFO_QUERY } from '../../../src/plugins/users-basic-info';
import { createPluginLocaleState } from '../../../src/plugins/locale';
import { createPluginActionsSheetState } from '../../../src/plugins/actions-sheet';
import { NOTICE_SETTLE_MS, createPluginNoticesState } from '../../../src/plugins/notices';
import type { HostLog, HostLogLevel } from '../../../src/plugins/log';
import { createFakeTransport } from './fake-transport';
import { createManualScheduler } from './manual-scheduler';
import {
  describeHostConformance,
  describeLoaderConformance,
  type ChannelWrite,
  type HostHarness,
  type LoaderHarness,
} from '../conformance/suite';

// The conformance cases against the app's plugin host (see registry.test.ts). It runs
// only the groups whose members the host provides; the other members throw.

const recorder = () => {
  const levels: HostLogLevel[] = [];
  const log: HostLog = (level) => { levels.push(level); };
  return { log, count: (...wanted: HostLogLevel[]) => levels.filter((l) => wanted.includes(l)).length };
};

const unsupported = (what: string) => (): never => {
  throw new Error(`the SDK host harness does not support ${what} yet`);
};

describeHostConformance('SDK host', (): HostHarness => {
  const { log, count } = recorder();
  // Two plugins of one App on a fake transport, connected.
  const fake = createFakeTransport();
  const state = createPluginGraphqlState();
  state.setTransport(fake.transport);
  state.setConnected(true);
  const locale = createPluginLocaleState('en');
  let clientSettings: unknown = { public: { plugins: [] } };
  // The actions sheet is never opened: a list opens on its own, as with the sheet closed.
  const openedSelectors: string[] = [];
  const actionsSheet = createPluginActionsSheetState(log, {
    openList: ({ pluginName, itemId }) => {
      if (pluginName === 'ConformancePlugin') openedSelectors.push(itemId);
      return true;
    },
  });
  // One bar mounted, the user in the meeting and both plugins active, so a notice waits
  // only for the app's own.
  const clock = createManualScheduler();
  const notices = createPluginNoticesState(log, {
    scheduler: clock.scheduler,
    getActivation: () => ({ settled: true, active: [{ name: 'ConformancePlugin' }, { name: 'OtherPlugin' }] }),
  });
  notices.setAppState({ busy: false, loggedIn: true });
  notices.mountBar();
  const hosts = new Map<string, MobilePluginHost>();
  const plugin = (name: string) => definePlugin({
    name,
    requiredHostApi: HOST_API_VERSION,
    create: (h) => { hosts.set(name, h); return {}; },
  });
  createPluginRegistry([plugin('ConformancePlugin'), plugin('OtherPlugin')], {
    isBreakout: false,
    log,
    graphql: { state, subscriptions: createCustomSubscriptions(state, log) },
    useLocale: locale.useLocale,
    getClientSettings: () => clientSettings,
    actionsSheet,
    notices,
  });
  const host = hosts.get('ConformancePlugin');
  const other = hosts.get('OtherPlugin');
  if (!host || !other) throw new Error('the SDK host did not create the plugins');
  return {
    host,
    setLocale: (value) => locale.set(value),
    failMutation: (mutation, error) => fake.failMutation(mutation, error),
    errorLogCount: () => count('error'),
    dialogIds: unsupported('dialogIds'),
    pressDialogAction: unsupported('pressDialogAction'),
    setSubscriptionResult: (query, variables, result) => fake.push(query, variables, result),
    subscriptionCount: (query) => fake.subscriptionCount(query),
    // The socket opened before the case starts, so only the client can be missing.
    setCanSend: (canSend) => state.setTransport(canSend ? fake.transport : null),
    otherPluginHost: () => other,
    // The server's entries, sent as both views would: every entry public, no private one.
    setChannelEntries: (channelName, subChannelName, entries) => {
      const variables = { pluginName: host.pluginName, channelName, subChannelName };
      const rows = entries.map((entry) => ({
        ...entry,
        toRoles: entry.toRoles.length > 0 ? entry.toRoles : null,
        __typename: 'pluginDataChannelEntry_public',
      }));
      fake.push(DATA_CHANNEL_READS.public, variables, { loading: false, data: { pluginDataChannelEntry_public: rows } });
      fake.push(DATA_CHANNEL_READS.private, variables, { loading: false, data: { pluginDataChannelEntry_private: [] } });
    },
    failChannelRead: (channelName, subChannelName, error) => {
      const variables = { pluginName: host.pluginName, channelName, subChannelName };
      fake.push(DATA_CHANNEL_READS.public, variables, { loading: false, error });
    },
    channelWrites: () => fake.sent.flatMap(({ mutation, variables }): ChannelWrite[] => {
      const v = variables as Record<string, unknown> & { channelName: string; subChannelName: string };
      const channel = { channelName: v.channelName, subChannelName: v.subChannelName };
      if (mutation === DATA_CHANNEL_WRITES.push) return [{ type: 'push', ...channel, payload: v.payloadJson }];
      if (mutation === DATA_CHANNEL_WRITES.replace) {
        return [{ type: 'replace', ...channel, entryId: String(v.entryId), payload: v.payloadJson }];
      }
      if (mutation === DATA_CHANNEL_WRITES.delete) return [{ type: 'delete', ...channel, entryIds: [String(v.entryId)] }];
      if (mutation === DATA_CHANNEL_WRITES.reset) return [{ type: 'delete', ...channel, entryIds: ['RESET_DATA_CHANNEL'] }];
      return [];
    }),
    debugLogCount: () => count('debug'),
    // The rows as the server sends them.
    setMeetingUsers: (users) => fake.push(USERS_BASIC_INFO_QUERY, undefined, {
      loading: false,
      data: { user: users.map((user) => ({ ...user, __typename: 'user' })) },
    }),
    setAppLanguage: (language) => locale.set(language),
    setJoinSettings: (settings) => {
      clientSettings = {
        public: { plugins: [{ name: 'OtherPlugin', settings: {} }, { name: 'ConformancePlugin', settings }] },
      };
    },
    subscriptionTotal: () => fake.subscribed.length,
    actionsSheetItems: () => actionsSheet.get()
      .filter((row) => row.pluginName === 'ConformancePlugin')
      .map((row) => row.item),
    openedSelectors: () => [...openedSelectors],
    logCount: () => count('debug', 'info', 'warn', 'error'),
    showAppNotice: () => notices.setAppState({ busy: true, loggedIn: true }),
    hideAppNotice: () => notices.setAppState({ busy: false, loggedIn: true }),
    noticeTexts: () => {
      const shown = notices.get();
      return shown ? [shown.message] : [];
    },
    settleNotices: () => clock.advance(NOTICE_SETTLE_MS),
  };
}, [
  'identity', 'users', 'locale', 'settings', 'logger', 'custom subscription', 'custom mutation', 'data channel',
  'actions sheet', 'notices',
]);

describeLoaderConformance('SDK host', (): LoaderHarness => {
  const { log, count } = recorder();
  return {
    load: (definitions) => createPluginRegistry(definitions, { isBreakout: false, log }).map((p) => p.name),
    problemLogCount: () => count('warn', 'error'),
  };
});
