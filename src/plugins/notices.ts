import { useSyncExternalStore } from 'react';
import type { Notice } from '@mconf/bbb-mobile-plugin-api';
import { errorInfo, type HostLog, type HostLogLevel } from './log';

// How long a notice that is not sticky stays on screen: the app's own toast delay.
export const NOTICE_DELAY_MS = 5000;
// How long the app's bar must stay free before a plugin notice shows. The bar reads free
// for one dispatch between two of the app's toasts. A raised hand or a reconnect notice
// comes back one render after the bar frees. This wait covers both.
export const NOTICE_SETTLE_MS = 500;
// The shortest time a notice stays when it comes back after it was taken off the bar.
export const NOTICE_RETURN_MIN_MS = 1000;
// The notices one plugin may have waiting.
export const NOTICE_QUEUE_LIMIT = 10;

// The app string read before an error notice's text.
export const PLUGIN_NOTICE_ERROR_KEY = 'mobileSdk.pluginNotice.error';

// What screen readers hear for a notice. Only the error label is translated, never the
// plugin's text.
export const spokenNotice = (
  { level, message }: Pick<ShownPluginNotice, 'level' | 'message'>,
  translate: (key: string) => string,
): string => (level === 'error' ? `${translate(PLUGIN_NOTICE_ERROR_KEY)}: ${message}` : message);

