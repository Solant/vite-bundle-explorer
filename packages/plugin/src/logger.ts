export interface Logger {
  info(message: string): void;
  warn(message: string): void;
}

type LogFn = (message: string) => void;
export function createLogger(info: LogFn, warn: LogFn): Logger {
  return {
    info,
    warn,
  };
}

// eslint-disable-next-line no-console
export const consoleLogger = createLogger(console.log, console.warn);
