import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HOST_API_VERSION, definePlugin, type MobilePluginHost, type Notice } from '@mconf/bbb-mobile-plugin-api';
import {
  NOTICE_DELAY_MS,
  NOTICE_QUEUE_LIMIT,
  NOTICE_RETURN_MIN_MS,
  NOTICE_SETTLE_MS,
  PLUGIN_NOTICE_ERROR_KEY,
  appNoticeStateFrom,
  createPluginNoticesState,
  spokenNotice,
  type NoticeActivation,
  type ShownPluginNotice,
} from '../../../src/plugins/notices';
import { createPluginRegistry } from '../../../src/plugins/registry';
import type { HostLog, HostLogLevel, HostLogRecord } from '../../../src/plugins/log';
import { createManualScheduler } from './manual-scheduler';

interface Entry { level: HostLogLevel; record: HostLogRecord; message: string }

const recorder = () => {
  const entries: Entry[] = [];
  const log: HostLog = (level, record, message) => { entries.push({ level, record, message }); };
  const codes = () => entries.map(({ level, record }) => `${level}:${record.logCode}`);
  return { entries, log, codes };
};

const activeOf = (...names: string[]): NoticeActivation => ({
  settled: true,
  active: names.map((name) => ({ name })),
});

// A store for plugins A and B, with the app's bar free, one bar mounted and both plugins
// active, unless the options say otherwise.
const setup = ({
  bar = true,
  announceWith,
}: { bar?: boolean; announceWith?: (notice: ShownPluginNotice) => void } = {}) => {
  const announce = vi.fn<(notice: ShownPluginNotice) => void>(announceWith);
  const announced = () => announce.mock.calls.map(([notice]) => notice.message);
  const rec = recorder();
  const clock = createManualScheduler();
  let current: NoticeActivation | undefined = activeOf('A', 'B');
  const notices = createPluginNoticesState(rec.log, {
    scheduler: clock.scheduler,
    getActivation: () => current,
    announce,
  });
  notices.setAppState({ busy: false, loggedIn: true });
  const release = bar ? notices.mountBar() : undefined;
  const notifyA = notices.notifyFor('A');
  const notifyB = notices.notifyFor('B');
  const shown = () => notices.get()?.message ?? null;
  const setActivation = (next: NoticeActivation | undefined) => {
    current = next;
    notices.refresh();
  };
  return { ...rec, ...clock, notices, notifyA, notifyB, shown, announce, announced, release, setActivation };
};

describe('appNoticeStateFrom', () => {
  const state = (notificationBar: unknown, loggedIn: unknown = true) => ({
    notificationBar,
    client: { sessionState: { loggedIn } },
  });

  it('is busy while an app notice shows, and while a displaced one waits to come back', () => {
    expect(appNoticeStateFrom(state({ isShow: false, profile: '', displaced: null }))).toEqual({ busy: false, loggedIn: true });
    expect(appNoticeStateFrom(state({ isShow: true, profile: 'handsUp', displaced: null })).busy).toBe(true);
    // Between two timed toasts, and just before a restore: the slot reads free for one dispatch.
    expect(appNoticeStateFrom(state({ isShow: false, profile: '', displaced: { profile: 'mediaReconnecting' } })).busy)
      .toBe(true);
  });

  it('reads a missing slice as free and anything but true as logged out', () => {
    expect(appNoticeStateFrom(undefined)).toEqual({ busy: false, loggedIn: false });
    expect(appNoticeStateFrom({})).toEqual({ busy: false, loggedIn: false });
    expect(appNoticeStateFrom(state({ isShow: false, displaced: null }, 'yes')).loggedIn).toBe(false);
  });
});

describe('spokenNotice', () => {
  const t = vi.fn((key: string) => `<${key}>`);

  it('reads an error notice as the translated error label, a colon and the text', () => {
    expect(spokenNotice({ level: 'error', message: 'No room' }, t)).toBe(`<${PLUGIN_NOTICE_ERROR_KEY}>: No room`);
  });

  it('reads an info notice as its text alone', () => {
    expect(spokenNotice({ level: 'info', message: 'Joined' }, t)).toBe('Joined');
  });

  it('never translates the plugin text', () => {
    t.mockClear();
    spokenNotice({ level: 'error', message: 'app.modal.close' }, t);
    spokenNotice({ level: 'info', message: 'app.modal.close' }, t);
    expect(t.mock.calls).toEqual([[PLUGIN_NOTICE_ERROR_KEY]]);
  });
});

