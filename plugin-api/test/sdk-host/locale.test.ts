import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOST_API_VERSION, type MobilePluginHost } from '@mconf/bbb-mobile-plugin-api';
import { bcp47, createPluginLocaleState } from '../../../src/plugins/locale';
import { createPluginRegistry } from '../../../src/plugins/registry';
import type { HostLog } from '../../../src/plugins/log';

describe('plugin host: locale', () => {
  it('writes the app language as a BCP 47 tag', () => {
    expect(bcp47('pt_BR')).toBe('pt-BR');
    expect(bcp47('es_419')).toBe('es-419');
    expect(bcp47('zh_Hant_TW')).toBe('zh-Hant-TW');
    expect(bcp47('en')).toBe('en');
    expect(bcp47('pt-BR')).toBe('pt-BR');
  });

  it("gives en for no language, or i18next's dev fallback", () => {
    expect(bcp47('')).toBe('en');
    expect(bcp47(undefined)).toBe('en');
    expect(bcp47(null)).toBe('en');
    expect(bcp47('dev')).toBe('en');
  });

  it('starts from the language the App was built with, and updates on a change', () => {
    const state = createPluginLocaleState('pt_BR');
    const log: HostLog = () => {};
    const hosts: MobilePluginHost[] = [];
    createPluginRegistry([{ name: 'PluginA', requiredHostApi: HOST_API_VERSION, create: (h: MobilePluginHost) => { hosts.push(h); return {}; } }], {
      isBreakout: false, log, useLocale: state.useLocale,
    });
    const view = renderHook(() => hosts[0].useLocale());
    expect(view.result.current).toBe('pt-BR');
    act(() => state.set('es'));
    expect(view.result.current).toBe('es');
  });

  it('tells its listeners only of a real change', () => {
    const state = createPluginLocaleState('en');
    let calls = 0;
    state.subscribe(() => { calls += 1; });
    state.set('en');
    state.set('dev');
    expect(calls).toBe(0);
    state.set('pt_BR');
    state.set('pt-BR');
    expect(calls).toBe(1);
  });
});
