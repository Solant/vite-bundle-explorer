import {
  type BuildStats,
  getAvailableMetrics,
  isDependency,
  isVirtual,
  type Metric,
} from '@/entities/bundle-stats';

export interface GraphOptions {
  metric: Metric;
  compact: boolean;
  spreadLayout: boolean;
  hiddenModules: number[];
}

export function optionsFactory(buildStats: BuildStats, options: GraphOptions): GraphOptions {
  const hiddenModules = options.hiddenModules ?? buildStats.moduleFileNames.reduce((acc, name, index) => {
    if (isDependency(name) || isVirtual(name, buildStats)) {
      acc.push(index);
    }

    return acc;
  }, [] as number[]);

  return {
    metric: getAvailableMetrics(buildStats)[0],
    compact: false,
    spreadLayout: false,
    hiddenModules,
  };
}
