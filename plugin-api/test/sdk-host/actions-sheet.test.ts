import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  HOST_API_VERSION,
  type ActionsSheetItem,
  type MobilePluginDefinition,
  type MobilePluginHost,
  type SelectorItem,
} from '@mconf/bbb-mobile-plugin-api';
import {
  PLUGIN_SELECTOR_PROFILE,
  canOpenList,
  createPluginActionsSheetState,
  listSlotStateFrom,
  nextAnnouncements,
  spokenLabelOf,
  useVisibleRows,
  visibleRows,
  type ActionsSheetRow,
  type ActionsSheetOpenTarget,
} from '../../../src/plugins/actions-sheet';
import { createPluginActivationState } from '../../../src/plugins/activation-state';
import { createPluginRegistry, type LoadedPlugin } from '../../../src/plugins/registry';
import type { HostLog, HostLogLevel, HostLogRecord } from '../../../src/plugins/log';

interface Entry { level: HostLogLevel; record: HostLogRecord }

const recorder = () => {
  const entries: Entry[] = [];
  const log: HostLog = (level, record) => { entries.push({ level, record }); };
  const codes = () => entries.map(({ level, record }) => `${level}:${record.logCode}`);
  return { entries, log, codes };
};

const selector = (overrides: Partial<SelectorItem> = {}): SelectorItem => ({
  type: 'selector',
  id: 'language',
  icon: 'translate',
  label: 'Language',
  value: 'a',
  options: [{ value: 'a', label: 'Option A' }, { value: 'b', label: 'Option B' }],
  onChange: vi.fn(),
  ...overrides,
});

const KNOWN_ICONS = new Set(['translate', 'headphones']);

const setup = ({ openList }: { openList?: (target: ActionsSheetOpenTarget) => boolean } = {}) => {
  const rec = recorder();
  const opened: ActionsSheetOpenTarget[] = [];
  const state = createPluginActionsSheetState(rec.log, {
    hasIcon: (name) => KNOWN_ICONS.has(name),
    openList: openList ?? ((target) => { opened.push(target); return true; }),
  });
  const a = state.membersFor('PluginA');
  const b = state.membersFor('PluginB');
  return { state, a, b, opened, ...rec };
};

const ids = (rows: readonly ActionsSheetRow[]) => rows.map((row) => `${row.pluginName}/${row.item.id}`);

