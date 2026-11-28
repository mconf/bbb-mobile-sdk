// The GraphQL middleware reads at most 9,999,999 bytes per WebSocket message. On a larger
// one it closes the app's whole socket (bbb-graphql-middleware, connhandler.go). The
// limit below leaves 64 KiB for the frame's other fields, and for the __typename fields
// Apollo may add to a query.
export const MAX_OPERATION_BYTES = 9999999 - 65536;

// UTF-8 bytes, as the socket sends them.
export const utf8Length = (text: string): number => text
  .replace(/[\ud800-\udbff][\udc00-\udfff]/g, 'xxxx')
  .replace(/[\u0800-\uffff]/g, 'xxx')
  .replace(/[\u0080-\u07ff]/g, 'xx')
  .length;

// The query and the variables in the socket's JSON frame. Callers pass the query as the
// transport sends it when they can (use-plugin-graphql.js prints it), else its source.
export const operationBytes = (query: string, variables: unknown): number => (
  utf8Length(JSON.stringify({ query, variables }))
);
