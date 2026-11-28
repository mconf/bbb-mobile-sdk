import type { GraphqlResult, HostUserBasicInfo } from '@mconf/bbb-mobile-plugin-api';

type Result = GraphqlResult<{ user: readonly HostUserBasicInfo[] }>;

// Every user in the meeting the server shows this user, bots included, in the web
// client's order. While the user list is locked, the server's row filter hides every
// user but the moderators from a locked viewer. It hides the viewer's own row too.
export const USERS_BASIC_INFO_QUERY = 'subscription PluginHostUsersBasicInfo { '
  + 'user(order_by: [{ nameSortable: asc }, { userId: asc }]) { userId extId name isModerator bot } }';

const LOADING: Result = Object.freeze({ loading: true });

const isObject = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null
);

// A row whose ids or name are not strings is skipped, as the current user's is.
const userFrom = (row: unknown): HostUserBasicInfo[] => {
  if (!isObject(row)) return [];
  const { userId, extId, name } = row;
  if (typeof userId !== 'string' || typeof extId !== 'string' || typeof name !== 'string') return [];
  return [Object.freeze({
    userId, extId, name, isModerator: row.isModerator === true, bot: row.bot === true,
  })];
};

const sameUsers = (a: readonly HostUserBasicInfo[], b: readonly HostUserBasicInfo[]) => (
  a.length === b.length && a.every((x, i) => x.userId === b[i].userId && x.extId === b[i].extId
    && x.name === b[i].name && x.isModerator === b[i].isModerator && x.bot === b[i].bot)
);

// The contract's shape of a result of USERS_BASIC_INFO_QUERY. A result with no list
// gives no data. The data of `previous` is kept while the list is the same.
export const usersBasicInfoFrom = (result: GraphqlResult<unknown>, previous?: Result): Result => {
  if (result.loading) return LOADING;
  const rows = isObject(result.data) ? result.data.user : undefined;
  const errorPart = result.error === undefined ? {} : { error: result.error };
  if (!Array.isArray(rows)) return Object.freeze({ loading: false, ...errorPart });
  const user = rows.flatMap(userFrom);
  if (previous?.data && sameUsers(previous.data.user, user)) {
    if (previous.error === result.error) return previous;
    return Object.freeze({ loading: false, data: previous.data, ...errorPart });
  }
  const data = Object.freeze({ user: Object.freeze(user) });
  return Object.freeze({ loading: false, data, ...errorPart });
};

// A plugin's useUsersBasicInfo, on that plugin's useCustomSubscription. All plugins of
// an App share the one subscription. Each delivery is mapped once for the plugin's
// hooks, and a resend of an equal list, as after a reconnect, keeps the same result.
export const createUseUsersBasicInfo = (
  useCustomSubscription: (query: string) => GraphqlResult<unknown>,
) => {
  const mapped = new WeakMap<object, Result>();
  let last: Result | undefined;
  return (): Result => {
    const result = useCustomSubscription(USERS_BASIC_INFO_QUERY);
    let out = mapped.get(result);
    if (!out) {
      out = usersBasicInfoFrom(result, last);
      mapped.set(result, out);
      last = out;
    }
    return out;
  };
};