describe('plugin host: actions sheet items', () => {
  it('keeps the items of each plugin, plugins in the order they were created', () => {
    const { state, a, b } = setup();
    b.setActionsSheetItems([selector({ id: 'b1' })]);
    a.setActionsSheetItems([selector({ id: 'a1' }), selector({ id: 'a2' })]);
    expect(ids(state.get())).toEqual(['PluginA/a1', 'PluginA/a2', 'PluginB/b1']);
  });

  it('replaces only the calling plugin items, and an empty list removes them', () => {
    const { state, a, b } = setup();
    a.setActionsSheetItems([selector({ id: 'a1' })]);
    b.setActionsSheetItems([selector({ id: 'b1' })]);
    a.setActionsSheetItems([selector({ id: 'a2' })]);
    expect(ids(state.get())).toEqual(['PluginA/a2', 'PluginB/b1']);
    a.setActionsSheetItems([]);
    expect(ids(state.get())).toEqual(['PluginB/b1']);
  });

  it('copies the list, so a later change to the plugin array does not reach the rows', () => {
    const { state, a } = setup();
    const items: ActionsSheetItem[] = [selector({ id: 'a1' })];
    a.setActionsSheetItems(items);
    items.push(selector({ id: 'a2' }));
    expect(ids(state.get())).toEqual(['PluginA/a1']);
  });

  it('keeps the first item with an id, and logs and drops each later item with that id', () => {
    const { state, a, codes } = setup();
    const first = selector({ label: 'First' });
    a.setActionsSheetItems([first, selector({ label: 'Second' }), selector({ id: 'other' })]);
    expect(state.get().map((row) => row.item.label)).toEqual(['First', 'Language']);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_item_repeated_id']);
  });

  it('ignores and logs an item of a type it does not know', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([
      { ...selector({ id: 'future' }), type: 'slider' } as unknown as ActionsSheetItem,
      selector({ id: 'kept' }),
    ]);
    expect(ids(state.get())).toEqual(['PluginA/kept']);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_item_type_unknown']);
  });

  it('drops and logs an item that bypasses the type: no id, no label or value, no options, no onChange', () => {
    const { state, a, codes } = setup();
    const broken = [
      null,
      { ...selector(), id: 5 },
      { ...selector({ id: 'x' }), label: 3 },
      { ...selector({ id: 'y' }), value: undefined },
      { ...selector({ id: 'z' }), options: 'a,b' },
      { ...selector({ id: 'w' }), onChange: 'go' },
    ] as unknown as ActionsSheetItem[];
    a.setActionsSheetItems([...broken, selector({ id: 'kept' })]);
    expect(ids(state.get())).toEqual(['PluginA/kept']);
    expect(codes()).toEqual([
      'warn:plugin_host_actions_sheet_item_type_unknown',
      ...Array(5).fill('error:plugin_host_actions_sheet_item_invalid'),
    ]);
  });

  it('keeps an item whose id is the empty string, as the contract allows any string', () => {
    const { state, a } = setup();
    a.setActionsSheetItems([selector({ id: '' })]);
    expect(state.get().map((row) => row.item.id)).toEqual(['']);
  });

  it('counts the id of every item for uniqueness, as the mock host does', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([
      { type: 'slider', id: 'language' } as unknown as ActionsSheetItem,
      selector(),
    ]);
    expect(state.get()).toEqual([]);
    expect(codes()).toEqual([
      'warn:plugin_host_actions_sheet_item_type_unknown',
      'warn:plugin_host_actions_sheet_item_repeated_id',
    ]);
  });

  it('drops, and logs, an item whose fields cannot be read or turned into text', () => {
    const { state, a, codes } = setup();
    const throwing = { ...selector({ id: 'x' }) };
    Object.defineProperty(throwing, 'label', { get: () => { throw new Error('no label'); }, enumerable: true });
    a.setActionsSheetItems([
      throwing,
      selector({ id: 'symbol-icon', icon: Symbol('icon') as unknown as string }),
      { type: { toString: () => { throw new Error('no type'); } }, id: 'odd' } as unknown as ActionsSheetItem,
      selector({ id: 'kept' }),
    ]);
    expect(ids(state.get())).toEqual(['PluginA/symbol-icon', 'PluginA/kept']);
    expect(state.get()[0]?.icon).toBeNull();
    expect(codes()).toEqual([
      'error:plugin_host_actions_sheet_item_unreadable',
      'warn:plugin_host_actions_sheet_icon_unknown',
      'warn:plugin_host_actions_sheet_item_type_unknown',
    ]);
  });

  it('never throws into the plugin, whatever its lists or errors are made of', () => {
    const { state, a, codes } = setup();
    const bare = Object.create(null);
    const trapped = [{ value: 'a', label: 'Option A' }];
    Object.defineProperty(trapped, 1, { get: () => { throw bare; }, enumerable: true });
    const label = { ...selector({ id: 'bare-label' }) };
    Object.defineProperty(label, 'label', { get: () => { throw bare; }, enumerable: true });
    const items = [selector({ id: 'trapped', options: trapped }), label, selector({ id: 'kept' })];
    expect(() => a.setActionsSheetItems(items)).not.toThrow();
    expect(ids(state.get())).toEqual(['PluginA/kept']);
    expect(codes()).toEqual([
      'error:plugin_host_actions_sheet_item_unreadable',
      'error:plugin_host_actions_sheet_item_unreadable',
    ]);
    const lengthTrap = new Proxy([], { get: (target, key) => { if (key === 'length') throw bare; return Reflect.get(target, key); } });
    expect(() => a.setActionsSheetItems(lengthTrap)).not.toThrow();
    expect(state.get()).toEqual([]);
  });

  it('logs a hole in a sparse options list as an option it cannot draw', () => {
    const { a, codes } = setup();
    const options = [{ value: 'a', label: 'Option A' }, , { value: 'b', label: 'Option B' }];
    a.setActionsSheetItems([selector({ options: options as SelectorItem['options'] })]);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_option_invalid']);
  });

  it('logs an item that cannot be read under its id, so a different bad item in the next call is logged too', () => {
    const { a, codes, entries } = setup();
    const broken = (id: string) => {
      const item = { ...selector({ id }) };
      Object.defineProperty(item, 'label', { get: () => { throw new Error('no label'); }, enumerable: true });
      return item;
    };
    a.setActionsSheetItems([broken('one')]);
    a.setActionsSheetItems([broken('two')]);
    expect(codes()).toEqual(Array(2).fill('error:plugin_host_actions_sheet_item_unreadable'));
    expect(entries.map(({ record }) => record.extraInfo?.itemId)).toEqual(['one', 'two']);
  });

  it('logs an item that cannot be read apart from one that misses a field, even with the same id', () => {
    const { a, codes } = setup();
    a.setActionsSheetItems([{ ...selector({ id: 'x' }), label: 3 } as unknown as ActionsSheetItem]);
    const unreadable = { ...selector({ id: 'x' }) };
    Object.defineProperty(unreadable, 'label', { get: () => { throw new Error('no label'); }, enumerable: true });
    a.setActionsSheetItems([unreadable]);
    expect(codes()).toEqual([
      'error:plugin_host_actions_sheet_item_invalid',
      'error:plugin_host_actions_sheet_item_unreadable',
    ]);
  });

  it("copies a list by its indices, not by the plugin's own iterator", () => {
    const { state, a } = setup();
    const items: ActionsSheetItem[] = [selector({ id: 'first' }), selector({ id: 'second' })];
    Object.defineProperty(items, Symbol.iterator, { value: function* only() { yield selector({ id: 'other' }); } });
    a.setActionsSheetItems(items);
    expect(ids(state.get())).toEqual(['PluginA/first', 'PluginA/second']);
  });

  it('logs an unknown type as unknown even when its other fields cannot be read', () => {
    const { a, codes } = setup();
    const future = { type: 'slider', id: 'future' };
    Object.defineProperty(future, 'label', { get: () => { throw new Error('later'); }, enumerable: true });
    a.setActionsSheetItems([future as unknown as ActionsSheetItem]);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_item_type_unknown']);
  });

  it('drops, and logs, a selector with no options to draw', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({ options: [] }), selector({ id: 'kept' })]);
    expect(ids(state.get())).toEqual(['PluginA/kept']);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_options_empty']);
  });

  it('treats a list that is not an array as empty, and logs an error', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector()]);
    a.setActionsSheetItems('items' as unknown as ActionsSheetItem[]);
    expect(state.get()).toEqual([]);
    expect(codes()).toEqual(['error:plugin_host_actions_sheet_items_invalid']);
  });

  it('leaves out an option that is not an object with a string value and label, and logs it', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({
      options: [
        { value: 'a', label: 'Option A' },
        { value: 2, label: 'Two' },
        null,
        { value: 'c' },
      ] as unknown as SelectorItem['options'],
    })]);
    expect(state.get()[0]?.item.options.map((option) => option.value)).toEqual(['a']);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_option_invalid']);
  });

  it('draws no icon for a name the icon set does not have, and logs a warning', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({ id: 'known' }), selector({ id: 'unknown', icon: 'no-such-icon' })]);
    expect(state.get().map((row) => row.icon)).toEqual(['translate', null]);
    expect(state.get()[1]?.item.icon).toBe('no-such-icon');
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_icon_unknown']);
  });

  it('shows the option whose value the plugin sent, and none when no option has it', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({ value: 'b' })]);
    expect(state.get()[0]?.selected?.label).toBe('Option B');
    a.setActionsSheetItems([selector({ value: 'gone' })]);
    expect(state.get()[0]?.selected).toBeNull();
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_value_unknown']);
  });

  it('logs each later item with a repeated id, also when an id repeats more than once', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector(), selector({ id: 'b' }), selector(), selector()]);
    expect(ids(state.get())).toEqual(['PluginA/language', 'PluginA/b']);
    expect(codes()).toEqual(Array(2).fill('warn:plugin_host_actions_sheet_item_repeated_id'));
  });

  it('logs only the repeated value for a repeated option with a bad text field', () => {
    const { a, codes } = setup();
    a.setActionsSheetItems([selector({
      options: [{ value: 'a', label: 'A' }, { value: 'a', label: 'Again', badge: 1 }],
    } as unknown as Partial<SelectorItem>)]);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_option_repeated_value']);
  });

  it('keeps the first option with a value, and logs and leaves out later ones', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({
      options: [{ value: 'a', label: 'First' }, { value: 'b', label: 'B' }, { value: 'a', label: 'Second' }],
    })]);
    expect(state.get()[0]?.item.options.map((option) => option.label)).toEqual(['First', 'B']);
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_option_repeated_value']);
  });

  it('drops, and logs, optional text fields that are not strings, so the row can draw the rest', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({
      badge: { text: 'New' },
      pendingLabel: 5,
      accessibilityLabel: ['Language'],
      options: [
        { value: 'a', label: 'Option A', description: { long: true }, badge: true, accessibilityLabel: null },
        { value: 'b', label: 'Option B', description: 'Second line' },
      ],
    } as unknown as Partial<SelectorItem>)]);
    const [row] = state.get();
    expect(row?.item.badge).toBeUndefined();
    expect(row?.item.pendingLabel).toBeUndefined();
    expect(row?.item.accessibilityLabel).toBeUndefined();
    expect(row?.item.options[0]).toEqual({ value: 'a', label: 'Option A' });
    expect(row?.item.options[1]?.description).toBe('Second line');
    expect(codes()).toEqual(['warn:plugin_host_actions_sheet_field_invalid']);
  });

  it('copies the options, so a later change to a plugin option does not reach the rows', () => {
    const { state, a } = setup();
    const option = { value: 'b', label: 'Option B' };
    a.setActionsSheetItems([selector({ options: [{ value: 'a', label: 'Option A' }, option] })]);
    option.label = 'Changed';
    expect(state.get()[0]?.item.options[1]?.label).toBe('Option B');
  });

  it('logs a problem once while each call repeats it, and again when it comes back', () => {
    const { a, codes } = setup();
    const repeated = [selector(), selector()];
    a.setActionsSheetItems(repeated);
    a.setActionsSheetItems(repeated);
    a.setActionsSheetItems([selector({ icon: 'no-such-icon' }), selector()]);
    expect(codes()).toEqual([
      'warn:plugin_host_actions_sheet_item_repeated_id',
      'warn:plugin_host_actions_sheet_icon_unknown',
    ]);
    a.setActionsSheetItems([selector()]);
    a.setActionsSheetItems(repeated);
    expect(codes()).toEqual([
      'warn:plugin_host_actions_sheet_item_repeated_id',
      'warn:plugin_host_actions_sheet_icon_unknown',
      'warn:plugin_host_actions_sheet_item_repeated_id',
    ]);
  });

  it('logs only the new problem when a call keeps one problem and adds another', () => {
    const { a, codes } = setup();
    a.setActionsSheetItems([selector(), selector()]);
    a.setActionsSheetItems([selector(), selector(), selector({ id: 'x', icon: 'no-such-icon' })]);
    expect(codes()).toEqual([
      'warn:plugin_host_actions_sheet_item_repeated_id',
      'warn:plugin_host_actions_sheet_icon_unknown',
    ]);
  });

  it('logs a new problem when only the type of an item without an id, or its place, changes', () => {
    const { a, codes } = setup();
    a.setActionsSheetItems([null as unknown as ActionsSheetItem]);
    a.setActionsSheetItems([5 as unknown as ActionsSheetItem]);
    a.setActionsSheetItems([{ type: 'button', id: 'z' } as unknown as ActionsSheetItem]);
    a.setActionsSheetItems([{ type: 'slider', id: 'z' } as unknown as ActionsSheetItem]);
    a.setActionsSheetItems([selector(), 5 as unknown as ActionsSheetItem]);
    expect(codes()).toEqual(Array(5).fill('warn:plugin_host_actions_sheet_item_type_unknown'));
  });

  it('logs the same problem for each plugin that has it', () => {
    const { a, b, codes } = setup();
    a.setActionsSheetItems([selector(), selector()]);
    b.setActionsSheetItems([selector(), selector()]);
    expect(codes()).toEqual(Array(2).fill('warn:plugin_host_actions_sheet_item_repeated_id'));
  });

  it('names the plugin and the item in each record', () => {
    const { a, entries } = setup();
    a.setActionsSheetItems([selector(), selector()]);
    expect(entries[0]?.record.extraInfo).toMatchObject({ pluginName: 'PluginA', itemId: 'language' });
  });

  it('notifies subscribers on a change, and keeps the snapshot when an empty list replaces an empty one', () => {
    const { state, a } = setup();
    const listener = vi.fn();
    state.subscribe(listener);
    const empty = state.get();
    a.setActionsSheetItems([]);
    expect(listener).not.toHaveBeenCalled();
    expect(state.get()).toBe(empty);
    a.setActionsSheetItems([selector()]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(state.get()).not.toBe(empty);
    expect(state.get()).toBe(state.get());
  });

  it('gives React the rows and re-renders when a plugin sets them', () => {
    const { state, a } = setup();
    const { result } = renderHook(() => state.useRows());
    expect(result.current).toEqual([]);
    act(() => a.setActionsSheetItems([selector()]));
    expect(ids(result.current)).toEqual(['PluginA/language']);
  });

  it('finds one row by plugin and id, for the open list', () => {
    const { state, a, b } = setup();
    a.setActionsSheetItems([selector()]);
    b.setActionsSheetItems([selector({ label: 'B' })]);
    expect(state.find('PluginB', 'language')?.item.label).toBe('B');
    expect(state.find('PluginC', 'language')).toBeUndefined();
    const { result } = renderHook(() => state.useRow('PluginA', 'language'));
    expect(result.current?.item.label).toBe('Language');
    act(() => a.setActionsSheetItems([]));
    expect(result.current).toBeUndefined();
  });
});

