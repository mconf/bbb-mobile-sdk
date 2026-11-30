import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type {
  ActionsSheetItem,
  MobilePluginHost,
  SelectorItem,
  SelectorOption,
} from '@mconf/bbb-mobile-plugin-api';
import {
  errorInfo, type HostLog, type HostLogLevel, type HostLogRecord
} from './log';
import type { PluginActivationState } from './activation-state';
import type { PluginRegistry } from './registry';

// The option list a plugin asks the app to open, by its plugin and item id.
export interface ActionsSheetOpenTarget {
  pluginName: string;
  itemId: string;
}

// One row the app draws in the actions sheet: a plugin's checked selector item.
export interface ActionsSheetRow {
  // Unique among all rows: the plugin name and the item id.
  readonly key: string;
  readonly pluginName: string;
  // A plain copy of the plugin's item, with only the fields and options that can be drawn.
  readonly item: SelectorItem;
  // The plugin's own item, the `this` of its onChange.
  readonly source: object;
  // The icon name, or null when the icon set does not have it.
  readonly icon: string | null;
  // The option whose value is the item's value, or null when none has it.
  readonly selected: SelectorOption | null;
}

export interface ActionsSheetOptions {
  // Whether the app's icon set has this name. Without it, every name is drawn.
  hasIcon?: (name: string) => boolean;
  // Shows the option list of an item. It returns false when the app cannot show it now,
  // for example while another dialog is open.
  openList?: (target: ActionsSheetOpenTarget) => boolean;
}

export interface PluginActionsSheetState {
  get(): readonly ActionsSheetRow[];
  subscribe(listener: () => void): () => void;
  useRows(): readonly ActionsSheetRow[];
  find(pluginName: string, itemId: string): ActionsSheetRow | undefined;
  useRow(pluginName: string, itemId: string): ActionsSheetRow | undefined;
  // Calls the item's onChange for an option the user picked, unless it is the selected one.
  // Returns whether it was called.
  choose(pluginName: string, itemId: string, value: string): boolean;
  // The two host members of one plugin. Rows keep the order of each plugin's first call
  // here, which is the order the registry creates the plugins in.
  membersFor(pluginName: string): Pick<MobilePluginHost, 'setActionsSheetItems' | 'openSelector'>;
}

interface Problem {
  // Identifies the problem across calls, so a repeated one is logged once.
  key: string;
  level: HostLogLevel;
  record: HostLogRecord;
  message: string;
}

const NO_ROWS: readonly ActionsSheetRow[] = Object.freeze([]);

const isObject = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null
);

// A copy made by index, so the plugin's own iterator, if any, is not run, and a hole in a
// sparse list becomes undefined.
const copyList = (list: ArrayLike<unknown>): unknown[] => {
  const { length } = list;
  const copy: unknown[] = [];
  for (let index = 0; index < length; index += 1) copy.push(list[index]);
  return copy;
};

// The `then` of a value an onChange returned, read once. A getter that throws gives none:
// the onChange itself ran.
const thenOf = (value: unknown): unknown => {
  if (!isObject(value) && typeof value !== 'function') return undefined;
  try {
    return (value as { then?: unknown }).then;
  } catch {
    return undefined;
  }
};

// A plugin value in a log record or message. String() can throw, as on an object whose
// toString throws, so only a string is kept as it is.
const describe = (value: unknown): string => (typeof value === 'string' ? value : typeof value);

const rowKey = (pluginName: string, itemId: string): string => JSON.stringify([pluginName, itemId]);

const ITEM_TEXT_FIELDS = ['accessibilityLabel', 'pendingLabel', 'badge'] as const;
const OPTION_TEXT_FIELDS = ['accessibilityLabel', 'description', 'badge'] as const;

// The contract fields, read once from the plugin's object. A field may be inherited or a
// getter, as on a class instance, so the object is read, never spread.
const SELECTOR_FIELDS = [
  'icon', 'label', 'accessibilityLabel', 'value', 'options', 'pending', 'pendingLabel', 'badge',
  'onChange',
] as const;
const OPTION_FIELDS = ['value', 'label', 'accessibilityLabel', 'description', 'badge', 'disabled'] as const;

