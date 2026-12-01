import type {
  Capabilities,
  GraphqlResult,
  HostCurrentUser,
  MobilePluginDefinition,
  MobilePluginHost,
  PluginLogger,
} from '@mconf/bbb-mobile-plugin-api';
import type { PluginActionsSheetState } from './actions-sheet';
import type { PluginNoticesState } from './notices';
import { createCustomMutations } from './custom-mutations';
import { createDataChannels } from './data-channels';
import { createUsePluginSettings } from './plugin-settings';
import { createUseUsersBasicInfo } from './users-basic-info';
import type { CustomSubscriptions } from './custom-subscriptions';
import type { PluginGraphqlState } from './graphql-state';
import type { HostLog, HostLogLevel } from './log';
import { HOST_API_VERSION } from './version';

const LEVELS: readonly HostLogLevel[] = ['debug', 'info', 'warn', 'error'];

const createPluginLogger = (pluginName: string, log: HostLog): PluginLogger => {
  const entries = LEVELS.map((level) => [
    level,
    (record: Parameters<HostLog>[1], message: string) => log(level, {
      logCode: record.logCode,
      extraInfo: { ...record.extraInfo, pluginName },
    }, message),
  ]);
  return Object.fromEntries(entries) as PluginLogger;
};

// Members this host version does not provide yet. Calling one throws, so a plugin
// that needs it fails at once instead of reading empty data.
const notAvailable = (member: string) => (): never => {
  throw new Error(`${member} is not available in this host version`);
};

// The App's pieces a plugin host reads; the app creates them with the instance.
export interface PluginHostServices {
  useCapabilities?: () => Capabilities;
  useCurrentUser?: () => GraphqlResult<HostCurrentUser>;
  // The client settings the app downloaded at join.
  getClientSettings?: () => unknown;
  useLocale?: () => string;
  graphql?: { state: PluginGraphqlState; subscriptions: CustomSubscriptions };
  actionsSheet?: PluginActionsSheetState;
  notices?: PluginNoticesState;
}

// The host object one plugin gets in create(). Members past its identity, its
// logger and the services the app passed in throw.
export function createPluginHost(
  definition: MobilePluginDefinition,
  log: HostLog,
  {
    useCapabilities, useCurrentUser, getClientSettings, useLocale, graphql, actionsSheet, notices,
  }: PluginHostServices = {},
): MobilePluginHost {
  const actionsSheetMembers = actionsSheet?.membersFor(definition.name);
  return {
    hostApiVersion: HOST_API_VERSION,
    pluginName: definition.name,
    useCurrentUser: useCurrentUser ?? notAvailable('useCurrentUser'),
    useUsersBasicInfo: graphql
      ? createUseUsersBasicInfo(graphql.subscriptions.hookFor(definition.name))
      : notAvailable('useUsersBasicInfo'),
    useCustomSubscription: graphql
      ? graphql.subscriptions.hookFor(definition.name)
      : notAvailable('useCustomSubscription'),
    useCustomMutation: graphql
      ? createCustomMutations(definition.name, graphql.state, log).useCustomMutation
      : notAvailable('useCustomMutation'),
    useDataChannel: graphql
      ? createDataChannels(definition.name, graphql.state, log).useDataChannel
      : notAvailable('useDataChannel'),
    usePluginSettings: getClientSettings
      ? createUsePluginSettings(definition.name, getClientSettings)
      : notAvailable('usePluginSettings'),
    useLocale: useLocale ?? notAvailable('useLocale'),
    useCapabilities: useCapabilities ?? notAvailable('useCapabilities'),
    setActionsSheetItems: actionsSheetMembers?.setActionsSheetItems ?? notAvailable('setActionsSheetItems'),
    openSelector: actionsSheetMembers?.openSelector ?? notAvailable('openSelector'),
    dialogs: {
      confirm: notAvailable('dialogs.confirm'),
      info: notAvailable('dialogs.info'),
      close: notAvailable('dialogs.close'),
    },
    notify: notices?.notifyFor(definition.name) ?? notAvailable('notify'),
    logger: createPluginLogger(definition.name, log),
  };
}