describe('plugin host: openSelector', () => {
  it('opens the list of a selector item, naming its plugin and id', () => {
    const { a, opened, entries } = setup();
    a.setActionsSheetItems([selector()]);
    a.openSelector('language');
    expect(opened).toEqual([{ pluginName: 'PluginA', itemId: 'language' }]);
    expect(entries).toEqual([]);
  });

  it('logs and ignores an id with no selector item, an id of another plugin, and a pending item', () => {
    const { a, b, opened, codes } = setup();
    a.setActionsSheetItems([selector(), selector({ id: 'busy', pending: true })]);
    a.openSelector('missing');
    b.openSelector('language');
    a.openSelector('busy');
    expect(opened).toEqual([]);
    expect(codes()).toEqual([
      'warn:plugin_host_selector_not_found',
      'warn:plugin_host_selector_not_found',
      'warn:plugin_host_selector_pending',
    ]);
  });

  it('matches only a string id, and never throws on another value', () => {
    const { a, opened, codes } = setup();
    a.setActionsSheetItems([selector({ id: '5' })]);
    a.openSelector(5 as unknown as string);
    expect(() => a.openSelector(Object.create(null))).not.toThrow();
    expect(opened).toEqual([]);
    expect(codes()).toEqual(Array(2).fill('warn:plugin_host_selector_not_found'));
  });

  it('logs and ignores a call the app cannot show now, as when another dialog is open', () => {
    const { a, codes } = setup({ openList: () => false });
    a.setActionsSheetItems([selector()]);
    a.openSelector('language');
    expect(codes()).toEqual(['info:plugin_host_selector_blocked']);
  });

  it('logs and ignores a call when the app gave no way to open a list', () => {
    const rec = recorder();
    const state = createPluginActionsSheetState(rec.log, {});
    const a = state.membersFor('PluginA');
    a.setActionsSheetItems([selector()]);
    a.openSelector('language');
    expect(rec.codes()).toEqual(['info:plugin_host_selector_blocked']);
  });
});

