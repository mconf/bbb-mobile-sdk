import { useSyncExternalStore } from 'react';

// The app's i18next language as a BCP 47 tag. The app names its languages with an
// underscore (pt_BR); BCP 47 uses a hyphen. No language, or i18next's own dev fallback,
// is English, the app's default.
export const bcp47 = (language: unknown): string => {
  if (typeof language !== 'string' || language === '' || language === 'dev') return 'en';
  return language.replace(/_/g, '-');
};

export interface PluginLocaleState {
  get(): string;
  subscribe(listener: () => void): () => void;
  // Takes the app's language as i18next has it.
  set(language: unknown): void;
  // What each plugin's host.useLocale() is.
  useLocale(): string;
}

// The app's language for one App mount. It changes only the host's copy: the app keeps
// its own value, which its language screen compares with its button ids.
export function createPluginLocaleState(initial: unknown): PluginLocaleState {
  let snapshot = bcp47(initial);
  const listeners = new Set<() => void>();
  const get = () => snapshot;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };

  return {
    get,
    subscribe,
    set(language) {
      const next = bcp47(language);
      if (next === snapshot) return;
      snapshot = next;
      listeners.forEach((listener) => listener());
    },
    useLocale: () => useSyncExternalStore(subscribe, get),
  };
}
