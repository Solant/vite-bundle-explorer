import {
  inject,
  provide, ref, shallowRef, type InjectionKey, type Ref,
} from 'vue';

interface RouterInstance {
  view: Ref<string>;
  options: Ref<Record<string, unknown>>;
}

const microRouterSymbol = Symbol('microRouter') as InjectionKey<RouterInstance>;

export function createMicroRouter(options: { initial: { view: string; options: Record<string, unknown> } }) {
  const instance = {
    view: ref(options.initial.view),
    options: shallowRef(options.initial.options),
  };

  provide(microRouterSymbol, instance);

  return instance;
}

export function useMicroRouter() {
  const router = inject(microRouterSymbol);
  if (!router) throw new Error('No micro router found');

  return {
    changeView(view: string, payload: Record<string, unknown>) {
      router.view.value = view;
      router.options.value = payload;
    },
  };
}