describe('plugin host: choosing an option', () => {
  it('calls onChange with the picked value, and not for the option already selected, as the web selector does', () => {
    const { state, a } = setup();
    const onChange = vi.fn();
    a.setActionsSheetItems([selector({ onChange })]);
    expect(state.choose('PluginA', 'language', 'a')).toBe(false);
    expect(state.choose('PluginA', 'language', 'b')).toBe(true);
    expect(onChange.mock.calls).toEqual([['b']]);
  });

  it('calls the onChange of the latest description', () => {
    const { state, a } = setup();
    const old = vi.fn();
    const latest = vi.fn();
    a.setActionsSheetItems([selector({ onChange: old })]);
    a.setActionsSheetItems([selector({ onChange: latest })]);
    state.choose('PluginA', 'language', 'b');
    expect(old).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith('b');
  });

  it('calls nothing for a disabled option, an option no longer listed, a pending item or a missing item', () => {
    const { state, a } = setup();
    const onChange = vi.fn();
    a.setActionsSheetItems([selector({
      onChange,
      options: [{ value: 'a', label: 'A' }, { value: 'off', label: 'Off', disabled: true }],
    })]);
    expect(state.choose('PluginA', 'language', 'off')).toBe(false);
    expect(state.choose('PluginA', 'language', 'gone')).toBe(false);
    expect(state.choose('PluginA', 'other', 'a')).toBe(false);
    a.setActionsSheetItems([selector({ onChange, pending: true })]);
    expect(state.choose('PluginA', 'language', 'b')).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("calls the plugin's own item, so a class item's onChange and one that writes through this both run", () => {
    const { state, a } = setup();
    class LanguageItem {
      type = 'selector' as const;
      id = 'language';
      icon = 'translate';
      label = 'Language';
      value = 'a';
      options = [{ value: 'a', label: 'Option A' }, { value: 'b', label: 'Option B' }];
      picked: string[] = [];
      onChange(value: string): void { this.picked.push(value); }
    }
    const instance = new LanguageItem();
    const literal = {
      ...selector({ id: 'literal' }),
      last: '',
      onChange(value: string) { this.last = value; },
    };
    a.setActionsSheetItems([instance, literal]);
    expect(state.choose('PluginA', 'language', 'b')).toBe(true);
    expect(state.choose('PluginA', 'literal', 'b')).toBe(true);
    expect(instance.picked).toEqual(['b']);
    expect(literal.last).toBe('b');
  });

  it('reads a field from a prototype getter, once per call', () => {
    const { state, a } = setup();
    let reads = 0;
    class Item {
      type = 'selector' as const;
      id = 'language';
      icon = 'translate';
      label = 'Language';
      value = 'a';
      get options() { reads += 1; return [{ value: 'a', label: 'Option A' }]; }
      onChange(): void {}
    }
    expect(() => a.setActionsSheetItems([new Item()])).not.toThrow();
    expect(state.get()[0]?.item.options).toEqual([{ value: 'a', label: 'Option A' }]);
    expect(reads).toBe(1);
  });

  it('logs an onChange that returns a rejected promise', async () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({ onChange: () => Promise.reject(new Error('late')) as unknown as void })]);
    state.choose('PluginA', 'language', 'b');
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(codes()).toEqual(['error:plugin_host_selector_change_failed']);
  });

  it('logs an onChange that throws or rejects with a value that has no string form', async () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([
      selector({ onChange: () => { throw Object.create(null); } }),
      selector({ id: 'late', onChange: () => Promise.reject(Object.create(null)) as unknown as void }),
    ]);
    expect(() => state.choose('PluginA', 'language', 'b')).not.toThrow();
    state.choose('PluginA', 'late', 'b');
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(codes()).toEqual(Array(2).fill('error:plugin_host_selector_change_failed'));
  });

  it("calls onChange without reading the plugin function's own call property", () => {
    const { state, a } = setup();
    const picked: string[] = [];
    const onChange = (value: string) => { picked.push(value); };
    Object.defineProperty(onChange, 'call', { value: () => { throw new Error('own call'); } });
    a.setActionsSheetItems([selector({ onChange })]);
    state.choose('PluginA', 'language', 'b');
    expect(picked).toEqual(['b']);
  });

  it('logs a callable thenable that rejects, and ignores a then that cannot be read', async () => {
    const { state, a, codes } = setup();
    const callable = Object.assign(() => {}, {
      then: (_resolve: unknown, reject: (error: unknown) => void) => { reject(new Error('late')); },
    });
    const unreadable = {};
    Object.defineProperty(unreadable, 'then', { get: () => { throw new Error('no then'); } });
    a.setActionsSheetItems([
      selector({ onChange: () => callable as unknown as void }),
      selector({ id: 'other', onChange: () => unreadable as unknown as void }),
    ]);
    state.choose('PluginA', 'other', 'b');
    expect(codes()).toEqual([]);
    state.choose('PluginA', 'language', 'b');
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(codes()).toEqual(['error:plugin_host_selector_change_failed']);
  });

  it('logs nothing for a thenable that resolves, and logs once for one that rejects and throws', async () => {
    const { state, a, codes } = setup();
    const resolves = { then: (resolve: (value: unknown) => void) => { resolve('ok'); } };
    const resolvesLater = { then: (resolve: (value: unknown) => void) => { setTimeout(() => resolve('ok'), 0); } };
    const rejectsThenThrows = {
      then: (_resolve: unknown, reject: (error: unknown) => void) => { reject(new Error('no')); throw new Error('again'); },
    };
    a.setActionsSheetItems([
      selector({ id: 'now', onChange: () => resolves as unknown as void }),
      selector({ id: 'later', onChange: () => resolvesLater as unknown as void }),
      selector({ id: 'both', onChange: () => rejectsThenThrows as unknown as void }),
    ]);
    state.choose('PluginA', 'now', 'b');
    state.choose('PluginA', 'later', 'b');
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    expect(codes()).toEqual([]);
    state.choose('PluginA', 'both', 'b');
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(codes()).toEqual(['error:plugin_host_selector_change_failed']);
  });

  it('logs an onChange that throws, and keeps working', () => {
    const { state, a, codes } = setup();
    a.setActionsSheetItems([selector({ onChange: () => { throw new Error('boom'); } })]);
    expect(() => state.choose('PluginA', 'language', 'b')).not.toThrow();
    expect(codes()).toEqual(['error:plugin_host_selector_change_failed']);
  });
});

