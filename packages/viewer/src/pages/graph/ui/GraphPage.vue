<script lang="ts" setup>
import { ref, watch } from 'vue';

import type { BuildStats } from '@/entities/bundle-stats';
import SplitLayout from '@/shared/layouts/SplitLayout.vue';

import GraphView from './GraphView.vue';
import GraphViewOptions from './GraphViewOptions.vue';
import { optionsFactory, type GraphOptions } from '../model/graph';

const props = defineProps<{
  stats: BuildStats;
  options: Record<string, unknown>;
}>();

const options = ref(optionsFactory(props.stats, props.options as unknown as GraphOptions));
watch([() => props.options, () => props.stats], ([newOptions, newStats]) => {
  options.value = optionsFactory(newStats, newOptions as unknown as GraphOptions);
});
</script>

<template>
  <SplitLayout>
    <template #aside>
      <GraphViewOptions v-model="options" :stats />
    </template>
    <template #main>
      <GraphView :stats :options class="h-full w-full" />
    </template>
  </SplitLayout>
</template>