export interface NoticeScheduler {
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

// The part of the plugin activation the notices read.
export interface NoticeActivation {
  readonly settled: boolean;
  readonly active: readonly { readonly name: string }[];
}

export interface ShownPluginNotice {
  readonly id: number;
  readonly pluginName: string;
  readonly message: string;
  readonly level: 'info' | 'error';
  readonly sticky: boolean;
}

// What the notices need from the app's state.
export interface AppNoticeState {
  // An app notice is on screen, or one a toast displaced will come back.
  busy: boolean;
  loggedIn: boolean;
}

export interface PluginNoticesState {
  // The host's notify for one plugin. It never throws.
  notifyFor(pluginName: string): (notice: Notice) => void;
  // The notice to draw now, or null. The same object while it shows.
  get(): ShownPluginNotice | null;
  subscribe(listener: () => void): () => void;
  useShown(): ShownPluginNotice | null;
  setAppState(state: AppNoticeState): void;
  // Reads the plugin activation again, after it changed.
  refresh(): void;
  // Counts a mounted bar until the returned function is called.
  mountBar(): () => void;
  // Removes the shown notice with this id, as its close button does.
  close(id: number): void;
  dispose(): void;
}

export interface PluginNoticesOptions {
  scheduler?: NoticeScheduler;
  getActivation?: () => NoticeActivation | undefined;
  // Tells screen readers about a notice the first time it shows.
  announce?: (notice: ShownPluginNotice) => void;
}

const record = (value: unknown): Record<string, unknown> | undefined => (
  typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined
);

// Reads the app's Redux state: the notification bar slice and the session.
export const appNoticeStateFrom = (state: unknown): AppNoticeState => {
  const bar = record(record(state)?.notificationBar);
  const session = record(record(record(state)?.client)?.sessionState);
  return {
    busy: bar?.isShow === true || (bar?.displaced !== undefined && bar?.displaced !== null),
    loggedIn: session?.loggedIn === true,
  };
};

const defaultScheduler: NoticeScheduler = {
  // A clock that does not jump when the user or the network sets the device time.
  now: () => (typeof performance === 'undefined' ? Date.now() : performance.now()),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

interface Problem {
  key: string;
  level: HostLogLevel;
  logCode: string;
  extraInfo: Record<string, unknown>;
  message: string;
}

const invalid = (
  problem: string,
  extraInfo: Record<string, unknown>,
  message: string,
): Problem => ({
  key: problem,
  level: 'warn',
  logCode: 'plugin_host_notice_invalid',
  extraInfo: { problem, ...extraInfo },
  message,
});

// The plugins' notices for one App: one queue, shown one at a time while the app shows
// none of its own.
export function createPluginNoticesState(
  log: HostLog,
  {
    scheduler = defaultScheduler,
    getActivation = () => undefined,
    announce,
  }: PluginNoticesOptions = {},
): PluginNoticesState {
  let queue: ShownPluginNotice[] = [];
  let shown: ShownPluginNotice | null = null;
  let app: AppNoticeState = { busy: false, loggedIn: false };
  let bars = 0;
  let disposed = false;
  let nextId = 1;
  let settleTimer: unknown;
  let delayTimer: unknown;
  let barGoneTimer: unknown;
  let shownAt = 0;
  // The delay left to each notice that will come back to the bar.
  const timeLeft = new Map<number, number>();
  const announced = new Set<number>();
  const lastProblems = new Map<string, ReadonlySet<string>>();
  const listeners = new Set<() => void>();

  const failed = (error: unknown, pluginName?: string) => {
    log(
      'error',
      {
        logCode: 'plugin_host_notice_failed',
        extraInfo: { ...(pluginName ? { pluginName } : {}), ...errorInfo(error) },
      },
      pluginName ? `Plugin ${pluginName}: a notice failed` : 'A plugin notice failed'
    );
  };

  const changed = () => listeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      failed(error);
    }
  });

  const forget = (id: number) => {
    timeLeft.delete(id);
    announced.delete(id);
  };

  const dropWaiting = (keep: (notice: ShownPluginNotice) => boolean) => {
    queue.filter((notice) => !keep(notice)).forEach(({ id }) => forget(id));
    queue = queue.filter(keep);
  };

  const clear = (timer: unknown): undefined => {
    if (timer !== undefined) scheduler.clearTimeout(timer);
    return undefined;
  };

  const after = (ms: number, run: () => void) => scheduler.setTimeout(() => {
    try {
      run();
    } catch (error) {
      failed(error);
    }
  }, ms);

  const activeNames = (): Set<string> | undefined => {
    const activation = getActivation();
    return activation?.settled ? new Set(activation.active.map(({ name }) => name)) : undefined;
  };

  // The shown notice leaves the screen. Taken back, it is first in line again.
  const hide = ({ takeBack }: { takeBack: boolean }) => {
    if (!shown) return;
    if (!takeBack) {
      forget(shown.id);
    } else {
      if (!shown.sticky) {
        const before = timeLeft.get(shown.id) ?? NOTICE_DELAY_MS;
        const left = Math.min(before, before - (scheduler.now() - shownAt));
        timeLeft.set(shown.id, Math.max(NOTICE_RETURN_MIN_MS, left));
      }
      queue = [shown, ...queue];
    }
    shown = null;
    delayTimer = clear(delayTimer);
    barGoneTimer = clear(barGoneTimer);
    changed();
  };

  let update: () => void;

  const show = () => {
    settleTimer = undefined;
    const [head, ...rest] = queue;
    if (!head) return;
    queue = rest;
    shown = head;
    shownAt = scheduler.now();
    if (!head.sticky) {
      delayTimer = after(timeLeft.get(head.id) ?? NOTICE_DELAY_MS, () => {
        delayTimer = undefined;
        hide({ takeBack: false });
        update();
      });
    }
    changed();
    if (announced.has(head.id)) return;
    announced.add(head.id);
    try {
      announce?.(head);
    } catch (error) {
      failed(error, head.pluginName);
    }
  };

  update = () => {
    if (disposed) return;
    const names = activeNames();
    // The activation settles once today; this keeps a notice from outliving its plugin.
    if (shown && names && !names.has(shown.pluginName)) hide({ takeBack: false });
    if (shown) {
      if (app.busy || !app.loggedIn || !names) {
        hide({ takeBack: true });
      } else if (bars > 0) {
        barGoneTimer = clear(barGoneTimer);
        return;
      } else {
        // A screen change unmounts one bar before it mounts the next.
        if (barGoneTimer === undefined) {
          barGoneTimer = after(NOTICE_SETTLE_MS, () => {
            barGoneTimer = undefined;
            hide({ takeBack: true });
            update();
          });
        }
        return;
      }
    }
    if (names) dropWaiting(({ pluginName }) => names.has(pluginName));
    const free = !app.busy && app.loggedIn && bars > 0 && names !== undefined && queue.length > 0;
    if (!free) {
      settleTimer = clear(settleTimer);
    } else if (settleTimer === undefined) {
      settleTimer = after(NOTICE_SETTLE_MS, show);
    }
  };

  // Logs each problem the plugin's previous call did not have.
  const report = (pluginName: string, problems: readonly Problem[]) => {
    const before = lastProblems.get(pluginName) ?? new Set<string>();
    problems
      .filter(({ key }) => !before.has(key))
      .forEach((problem) => {
        log(
          problem.level,
          { logCode: problem.logCode, extraInfo: { pluginName, ...problem.extraInfo } },
          `Plugin ${pluginName}: ${problem.message}`
        );
      });
    lastProblems.set(pluginName, new Set(problems.map(({ key }) => key)));
  };

  const notify = (pluginName: string, notice: Notice) => {
    if (disposed) return;
    const fields = record(notice);
    // Each field is read once, so a getter runs only here.
    const message: unknown = fields?.message;
    if (!fields || typeof message !== 'string' || message.trim() === '') {
      report(pluginName, [fields
        ? invalid(
          'message',
          { messageType: typeof message, ...(typeof message === 'string' ? { messageLength: message.length } : {}) },
          'the notice has no message text; it is not shown'
        )
        : invalid(
          'notice',
          { noticeType: notice === null ? 'null' : typeof notice },
          'the notice is not an object; it is not shown'
        )]);
      return;
    }

    const problems: Problem[] = [];
    const rawLevel: unknown = fields.level;
    const rawSticky: unknown = fields.sticky;
    const level = rawLevel === 'error' ? 'error' : 'info';
    if (rawLevel !== undefined && rawLevel !== 'info' && rawLevel !== 'error') {
      problems.push(invalid(
        'level',
        { levelType: typeof rawLevel },
        'the notice level is not info or error; it shows as info'
      ));
    }
    const sticky = rawSticky === true;
    if (rawSticky !== undefined && typeof rawSticky !== 'boolean') {
      problems.push(invalid(
        'sticky',
        { stickyType: typeof rawSticky },
        'the notice sticky flag is not a boolean; it is not sticky'
      ));
    }

    const same = (other: ShownPluginNotice | null) => other !== null
      && other.pluginName === pluginName && other.message === message
      && other.level === level && other.sticky === sticky;
    // An equal notice waiting or showing stands for this one.
    if (same(shown) || queue.some(same)) {
      report(pluginName, problems);
      return;
    }
    // A notice taken off the bar, to come back later, was already shown: it neither counts
    // against the limit nor is dropped to make room.
    const waiting = queue.filter(
      (queued) => queued.pluginName === pluginName && !announced.has(queued.id)
    );
    // A full queue makes room by dropping the plugin's oldest timed notice, since a newer
    // notice is more likely to be current. Sticky notices wait for the user.
    const oldestTimed = waiting.length >= NOTICE_QUEUE_LIMIT
      ? waiting.find((queued) => !queued.sticky)
      : undefined;
    if (waiting.length >= NOTICE_QUEUE_LIMIT) {
      const dropped = oldestTimed ? 'oldest' : 'new';
      problems.push({
        key: `queue_full_${dropped}`,
        level: 'warn',
        logCode: 'plugin_host_notice_queue_full',
        extraInfo: { limit: NOTICE_QUEUE_LIMIT, dropped },
        message: oldestTimed
          ? `${NOTICE_QUEUE_LIMIT} notices are already waiting; the oldest timed one not yet shown is dropped`
          : `${NOTICE_QUEUE_LIMIT} notices are already waiting and none can go; this one is dropped`,
      });
    }
    report(pluginName, problems);
    if (waiting.length >= NOTICE_QUEUE_LIMIT) {
      if (!oldestTimed) return;
      dropWaiting((queued) => queued !== oldestTimed);
    }

    const added: ShownPluginNotice = {
      id: nextId,
      pluginName,
      message,
      level,
      sticky,
    };
    queue = [...queue, Object.freeze(added)];
    nextId += 1;
    update();
  };

  const get = () => shown;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };

  return {
    notifyFor: (pluginName) => (notice) => {
      try {
        notify(pluginName, notice);
      } catch (error) {
        failed(error, pluginName);
      }
    },
    get,
    subscribe,
    useShown: () => useSyncExternalStore(subscribe, get),
    setAppState: ({ busy, loggedIn }) => {
      if (disposed || (busy === app.busy && loggedIn === app.loggedIn)) return;
      const leaving = app.loggedIn && !loggedIn;
      app = { busy, loggedIn };
      if (leaving) {
        dropWaiting(() => false);
        hide({ takeBack: false });
      }
      update();
    },
    refresh: () => update(),
    mountBar: () => {
      let mounted = true;
      bars += 1;
      update();
      return () => {
        if (!mounted) return;
        mounted = false;
        bars -= 1;
        update();
      };
    },
    close: (id) => {
      if (shown?.id !== id) return;
      hide({ takeBack: false });
      update();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      dropWaiting(() => false);
      settleTimer = clear(settleTimer);
      hide({ takeBack: false });
      listeners.clear();
    },
  };
}