describe('plugin host: rows of active plugins', () => {
  const loaded = (name: string): LoadedPlugin => ({ name, host: {} as MobilePluginHost, parts: {} });

  it('shows only the rows of active plugins', () => {
    const { state, a, b } = setup();
    a.setActionsSheetItems([selector()]);
    b.setActionsSheetItems([selector()]);
    expect(ids(visibleRows(state.get(), [loaded('PluginB')]))).toEqual(['PluginB/language']);
    expect(visibleRows(state.get(), [])).toEqual([]);
  });

  it('returns the same rows when every plugin is active, so React keeps its memo', () => {
    const { state, a } = setup();
    a.setActionsSheetItems([selector()]);
    expect(visibleRows(state.get(), [loaded('PluginA')])).toBe(state.get());
  });

  it('gives React no rows until activation settles, then the active plugins rows as they change', () => {
    const { state, a, b } = setup();
    const activation = createPluginActivationState();
    a.setActionsSheetItems([selector()]);
    b.setActionsSheetItems([selector()]);
    const { result } = renderHook(() => useVisibleRows(state, activation));
    expect(result.current).toEqual([]);
    act(() => activation.settle(() => [loaded('PluginA')]));
    expect(ids(result.current)).toEqual(['PluginA/language']);
    act(() => a.setActionsSheetItems([selector({ id: 'other' })]));
    expect(ids(result.current)).toEqual(['PluginA/other']);
  });
});

