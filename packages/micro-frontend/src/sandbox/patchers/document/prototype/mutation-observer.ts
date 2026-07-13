import { nativeDocument } from "../../../global";

const patchCacheWeakMap = new WeakMap<object, unknown>();

export function patch() {
  // patch MutationObserver.prototype.observe to avoid type error
  // https://github.com/umijs/qiankun/issues/2406
  const nativeMutationObserverObserveFn = Object.getOwnPropertyDescriptor(
    MutationObserver.prototype,
    "observe",
  )?.value as typeof MutationObserver.prototype.observe;
  if (!patchCacheWeakMap.has(nativeMutationObserverObserveFn)) {
    const observe = function observe(
      this: MutationObserver,
      target: Node,
      options: MutationObserverInit,
    ) {
      const realTarget = target instanceof Document ? nativeDocument : target;
      return nativeMutationObserverObserveFn.call(this, realTarget, options);
    };

    MutationObserver.prototype.observe = observe;
    patchCacheWeakMap.set(nativeMutationObserverObserveFn, observe);
  }

  return function free() {
    MutationObserver.prototype.observe = nativeMutationObserverObserveFn;
    patchCacheWeakMap.delete(nativeMutationObserverObserveFn);
  };
}
