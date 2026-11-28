import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOST_API_VERSION, type MobilePluginHost } from '@mconf/bbb-mobile-plugin-api';
import { createPluginRegistry } from '../../../src/plugins/registry';
import type { HostLog } from '../../../src/plugins/log';

const setup = (clientSettings: () => unknown) => {
  const log: HostLog = () => {};
  const hosts: MobilePluginHost[] = [];
  createPluginRegistry([{ name: 'PluginA', requiredHostApi: HOST_API_VERSION, create: (h: MobilePluginHost) => { hosts.push(h); return {}; } }], {
    isBreakout: false, log, getClientSettings: clientSettings,
  });
  return hosts[0];
};
const withPlugins = (plugins: unknown) => ({ public: { plugins } });

describe('plugin host: plugin settings', () => {
  it("gives the plugin's settings block, mobile included, from the first render", () => {
    const settings = { mobile: { enabled: true }, locales: ['pt-BR'] };
    const host = setup(() => withPlugins([{ name: 'Other', settings: {} }, { name: 'PluginA', settings }]));
    const seen: unknown[] = [];
    renderHook(() => { const result = host.usePluginSettings(); seen.push(result); return result; });
    expect(seen[0]).toEqual({ loading: false, data: settings });
  });

  it("keeps the same result while the client settings stay the same, and gives a copy that leaves the app's settings as they are", () => {
    const settings = { a: 1, nested: { b: 2 } };
    const root = withPlugins([{ name: 'PluginA', settings }]);
    const host = setup(() => root);
    const view = renderHook(() => host.usePluginSettings<{ a: number; nested: { b: number } }>());
    const before = view.result.current;
    view.rerender();
    expect(view.result.current).toBe(before);
    expect(Object.isFrozen(before)).toBe(true);
    const copy = before.data;
    if (!copy) throw new Error('no settings');
    copy.nested.b = 3;
    expect(settings.nested.b).toBe(2);
    expect(Object.isFrozen(settings)).toBe(false);
  });

  it('gives no data, not loading, when the plugin has no entry', () => {
    const host = setup(() => withPlugins([{ name: 'Other', settings: {} }]));
    expect(renderHook(() => host.usePluginSettings()).result.current).toEqual({ loading: false });
  });

  it('copes with client settings of any shape', () => {
    for (const root of [undefined, null, 'text', { public: null }, withPlugins('none'), withPlugins([null, 'x'])]) {
      const host = setup(() => root);
      expect(renderHook(() => host.usePluginSettings()).result.current).toEqual({ loading: false });
    }
    const host = setup(() => withPlugins([{ name: 'PluginA', settings: 'plain' }]));
    expect(renderHook(() => host.usePluginSettings()).result.current).toEqual({ loading: false, data: 'plain' });
  });
});