describe('plugin host: spoken row label and announcements', () => {
  const row = (overrides: Partial<SelectorItem> = {}): ActionsSheetRow => {
    const { state, a } = setup();
    a.setActionsSheetItems([selector(overrides)]);
    const [first] = state.get();
    if (!first) throw new Error('no row');
    return first;
  };

  it('reads the spoken label, or else the label, then a colon and the selected option label', () => {
    expect(spokenLabelOf(row(), 'Updating')).toBe('Language: Option A');
    expect(spokenLabelOf(row({ accessibilityLabel: 'Listen in' }), 'Updating')).toBe('Listen in: Option A');
  });

  it('reads the pending text while pending: the plugin text, or else the app text', () => {
    expect(spokenLabelOf(row({ pending: true, pendingLabel: 'Switching' }), 'Updating')).toBe('Language: Switching');
    expect(spokenLabelOf(row({ pending: true }), 'Updating')).toBe('Language: Updating');
  });

  it('reads the label when the spoken label is empty', () => {
    expect(spokenLabelOf(row({ accessibilityLabel: '' }), 'Updating')).toBe('Language: Option A');
  });

  it('reads only the label when no option is selected', () => {
    expect(spokenLabelOf(row({ value: 'gone' }), 'Updating')).toBe('Language');
  });

  it('announces a new choice of a row already shown, once it is not pending', () => {
    let step = nextAnnouncements(new Map(), [row()]);
    expect(step.messages).toEqual([]);
    step = nextAnnouncements(step.settled, [row({ value: 'b', pending: true })]);
    expect(step.messages).toEqual([]);
    step = nextAnnouncements(step.settled, [row({ value: 'b' })]);
    expect(step.messages).toEqual(['Language: Option B']);
    step = nextAnnouncements(step.settled, [row({ value: 'b', label: 'Renamed' })]);
    expect(step.messages).toEqual([]);
  });

  it('announces nothing when a row first seen with no choice, or pending, gets its first choice', () => {
    let step = nextAnnouncements(new Map(), [row({ value: 'b', options: [{ value: 'a', label: 'Option A' }] })]);
    step = nextAnnouncements(step.settled, [row({ value: 'b' })]);
    expect(step.messages).toEqual([]);
    step = nextAnnouncements(new Map(), [row({ value: 'b', pending: true })]);
    step = nextAnnouncements(step.settled, [row({ value: 'b' })]);
    expect(step.messages).toEqual([]);
    step = nextAnnouncements(step.settled, [row({ value: 'a' })]);
    expect(step.messages).toEqual(['Language: Option A']);
  });

  it('announces nothing when the value names no option for a while and then the old one again', () => {
    let step = nextAnnouncements(new Map(), [row()]);
    step = nextAnnouncements(step.settled, [row({ value: 'gone' })]);
    step = nextAnnouncements(step.settled, [row()]);
    expect(step.messages).toEqual([]);
  });

  it('announces nothing when a pick ends on the old choice, and forgets a row that goes away', () => {
    let step = nextAnnouncements(new Map(), [row()]);
    step = nextAnnouncements(step.settled, [row({ value: 'b', pending: true })]);
    step = nextAnnouncements(step.settled, [row()]);
    expect(step.messages).toEqual([]);
    step = nextAnnouncements(step.settled, []);
    expect(step.settled.size).toBe(0);
    step = nextAnnouncements(step.settled, [row({ value: 'b' })]);
    expect(step.messages).toEqual([]);
  });
});