const readFields = <K extends string>(source: object, fields: readonly K[]): Record<K, unknown> => {
  const read = {} as Record<K, unknown>;
  fields.forEach((field) => { read[field] = (source as Record<string, unknown>)[field]; });
  return read;
};

// The optional fields the app draws as text. A value that is not a string would crash the
// render, so it is left out. Returns the names of the fields left out.
const keepText = (
  read: Record<string, unknown>,
  fields: readonly string[],
  into: Record<string, unknown>,
): string[] => fields.filter((field) => {
  const value = read[field];
  if (typeof value === 'string') into[field] = value;
  return value !== undefined && typeof value !== 'string';
});

// The app's modal profile of an option list (src/components/modal).
export const PLUGIN_SELECTOR_PROFILE = 'plugin_selector';

export interface ListSlotState {
  modalShown: boolean;
  modalProfile: unknown;
  loggedIn: boolean;
  blockedByBreakout: boolean;
  pluginActive: boolean;
  disposed: boolean;
  chatOpen: boolean;
  // A tap on the row, rather than the plugin's openSelector.
  byUser: boolean;
}

// An option list opens only where the user can see it. A breakout room draws no modal of
// the main room, so a list opened there would show only after the user comes back.
//
// A list may replace another list, which a plugin can open again. It never replaces another
// modal, such as a poll or an invite, since the app would not show that modal again. A
// modal closes the chat sheet, so a plugin's call is ignored while the chat is open.
export function canOpenList(state: ListSlotState): boolean {
  if (!state.loggedIn || state.blockedByBreakout || !state.pluginActive) return false;
  if (state.disposed || (state.chatOpen && !state.byUser)) return false;
  return !state.modalShown || state.modalProfile === PLUGIN_SELECTOR_PROFILE;
}

// The parts of the app's Redux state that canOpenList reads.
export interface ListSlotAppState {
  modal: { isShow: boolean; profile: unknown };
  client: { sessionState: { loggedIn: boolean; mainRoomBlockedByBreakout: boolean } };
  chat: { isBottomChatOpen: boolean };
}

export function listSlotStateFrom(
  appState: ListSlotAppState,
  {
    active, pluginName, disposed, byUser
  }: {
    active: PluginRegistry; pluginName: string; disposed: boolean; byUser: boolean;
  },
): ListSlotState {
  return {
    modalShown: appState.modal.isShow,
    modalProfile: appState.modal.profile,
    loggedIn: appState.client.sessionState.loggedIn,
    blockedByBreakout: appState.client.sessionState.mainRoomBlockedByBreakout,
    pluginActive: active.some((plugin) => plugin.name === pluginName),
    disposed,
    chatOpen: appState.chat.isBottomChatOpen,
    byUser,
  };
}