describe('plugin notices', () => {
  it('shows a notice once the app has been free for the settle time, with its text as given', () => {
    const s = setup();
    s.notifyA({ message: 'Error:retry $t(app.modal.close) http://x.y/z' });

    expect(s.shown()).toBeNull();
    s.advance(NOTICE_SETTLE_MS - 1);
    expect(s.shown()).toBeNull();
    s.advance(1);
    expect(s.notices.get()).toEqual({
      id: expect.any(Number),
      pluginName: 'A',
      message: 'Error:retry $t(app.modal.close) http://x.y/z',
      level: 'info',
      sticky: false,
    });
    expect(Object.isFrozen(s.notices.get())).toBe(true);
  });

  it('waits behind an app notice and shows after it', () => {
    const s = setup();
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notifyA({ message: 'one' });

    s.advance(60000);
    expect(s.shown()).toBeNull();

    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
  });

  it('does not show in a gap shorter than the settle time', () => {
    const s = setup();
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notifyA({ message: 'one' });

    // The one-dispatch gap between two toasts.
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBeNull();

    // A notice raised again one render after the slot frees.
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS - 1);
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBeNull();
    expect(s.announce).not.toHaveBeenCalled();
  });

  it('gives the bar to an app notice at once, then shows the plugin notice again for the time it had left', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.notifyA({ message: 'two' });
    s.advance(NOTICE_SETTLE_MS + 1000);
    expect(s.shown()).toBe('one');

    s.notices.setAppState({ busy: true, loggedIn: true });
    expect(s.shown()).toBeNull();
    s.advance(60000);
    expect(s.shown()).toBeNull();

    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
    s.advance(NOTICE_DELAY_MS - 1000 - 1);
    expect(s.shown()).toBe('one');
    s.advance(1);
    expect(s.shown()).toBeNull();
    // Announced the first time only.
    expect(s.announced()).toEqual(['one']);
  });

  it('brings a sticky notice back sticky after an app notice took the bar', () => {
    const s = setup();
    s.notifyA({ message: 'stays', sticky: true });
    s.advance(NOTICE_SETTLE_MS);
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.notices.get()).toMatchObject({ message: 'stays', sticky: true });
    s.advance(20 * NOTICE_DELAY_MS);
    expect(s.shown()).toBe('stays');
  });

  it('runs no earlier delay after a short app notice', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS + 1000);
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.advance(100);
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
    // The first show's delay would have ended here.
    s.advance(NOTICE_DELAY_MS - 1000 - NOTICE_SETTLE_MS - 100);
    expect(s.shown()).toBe('one');
    s.advance(NOTICE_SETTLE_MS + 100 - 1);
    expect(s.shown()).toBe('one');
    s.advance(1);
    expect(s.shown()).toBeNull();
  });

  it(`shows a returning notice for at least ${NOTICE_RETURN_MIN_MS} ms`, () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS + NOTICE_DELAY_MS - 100);
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
    s.advance(NOTICE_RETURN_MIN_MS - 1);
    expect(s.shown()).toBe('one');
    s.advance(1);
    expect(s.shown()).toBeNull();
  });

  it('counts the settle time from the moment the bar became free', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS - 100);
    s.notifyB({ message: 'two' });
    s.advance(100);
    expect(s.shown()).toBe('one');
  });

  it('shows notices one at a time, in the order the plugins raised them', () => {
    const s = setup();
    s.notifyA({ message: 'a1' });
    s.notifyB({ message: 'b1' });
    s.notifyA({ message: 'a2' });

    const seen: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      s.advance(NOTICE_SETTLE_MS);
      seen.push(s.shown());
      s.advance(NOTICE_DELAY_MS);
      expect(s.shown()).toBeNull();
    }
    expect(seen).toEqual(['a1', 'b1', 'a2']);
    expect(s.announced()).toEqual(['a1', 'b1', 'a2']);
  });

  it('waits 500 ms of a free bar and shows a timed notice for 5 s, as the app shows its toasts', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.advance(499);
    expect(s.shown()).toBeNull();
    s.advance(1);
    expect(s.shown()).toBe('one');
    s.advance(4999);
    expect(s.shown()).toBe('one');
    s.advance(1);
    expect(s.shown()).toBeNull();
  });

  it('hides a timed notice after the delay and waits the settle time before the next', () => {
    const s = setup();
    s.notifyA({ message: 'one', sticky: false });
    s.notifyA({ message: 'two' });
    s.advance(NOTICE_SETTLE_MS + NOTICE_DELAY_MS);
    expect(s.shown()).toBeNull();
    s.advance(NOTICE_SETTLE_MS - 1);
    expect(s.shown()).toBeNull();
    s.advance(1);
    expect(s.shown()).toBe('two');
  });

  it('keeps a sticky notice until the user closes it, by its id', () => {
    const s = setup();
    s.notifyA({ message: 'stays', sticky: true, level: 'error' });
    s.notifyB({ message: 'next' });
    s.advance(NOTICE_SETTLE_MS + 10 * NOTICE_DELAY_MS);
    const notice = s.notices.get();
    expect(notice).toMatchObject({ message: 'stays', sticky: true, level: 'error' });

    s.notices.close((notice?.id ?? 0) + 1000);
    expect(s.shown()).toBe('stays');

    s.notices.close(notice?.id ?? -1);
    expect(s.shown()).toBeNull();
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('next');
  });

  it.each([
    ['null', null],
    ['a string', 'text'],
    ['a number', 5],
    ['no message', {}],
    ['a message that is not a string', { message: 42 }],
    ['an empty message', { message: '' }],
    ['a blank message', { message: '  \n ' }],
  ])('logs and ignores %s', (_title, notice) => {
    const s = setup();
    expect(s.notifyA(notice as unknown as Notice)).toBeUndefined();
    s.advance(60000);
    expect(s.shown()).toBeNull();
    expect(s.codes()).toEqual(['warn:plugin_host_notice_invalid']);
    const [{ record, message }] = s.entries;
    expect(record.extraInfo).toMatchObject({ pluginName: 'A' });
    expect(message).toMatch(/^Plugin A: /);
    const value = typeof notice === 'object' && notice !== null ? (notice as { message?: unknown }).message : notice;
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      expect(JSON.stringify(s.entries)).not.toContain(String(value));
    }
  });

  it('logs the type and length of a bad message, never its value', () => {
    const s = setup();
    s.notifyA({ message: '  \t ' });
    s.notifyB({ message: { secret: 'value' } as unknown as string });
    expect(s.entries.map((e) => e.record.extraInfo)).toEqual([
      { pluginName: 'A', problem: 'message', messageType: 'string', messageLength: 4 },
      { pluginName: 'B', problem: 'message', messageType: 'object' },
    ]);
    expect(JSON.stringify(s.entries)).not.toContain('secret');
  });

  it('logs a problem only when the previous call of the plugin did not have it', () => {
    const s = setup();
    s.notifyA({ message: '' });
    s.notifyA({ message: '' });
    s.notifyB({ message: '' });
    s.notifyA({ message: 'fine' });
    s.notifyA({ message: '' });
    expect(s.codes()).toEqual([
      'warn:plugin_host_notice_invalid',
      'warn:plugin_host_notice_invalid',
      'warn:plugin_host_notice_invalid',
    ]);
    expect(s.entries.map((e) => e.record.extraInfo?.pluginName)).toEqual(['A', 'B', 'A']);
  });

  it('catches and logs a notice that throws when read, and never throws', () => {
    const s = setup();
    const notice = Object.defineProperty({}, 'message', { get: () => { throw new Error('boom'); } });
    expect(() => s.notifyA(notice as Notice)).not.toThrow();
    expect(s.codes()).toEqual(['error:plugin_host_notice_failed']);
    expect(s.entries[0].record.extraInfo).toMatchObject({ pluginName: 'A', errorMessage: 'boom' });
  });

  it('shows an unknown level as info and a sticky that is not a boolean as timed, with a log', () => {
    const s = setup();
    s.notifyA({ message: 'one', level: 'warning' as Notice['level'], sticky: 'yes' as unknown as boolean });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.notices.get()).toMatchObject({ message: 'one', level: 'info', sticky: false });
    expect(s.entries.map((e) => [e.level, e.record.logCode, e.record.extraInfo?.problem])).toEqual([
      ['warn', 'plugin_host_notice_invalid', 'level'],
      ['warn', 'plugin_host_notice_invalid', 'sticky'],
    ]);
    s.advance(NOTICE_DELAY_MS);
    expect(s.shown()).toBeNull();
  });

  it('adds nothing for a notice equal to one waiting or showing, and keeps its delay', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.notifyA({ message: 'one', level: 'info', sticky: false });
    s.notifyB({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
    s.advance(NOTICE_DELAY_MS - 1);
    s.notifyA({ message: 'one' });
    s.advance(1);
    expect(s.shown()).toBeNull();
    // B's notice has the same text, from another plugin: it still shows.
    s.advance(NOTICE_SETTLE_MS);
    expect(s.notices.get()).toMatchObject({ pluginName: 'B', message: 'one' });
    s.advance(NOTICE_DELAY_MS + NOTICE_SETTLE_MS);
    expect(s.shown()).toBeNull();
    expect(s.codes()).toEqual([]);
  });

  it('keeps a notice with the same text but another level or sticky flag', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.notifyA({ message: 'one', level: 'error' });
    s.notifyA({ message: 'one', sticky: true });
    const seen: unknown[] = [];
    for (let i = 0; i < 3; i += 1) {
      s.advance(NOTICE_SETTLE_MS);
      const notice = s.notices.get();
      seen.push([notice?.message, notice?.level, notice?.sticky]);
      if (notice?.sticky) s.notices.close(notice.id);
      s.advance(NOTICE_DELAY_MS);
    }
    expect(seen).toEqual([['one', 'info', false], ['one', 'error', false], ['one', 'info', true]]);
  });

  const waitingSeen = (s: ReturnType<typeof setup>, count: number) => {
    const seen: (string | null)[] = [];
    for (let i = 0; i < count; i += 1) {
      s.advance(NOTICE_SETTLE_MS);
      const notice = s.notices.get();
      seen.push(notice?.message ?? null);
      if (notice?.sticky) s.notices.close(notice.id);
      else s.advance(NOTICE_DELAY_MS);
    }
    return seen;
  };

  it(`keeps the newest ${NOTICE_QUEUE_LIMIT} waiting notices of a plugin, and logs a drop once`, () => {
    const s = setup();
    s.notices.setAppState({ busy: true, loggedIn: true });
    for (let i = 0; i < NOTICE_QUEUE_LIMIT + 2; i += 1) s.notifyA({ message: `a${i}` });
    s.notifyB({ message: 'b' });
    expect(s.codes()).toEqual(['warn:plugin_host_notice_queue_full']);

    s.notices.setAppState({ busy: false, loggedIn: true });
    expect(waitingSeen(s, NOTICE_QUEUE_LIMIT + 1)).toEqual([
      ...Array.from({ length: NOTICE_QUEUE_LIMIT }, (_, i) => `a${i + 2}`),
      'b',
    ]);
  });

  it('drops the oldest timed notice for a new one, and the new one when only sticky notices wait', () => {
    const s = setup();
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notifyA({ message: 'stays', sticky: true });
    for (let i = 1; i < NOTICE_QUEUE_LIMIT; i += 1) s.notifyA({ message: `a${i}` });
    s.notifyA({ message: 'new', sticky: true });
    s.notices.setAppState({ busy: false, loggedIn: true });
    expect(waitingSeen(s, NOTICE_QUEUE_LIMIT)).toEqual([
      'stays', ...Array.from({ length: NOTICE_QUEUE_LIMIT - 2 }, (_, i) => `a${i + 2}`), 'new',
    ]);

    const t = setup();
    t.notices.setAppState({ busy: true, loggedIn: true });
    for (let i = 0; i < NOTICE_QUEUE_LIMIT; i += 1) t.notifyA({ message: `s${i}`, sticky: true });
    t.notifyA({ message: 'late' });
    expect(t.codes()).toEqual(['warn:plugin_host_notice_queue_full']);
    t.notices.setAppState({ busy: false, loggedIn: true });
    expect(waitingSeen(t, NOTICE_QUEUE_LIMIT + 1)).toEqual([
      ...Array.from({ length: NOTICE_QUEUE_LIMIT }, (_, i) => `s${i}`), null,
    ]);
  });

  it('logs again when a full queue starts dropping new notices instead of old ones', () => {
    const s = setup();
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notifyA({ message: 'timed' });
    for (let i = 1; i < NOTICE_QUEUE_LIMIT; i += 1) s.notifyA({ message: `s${i}`, sticky: true });
    s.notifyA({ message: 'sticky in', sticky: true });
    s.notifyA({ message: 'lost', sticky: true });
    expect(s.entries.map((e) => e.record.extraInfo?.dropped)).toEqual(['oldest', 'new']);
  });

  it('never drops a notice taken off the bar to come back', () => {
    const s = setup();
    s.notifyA({ message: 'first' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('first');
    for (let i = 0; i < NOTICE_QUEUE_LIMIT; i += 1) s.notifyA({ message: `w${i}` });
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notifyA({ message: 'new1' });
    s.notices.setAppState({ busy: false, loggedIn: true });
    expect(waitingSeen(s, 1)).toEqual(['first']);
  });

  it('never lengthens the time left when the clock steps back', () => {
    const rec = recorder();
    const clock = createManualScheduler();
    let wall = 1000000;
    const notices = createPluginNoticesState(rec.log, {
      scheduler: { ...clock.scheduler, now: () => wall },
      getActivation: () => activeOf('A'),
    });
    notices.setAppState({ busy: false, loggedIn: true });
    notices.mountBar();
    notices.notifyFor('A')({ message: 'one' });
    clock.advance(NOTICE_SETTLE_MS);
    // The scheduler's clock steps back a minute while the notice shows.
    wall -= 60000;
    notices.setAppState({ busy: true, loggedIn: true });
    notices.setAppState({ busy: false, loggedIn: true });
    clock.advance(NOTICE_SETTLE_MS + NOTICE_DELAY_MS);
    expect(notices.get()).toBeNull();
  });

  it(`keeps ${NOTICE_QUEUE_LIMIT} waiting notices besides one taken off the bar to come back`, () => {
    const s = setup();
    s.notifyA({ message: 'first' });
    s.advance(NOTICE_SETTLE_MS);
    for (let i = 0; i < NOTICE_QUEUE_LIMIT - 1; i += 1) s.notifyA({ message: `w${i}` });
    s.notices.setAppState({ busy: true, loggedIn: true });
    s.notifyA({ message: `w${NOTICE_QUEUE_LIMIT - 1}` });
    expect(s.codes()).toEqual([]);
    s.notices.setAppState({ busy: false, loggedIn: true });
    expect(waitingSeen(s, NOTICE_QUEUE_LIMIT + 1)).toEqual([
      'first', ...Array.from({ length: NOTICE_QUEUE_LIMIT }, (_, i) => `w${i}`),
    ]);
  });

  it('counts only waiting notices against the limit, and a repeat into a full queue drops nothing', () => {
    const s = setup();
    s.notifyA({ message: 'shown' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('shown');
    for (let i = 0; i < NOTICE_QUEUE_LIMIT; i += 1) s.notifyA({ message: `a${i}` });
    s.notifyA({ message: 'a0' });
    s.notifyA({ message: 'shown' });
    expect(s.codes()).toEqual([]);
    s.advance(NOTICE_DELAY_MS);
    expect(waitingSeen(s, NOTICE_QUEUE_LIMIT)).toEqual(Array.from({ length: NOTICE_QUEUE_LIMIT }, (_, i) => `a${i}`));
  });

  it('waits while no bar is mounted', () => {
    const s = setup({ bar: false });
    s.notifyA({ message: 'one' });
    s.advance(60000);
    expect(s.shown()).toBeNull();
    s.notices.mountBar();
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
  });

  it('keeps a notice through a short bar gap, and takes it back after a longer one', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');

    // A screen change unmounts one bar and mounts another.
    s.release?.();
    const second = s.notices.mountBar();
    s.advance(1000);
    second();
    s.advance(NOTICE_SETTLE_MS - 1);
    const third = s.notices.mountBar();
    expect(s.shown()).toBe('one');
    expect(s.announce).toHaveBeenCalledTimes(1);
    // The delay kept running.
    s.advance(NOTICE_DELAY_MS - 1000 - (NOTICE_SETTLE_MS - 1));
    expect(s.shown()).toBeNull();

    s.notifyA({ message: 'two' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('two');
    third();
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBeNull();
    s.notices.mountBar();
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('two');
    expect(s.announced()).toEqual(['one', 'two']);
  });

  it('hides a shown notice for good when its plugin is no longer active', () => {
    const s = setup();
    s.notifyA({ message: 'a', sticky: true });
    s.notifyB({ message: 'b' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('a');
    s.setActivation(activeOf('B'));
    expect(s.shown()).toBeNull();
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('b');
    s.advance(NOTICE_DELAY_MS + NOTICE_SETTLE_MS);
    expect(s.shown()).toBeNull();
  });

  it('holds notices until activation settles, then drops those of plugins that are not active', () => {
    const s = setup();
    s.setActivation(undefined);
    s.notifyA({ message: 'a' });
    s.notifyB({ message: 'b' });
    s.advance(60000);
    expect(s.shown()).toBeNull();

    s.setActivation({ settled: false, active: [] });
    s.advance(60000);
    expect(s.shown()).toBeNull();

    s.setActivation(activeOf('B'));
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('b');
    s.advance(NOTICE_DELAY_MS + NOTICE_SETTLE_MS);
    expect(s.shown()).toBeNull();
    expect(s.announced()).toEqual(['b']);
  });

  it('clears every notice when the user leaves the meeting', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.notifyA({ message: 'two' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');

    s.notices.setAppState({ busy: false, loggedIn: false });
    expect(s.shown()).toBeNull();
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBeNull();
    s.advance(60000);
    expect(s.announced()).toEqual(['one']);
    expect(s.pending()).toBe(0);
  });

  it('keeps notices raised before the user logged in', () => {
    const rec = recorder();
    const clock = createManualScheduler();
    const notices = createPluginNoticesState(rec.log, {
      scheduler: clock.scheduler,
      getActivation: () => activeOf('A'),
    });
    notices.notifyFor('A')({ message: 'early' });
    notices.setAppState({ busy: false, loggedIn: false });
    notices.mountBar();
    clock.advance(60000);
    expect(notices.get()).toBeNull();
    notices.setAppState({ busy: false, loggedIn: true });
    clock.advance(NOTICE_SETTLE_MS);
    expect(notices.get()?.message).toBe('early');
  });

  it('starts no timer after dispose, even while a notice waits for the settle time', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    expect(s.pending()).toBe(1);
    s.notices.dispose();
    expect(s.pending()).toBe(0);
  });

  it('clears everything on dispose and ignores later calls', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.notifyA({ message: 'two' });
    s.advance(NOTICE_SETTLE_MS);
    s.notices.dispose();
    expect(s.shown()).toBeNull();
    expect(s.pending()).toBe(0);

    s.notifyA({ message: 'three' });
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.notices.mountBar();
    expect(s.pending()).toBe(0);
    s.advance(60000);
    expect(s.shown()).toBeNull();
  });

  it('logs a throw from announce and still shows the notice', () => {
    const s = setup({ announceWith: () => { throw new Error('no reader'); } });
    s.notifyA({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
    expect(s.codes()).toEqual(['error:plugin_host_notice_failed']);
    expect(s.entries[0].record.extraInfo).toMatchObject({ pluginName: 'A', errorMessage: 'no reader' });
  });

  it('logs a throw inside a timer and keeps working', () => {
    const s = setup();
    let throwing = true;
    s.notices.subscribe(() => { if (throwing) throw new Error('listener'); });
    s.notifyA({ message: 'one' });
    const later = vi.fn();
    s.notices.subscribe(later);
    expect(() => s.advance(NOTICE_SETTLE_MS)).not.toThrow();
    expect(s.codes()).toEqual(['error:plugin_host_notice_failed']);
    expect(s.announced()).toEqual(['one']);
    expect(later).toHaveBeenCalledTimes(1);
    throwing = false;
    s.advance(NOTICE_DELAY_MS);
    expect(s.shown()).toBeNull();
    s.notifyA({ message: 'two' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('two');
  });

  it('logs a throw that reaches a timer, such as from reading the activation', () => {
    const rec = recorder();
    const clock = createManualScheduler();
    let broken = false;
    const notices = createPluginNoticesState(rec.log, {
      scheduler: clock.scheduler,
      getActivation: () => {
        if (broken) throw new Error('activation');
        return activeOf('A');
      },
    });
    notices.setAppState({ busy: false, loggedIn: true });
    notices.mountBar();
    notices.notifyFor('A')({ message: 'one' });
    clock.advance(NOTICE_SETTLE_MS);
    broken = true;
    expect(() => clock.advance(NOTICE_DELAY_MS)).not.toThrow();
    expect(rec.codes()).toEqual(['error:plugin_host_notice_failed']);
  });

  it('counts a released bar once, however often it is released', () => {
    const s = setup();
    const second = s.notices.mountBar();
    s.release?.();
    s.release?.();
    s.notifyA({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
    second();
  });

  it('takes a notice back once when an app notice arrives during a bar gap', () => {
    const s = setup();
    s.notifyA({ message: 'one' });
    s.advance(NOTICE_SETTLE_MS);
    s.release?.();
    s.notices.setAppState({ busy: true, loggedIn: true });
    expect(s.shown()).toBeNull();
    s.notices.mountBar();
    s.notices.setAppState({ busy: false, loggedIn: true });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
    // A bar-gap timer left from before the app notice would take it back here.
    s.advance(NOTICE_SETTLE_MS);
    expect(s.shown()).toBe('one');
  });

  it('passes the notice, with its level, to announce', () => {
    const s = setup();
    s.notifyA({ message: 'bad', level: 'error' });
    s.advance(NOTICE_SETTLE_MS);
    expect(s.announce).toHaveBeenCalledWith(expect.objectContaining({ message: 'bad', level: 'error', pluginName: 'A' }));
  });

  it('tells subscribers when the shown notice changes, and useShown re-renders', () => {
    const s = setup();
    const listener = vi.fn();
    s.notices.subscribe(listener);
    const { result } = renderHook(() => s.notices.useShown());
    expect(result.current).toBeNull();

    s.notifyA({ message: 'one' });
    expect(listener).not.toHaveBeenCalled();
    act(() => { s.advance(NOTICE_SETTLE_MS); });
    expect(result.current?.message).toBe('one');
    act(() => { s.advance(NOTICE_DELAY_MS); });
    expect(result.current).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('notify on the plugin host', () => {
  const load = (withNotices: boolean) => {
    const rec = recorder();
    const clock = createManualScheduler();
    const notices = createPluginNoticesState(rec.log, {
      scheduler: clock.scheduler,
      getActivation: () => activeOf('NoticePlugin'),
    });
    notices.setAppState({ busy: false, loggedIn: true });
    notices.mountBar();
    let host: MobilePluginHost | undefined;
    createPluginRegistry([definePlugin({
      name: 'NoticePlugin',
      requiredHostApi: HOST_API_VERSION,
      create: (h) => { host = h; return {}; },
    })], { isBreakout: false, log: rec.log, ...(withNotices ? { notices } : {}) });
    if (!host) throw new Error('the plugin was not created');
    return { host, notices, clock };
  };

  it('queues the notice under the plugin name when the app passes the notices service', () => {
    const { host, notices, clock } = load(true);
    host.notify({ message: 'hello', level: 'error' });
    clock.advance(NOTICE_SETTLE_MS);
    expect(notices.get()).toMatchObject({ pluginName: 'NoticePlugin', message: 'hello', level: 'error' });
  });

  it('throws without it', () => {
    const { host } = load(false);
    expect(() => host.notify({ message: 'hello' })).toThrow('notify is not available in this host version');
  });
});