describe('plugin host: when an option list can open', () => {
  const free = {
    modalShown: false,
    modalProfile: null,
    loggedIn: true,
    blockedByBreakout: false,
    pluginActive: true,
    disposed: false,
    chatOpen: false,
    byUser: false,
  };

  it('opens in the meeting, for an active plugin, with no modal shown', () => {
    expect(canOpenList(free)).toBe(true);
  });

  it('replaces a plugin list, and never another modal such as a poll', () => {
    expect(canOpenList({ ...free, modalShown: true, modalProfile: PLUGIN_SELECTOR_PROFILE })).toBe(true);
    expect(canOpenList({ ...free, modalShown: true, modalProfile: 'receive_poll' })).toBe(false);
  });

  it('does not open out of the meeting, from a breakout room, for an inactive plugin, or after dispose', () => {
    expect(canOpenList({ ...free, loggedIn: false })).toBe(false);
    expect(canOpenList({ ...free, blockedByBreakout: true })).toBe(false);
    expect(canOpenList({ ...free, pluginActive: false })).toBe(false);
    expect(canOpenList({ ...free, disposed: true })).toBe(false);
  });

  it("does not close the user's open chat for a plugin's call, but does for a tap", () => {
    expect(canOpenList({ ...free, chatOpen: true })).toBe(false);
    expect(canOpenList({ ...free, chatOpen: true, byUser: true })).toBe(true);
  });

  it("reads the app's state for that rule", () => {
    const active = [{ name: 'PluginA', host: {} as MobilePluginHost, parts: {} }];
    const appState = {
      modal: { isShow: true, profile: 'receive_poll' },
      client: { sessionState: { loggedIn: true, mainRoomBlockedByBreakout: false } },
      chat: { isBottomChatOpen: true },
    };
    expect(listSlotStateFrom(appState, { active, pluginName: 'PluginA', disposed: false, byUser: false })).toEqual({
      modalShown: true,
      modalProfile: 'receive_poll',
      loggedIn: true,
      blockedByBreakout: false,
      pluginActive: true,
      disposed: false,
      chatOpen: true,
      byUser: false,
    });
    expect(listSlotStateFrom(appState, { active, pluginName: 'PluginB', disposed: true, byUser: true }))
      .toMatchObject({ pluginActive: false, disposed: true, byUser: true });
  });
});