// Checks one plugin's items as the contract describes. It returns the rows to draw and
// every problem found, which the caller logs.
function checkItems(
  pluginName: string,
  items: unknown,
  hasIcon: (name: string) => boolean,
): { rows: ActionsSheetRow[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const problem = (
    level: HostLogLevel,
    logCode: string,
    itemId: unknown,
    message: string,
    extraInfo: Record<string, unknown> = {},
  ): void => {
    problems.push({
      // Items without a string id are told apart by type and place.
      key: JSON.stringify([
        logCode, describe(itemId), extraInfo.icon ?? null, extraInfo.occurrence ?? null,
        extraInfo.fields ?? null, extraInfo.type ?? null,
        typeof itemId === 'string' ? null : extraInfo.index ?? null,
      ]),
      level,
      record: { logCode, extraInfo: { pluginName, itemId: describe(itemId), ...extraInfo } },
      message: `Plugin ${pluginName}: ${message}`,
    });
  };

  // Copied once, so a list whose length or entries are getters is read only here.
  let list: readonly unknown[];
  try {
    if (!Array.isArray(items)) throw new TypeError('not a list');
    list = copyList(items);
  } catch {
    problem(
      'error',
      'plugin_host_actions_sheet_items_invalid',
      undefined,
      'the actions sheet items are not a list; none are shown',
      { type: typeof items }
    );
    return { rows: [], problems };
  }

  const rows: ActionsSheetRow[] = [];
  // How many times each id was seen, in items of every type, so each later item with the
  // same id is logged on its own.
  const ids = new Map<string, number>();
  // The id of the item being checked, once read, for the record of an item that throws.
  let readId: unknown;
  // Throws when the plugin's item cannot be read; the caller drops it.
  const checkItem = (source: unknown, index: number): void => {
    if (!isObject(source)) {
      problem(
        'warn',
        'plugin_host_actions_sheet_item_type_unknown',
        undefined,
        'an actions sheet item of an unknown type is ignored',
        { index, type: typeof source }
      );
      return;
    }
    // The type and id first: another type's fields are not read.
    const head = readFields(source, ['type', 'id'] as const);
    const { id } = head;
    readId = id;
    const occurrence = typeof id === 'string' ? (ids.get(id) ?? 0) : 0;
    if (typeof id === 'string') ids.set(id, occurrence + 1);

    if (head.type !== 'selector') {
      problem(
        'warn',
        'plugin_host_actions_sheet_item_type_unknown',
        id,
        'an actions sheet item of an unknown type is ignored',
        { index, type: describe(head.type) }
      );
      return;
    }
    const read = { ...head, ...readFields(source, SELECTOR_FIELDS) };
    const { label, value, onChange } = read;
    if (typeof id !== 'string' || typeof label !== 'string' || typeof value !== 'string'
      || !Array.isArray(read.options) || typeof onChange !== 'function') {
      problem(
        'error',
        'plugin_host_actions_sheet_item_invalid',
        id,
        'a selector item without an id, label, value, options or onChange is dropped',
        { index }
      );
      return;
    }
    if (occurrence > 0) {
      problem(
        'warn',
        'plugin_host_actions_sheet_item_repeated_id',
        id,
        `actions sheet item "${id}" is dropped: an earlier item has its id`,
        { index, occurrence }
      );
      return;
    }

    const dropped: string[] = [];
    // A value picks one option, so only the first option with each value is kept.
    const values = new Set<string>();
    let invalidOptions = 0;
    let repeatedValues = 0;
    const options: SelectorOption[] = [];
    copyList(read.options as ArrayLike<unknown>).forEach((rawOption) => {
      let option: Record<(typeof OPTION_FIELDS)[number], unknown> | null = null;
      try {
        if (isObject(rawOption)) option = readFields(rawOption, OPTION_FIELDS);
      } catch {
        option = null;
      }
      if (!option || typeof option.value !== 'string' || typeof option.label !== 'string') {
        invalidOptions += 1;
        return;
      }
      if (values.has(option.value)) {
        repeatedValues += 1;
        return;
      }
      values.add(option.value);
      const kept: Record<string, unknown> = { value: option.value, label: option.label };
      keepText(option, OPTION_TEXT_FIELDS, kept).forEach((field) => { dropped.push(`options.${field}`); });
      if (option.disabled === true) kept.disabled = true;
      options.push(Object.freeze(kept) as unknown as SelectorOption);
    });
    if (invalidOptions > 0) {
      problem(
        'warn',
        'plugin_host_actions_sheet_option_invalid',
        id,
        `selector "${id}" leaves out the options without a string value and label`
      );
    }
    if (repeatedValues > 0) {
      problem(
        'warn',
        'plugin_host_actions_sheet_option_repeated_value',
        id,
        `selector "${id}" leaves out the later options with a repeated value`
      );
    }
    if (options.length === 0) {
      problem(
        'warn',
        'plugin_host_actions_sheet_options_empty',
        id,
        `selector "${id}" has no option to draw and is dropped`
      );
      return;
    }

    const item: Record<string, unknown> = {
      type: 'selector',
      id,
      icon: typeof read.icon === 'string' ? read.icon : '',
      label,
      value,
      options: Object.freeze(options),
      pending: read.pending === true,
      onChange,
    };
    dropped.unshift(...keepText(read, ITEM_TEXT_FIELDS, item));
    if (dropped.length > 0) {
      const fields = [...new Set(dropped)];
      problem(
        'warn',
        'plugin_host_actions_sheet_field_invalid',
        id,
        `selector "${id}" leaves out text fields that are not strings: ${fields.join(', ')}`,
        { fields }
      );
    }
    const icon = typeof read.icon === 'string' && hasIcon(read.icon) ? read.icon : null;
    if (icon === null) {
      problem(
        'warn',
        'plugin_host_actions_sheet_icon_unknown',
        id,
        `selector "${id}" names an icon the app does not have; the row has no icon`,
        { icon: describe(read.icon) }
      );
    }
    const selected = options.find((option) => option.value === value) ?? null;
    if (selected === null) {
      problem(
        'warn',
        'plugin_host_actions_sheet_value_unknown',
        id,
        `selector "${id}" has a value that names no option; the row shows no choice`
      );
    }
    rows.push(Object.freeze({
      key: rowKey(pluginName, id),
      pluginName,
      item: Object.freeze(item) as unknown as SelectorItem,
      source: source as object,
      icon,
      selected,
    }));
  };
  list.forEach((source, index) => {
    readId = undefined;
    try {
      checkItem(source, index);
    } catch (error) {
      problem(
        'error',
        'plugin_host_actions_sheet_item_unreadable',
        readId,
        'an actions sheet item that cannot be read is dropped',
        { index, ...errorInfo(error) }
      );
    }
  });
  return { rows, problems };
}

// The rows of the active plugins. A plugin that is loaded but not active can still call
// setActionsSheetItems, and so can one whose create() threw before it returned.
export function visibleRows(
  rows: readonly ActionsSheetRow[],
  active: PluginRegistry,
): readonly ActionsSheetRow[] {
  const names = new Set(active.map((plugin) => plugin.name));
  const shown = rows.filter((row) => names.has(row.pluginName));
  return shown.length === rows.length ? rows : shown;
}

// The rows to draw: those of the active plugins, for React.
export function useVisibleRows(
  state: PluginActionsSheetState,
  activation: PluginActivationState,
): readonly ActionsSheetRow[] {
  const rows = state.useRows();
  const { active } = useSyncExternalStore(activation.subscribe, activation.get);
  return useMemo(() => visibleRows(rows, active), [rows, active]);
}

// What screen readers say for a row: its spoken label, a colon and the selected option,
// or the pending text while it is pending.
export function spokenLabelOf(row: ActionsSheetRow, hostPendingText: string): string {
  const { item, selected } = row;
  const name = item.accessibilityLabel || item.label;
  if (item.pending === true) return `${name}: ${item.pendingLabel || hostPendingText}`;
  return selected ? `${name}: ${selected.label}` : name;
}

// Which rows have a new choice to announce. `settled` holds each row's last choice while it
// was not pending and named an option. A row's first such choice is what it starts with,
// not a change, so it announces nothing. Neither does a row that leaves pending on the
// choice it had before.
export function nextAnnouncements(
  settled: ReadonlyMap<string, string>,
  rows: readonly ActionsSheetRow[],
): { settled: Map<string, string>; messages: string[] } {
  const next = new Map<string, string>();
  const messages: string[] = [];
  rows.forEach((row) => {
    const before = settled.get(row.key);
    const value = row.item.pending === true ? undefined : row.selected?.value;
    if (value === undefined) {
      if (before !== undefined) next.set(row.key, before);
      return;
    }
    next.set(row.key, value);
    if (before !== undefined && value !== before) messages.push(spokenLabelOf(row, ''));
  });
  return { settled: next, messages };
}

// The actions sheet items of one App mount's plugins. Plugins write them through their
// host, and the app reads the rows to draw. Reads return the same snapshot until a plugin
// sets its items again, as useSyncExternalStore requires.
export function createPluginActionsSheetState(
  log: HostLog,
  { hasIcon = () => true, openList }: ActionsSheetOptions,
): PluginActionsSheetState {
  const byPlugin = new Map<string, readonly ActionsSheetRow[]>();
  // The problems of each plugin's last call. A plugin may send its items again on every
  // change of its state, so only a problem the last call did not have is logged.
  const lastProblems = new Map<string, ReadonlySet<string>>();
  let snapshot = NO_ROWS;
  const listeners = new Set<() => void>();

  const get = () => snapshot;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const find = (pluginName: string, itemId: string) => (
    (byPlugin.get(pluginName) ?? NO_ROWS).find((row) => row.item.id === itemId)
  );

  const setItems = (pluginName: string, items: readonly ActionsSheetItem[]): void => {
    const { rows, problems } = checkItems(pluginName, items, hasIcon);
    const before = lastProblems.get(pluginName) ?? new Set<string>();
    problems.forEach(({
      key, level, record, message,
    }) => {
      if (!before.has(key)) log(level, record, message);
    });
    lastProblems.set(pluginName, new Set(problems.map(({ key }) => key)));

    const previous = byPlugin.get(pluginName) ?? NO_ROWS;
    if (previous.length === 0 && rows.length === 0) return;
    byPlugin.set(pluginName, Object.freeze(rows));
    snapshot = Object.freeze([...byPlugin.values()].flat());
    listeners.forEach((listener) => listener());
  };

  const openSelector = (pluginName: string, id: unknown): void => {
    const itemId = describe(id);
    const row = typeof id === 'string' ? find(pluginName, id) : undefined;
    const extraInfo = { pluginName, itemId };
    if (!row) {
      log(
        'warn',
        { logCode: 'plugin_host_selector_not_found', extraInfo },
        typeof id === 'string'
          ? `Plugin ${pluginName}: openSelector ignored: no selector item has the id "${id}"`
          : `Plugin ${pluginName}: openSelector ignored: the id is not a string (${itemId})`
      );
      return;
    }
    if (row.item.pending === true) {
      log(
        'warn',
        { logCode: 'plugin_host_selector_pending', extraInfo },
        `Plugin ${pluginName}: openSelector ignored: selector "${itemId}" is pending`
      );
      return;
    }
    if (!openList?.({ pluginName, itemId })) {
      log(
        'info',
        { logCode: 'plugin_host_selector_blocked', extraInfo },
        `Plugin ${pluginName}: openSelector ignored: the app cannot show the list now`
      );
    }
  };

  return {
    get,
    subscribe,
    useRows: () => useSyncExternalStore(subscribe, get),
    find,
    useRow(pluginName, itemId) {
      const read = useCallback(() => find(pluginName, itemId), [pluginName, itemId]);
      return useSyncExternalStore(subscribe, read);
    },
    choose(pluginName, itemId, value) {
      const row = find(pluginName, itemId);
      if (!row || row.item.pending === true) return false;
      // As the web client's selector: picking the selected option changes nothing.
      if (value === row.item.value) return false;
      const option = row.item.options.find((candidate) => candidate.value === value);
      if (!option || option.disabled === true) return false;
      const failed = (error: unknown) => log('error', {
        logCode: 'plugin_host_selector_change_failed',
        extraInfo: { pluginName, itemId, ...errorInfo(error) },
      }, `Plugin ${pluginName}: onChange of selector "${itemId}" failed`);
      try {
        // Called on the plugin's own item, so a method that uses `this` works.
        const result: unknown = Reflect.apply(row.item.onChange, row.source, [value]);
        const then = thenOf(result);
        if (typeof then === 'function') {
          // Wrapped in a promise, so the plugin's then gets real handlers, settles it once,
          // and a throw inside it is a rejection.
          new Promise((resolve, reject) => { Reflect.apply(then, result, [resolve, reject]); })
            .then(undefined, failed);
        }
      } catch (error) {
        failed(error);
      }
      return true;
    },
    membersFor(pluginName) {
      if (!byPlugin.has(pluginName)) byPlugin.set(pluginName, NO_ROWS);
      return {
        setActionsSheetItems: (items) => setItems(pluginName, items),
        openSelector: (id) => openSelector(pluginName, id),
      };
    },
  };
}
