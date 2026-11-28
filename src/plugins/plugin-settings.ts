import type { GraphqlResult } from '@mconf/bbb-mobile-plugin-api';
import { pluginSettings } from './activation';

const NO_SETTINGS: GraphqlResult<never> = Object.freeze({ loading: false });

// A plugin's usePluginSettings: its block of the client settings the app downloaded at
// join. Those are set before any part renders and do not change, so the hook needs no
// subscription. The plugin gets a copy, made once per client settings object, so a
// change it makes does not reach the app's settings.
export const createUsePluginSettings = (pluginName: string, getClientSettings: () => unknown) => {
  const cache = new WeakMap<object, GraphqlResult<unknown>>();
  return <S>(): GraphqlResult<S> => {
    const root = getClientSettings();
    if (typeof root !== 'object' || root === null) return NO_SETTINGS;
    let result = cache.get(root);
    if (!result) {
      const settings = pluginSettings(root, pluginName);
      // The client settings are JSON from the server.
      result = settings === undefined
        ? NO_SETTINGS
        : Object.freeze({ loading: false, data: JSON.parse(JSON.stringify(settings)) });
      cache.set(root, result);
    }
    return result as GraphqlResult<S>;
  };
};
