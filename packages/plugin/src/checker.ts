import { getBundleOverview, type BuildStats } from '@vite-bundle-explorer/shared';

import { createLogger, type Logger } from './logger';

interface CheckStatsOptions {
  failOnWarning?: boolean;
  logger?: Logger;
}
export function checkStats(stats: BuildStats, options: CheckStatsOptions) {
  const failOnWarning = options?.failOnWarning ?? false;
  const logger = options?.logger ?? createLogger();

  const report = getBundleOverview(stats);
  if (report.duplicatedDependencies.length > 0) {
    logger.warn('Output bundle has duplicated dependencies');
    for (const dep of report.duplicatedDependencies) {
      logger.warn(`- ${dep.name} has ${dep.count} different versions`);
    }
  }

  if (failOnWarning && report.hasWarnings) {
    throw new Error(
      // eslint-disable-next-line vue/max-len
      '[plugin stats-plugin] Cancelling build due to failOnWarning option. Check [plugin stats-plugin] warnings for more details.',
    );
  }
}
