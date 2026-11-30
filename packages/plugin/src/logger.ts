/* eslint-disable no-console */
export interface Logger {
  info(message: string): void;
  warn(message: string): void;
}

export function createLogger(): Logger {
  return {
    info: (message: string) => console.debug(message),
    warn: (message: string) => console.warn(message),
  };
}
