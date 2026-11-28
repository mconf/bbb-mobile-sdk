import { useSyncExternalStore } from 'react';
import type { GraphqlResult, HostCurrentUser } from '@mconf/bbb-mobile-plugin-api';

type Result = GraphqlResult<HostCurrentUser>;

const LOADING: Result = Object.freeze({ loading: true });
const NO_USER: Result = Object.freeze({ loading: false });

const isObject = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null
);

// The contract's fields of the app's user_current row, or undefined when the row is
// missing or a field is not of its type. The column presenter can be null.
const userFrom = (data: unknown): HostCurrentUser | undefined => {
  const row = isObject(data) && Array.isArray(data.user_current) ? data.user_current[0] : undefined;
  if (!isObject(row)) return undefined;
  const {
    userId, extId, name, role,
  } = row;
  if (typeof userId !== 'string' || typeof extId !== 'string'
    || typeof name !== 'string' || typeof role !== 'string') return undefined;
  return Object.freeze({
    userId, extId, name, role, presenter: row.presenter === true,
  });
};

const sameUser = (a: HostCurrentUser | undefined, b: HostCurrentUser | undefined): boolean => (
  a === b || (a !== undefined && b !== undefined && a.userId === b.userId && a.extId === b.extId
    && a.name === b.name && a.role === b.role && a.presenter === b.presenter)
);

export interface PluginCurrentUserState {
  get(): Result;
  // Takes the app's current-user hook result: { data, loading, error }, with null for
  // no data and no error (useDeduplicatedSubscription.js).
  set(read: unknown): void;
  // What each plugin's host.useCurrentUser() is.
  useCurrentUser(): Result;
}

// The user running the App, as the app's own user_current subscription has it. The
// app's hook starts every mount as loading. The host keeps its last result instead:
// the contract lets only custom subscriptions go back to loading.
export function createPluginCurrentUserState(): PluginCurrentUserState {
  let snapshot = LOADING;
  const listeners = new Set<() => void>();
  const get = () => snapshot;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };

  return {
    get,
    set(read) {
      if (!isObject(read) || read.loading === true) return;
      const user = userFrom(read.data);
      const error = read.error ?? undefined;
      const data = sameUser(user, snapshot.data) ? snapshot.data : user;
      if (!snapshot.loading && data === snapshot.data && error === snapshot.error) return;
      const errorPart = error === undefined ? {} : { error };
      if (data !== undefined) snapshot = Object.freeze({ loading: false, data, ...errorPart });
      else if (error !== undefined) snapshot = Object.freeze({ loading: false, ...errorPart });
      else snapshot = NO_USER;
      listeners.forEach((listener) => listener());
    },
    useCurrentUser: () => useSyncExternalStore(subscribe, get),
  };
}