describe('plugin host: setActionsSheetItems and openSelector members', () => {
  const hostOf = (actionsSheet?: ReturnType<typeof createPluginActionsSheetState>) => {
    let host: MobilePluginHost | undefined;
    const definition: MobilePluginDefinition = {
      name: 'PluginA',
      requiredHostApi: HOST_API_VERSION,
      create: (given) => { host = given; return {}; },
    };
    createPluginRegistry([definition], { isBreakout: false, log: () => {}, actionsSheet });
    if (!host) throw new Error('the plugin was not created');
    return host;
  };

  it("writes to the app's actions sheet state, as the calling plugin", () => {
    const opened: ActionsSheetOpenTarget[] = [];
    const state = createPluginActionsSheetState(() => {}, {
      openList: (target) => { opened.push(target); return true; },
    });
    const host = hostOf(state);
    host.setActionsSheetItems([selector()]);
    host.openSelector('language');
    expect(ids(state.get())).toEqual(['PluginA/language']);
    expect(opened).toEqual([{ pluginName: 'PluginA', itemId: 'language' }]);
  });

  it('throws when the app gave the host no actions sheet', () => {
    const host = hostOf();
    expect(() => host.setActionsSheetItems([])).toThrow('setActionsSheetItems is not available in this host version');
    expect(() => host.openSelector('x')).toThrow('openSelector is not available in this host version');
  });
});
