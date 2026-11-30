// How the plugin host writes its own records and the plugins' records. The app
// passes one in, so that the host's TypeScript files import no React Native code
// and their tests run under plugin-api's vitest.
export type HostLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface HostLogRecord {
  logCode: string;
  extraInfo?: Record<string, unknown>;
}

export type HostLog = (level: HostLogLevel, record: HostLogRecord, message: string) => void;

// A plugin can throw anything, even a value whose name, message or string form throws. A
// field that cannot be read gives the value's type instead.
export const errorInfo = (error: unknown): Record<string, unknown> => {
  const read = (field: () => unknown): string => {
    try {
      const value = field();
      return typeof value === 'string' ? value : String(value);
    } catch {
      return typeof error;
    }
  };
  return {
    errorName: read(() => (error instanceof Error ? error.name : typeof error)),
    errorMessage: read(() => (error instanceof Error ? error.message : error)),
  };
};
