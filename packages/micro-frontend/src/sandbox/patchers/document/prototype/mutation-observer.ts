import { nativeDocument } from "../../../global";

let isPatched = false;
let ownObserveDescriptor: PropertyDescriptor | undefined;
let hasOwnObserve = false;

export function patch() {
  // patch MutationObserver.prototype.observe to avoid type error
  // https://github.com/umijs/qiankun/issues/2406
  if (!isPatched) {
    hasOwnObserve = Object.prototype.hasOwnProperty.call(MutationObserver.prototype, "observe");
    ownObserveDescriptor = Object.getOwnPropertyDescriptor(MutationObserver.prototype, "observe");
    const rawObserve = (ownObserveDescriptor?.value ??
      Reflect.get(
        MutationObserver.prototype,
        "observe",
      )) as typeof MutationObserver.prototype.observe;
    if (typeof rawObserve === "function") {
      MutationObserver.prototype.observe = function observe(
        this: MutationObserver,
        target: Node,
        options: MutationObserverInit,
      ) {
        const realTarget = target instanceof Document ? nativeDocument : target;
        return rawObserve.call(this, realTarget, options);
      };
      isPatched = true;
    }
  }

  return function free() {
    if (isPatched) {
      if (hasOwnObserve && ownObserveDescriptor) {
        Object.defineProperty(MutationObserver.prototype, "observe", ownObserveDescriptor);
      } else {
        Reflect.deleteProperty(MutationObserver.prototype, "observe");
      }
      ownObserveDescriptor = undefined;
      hasOwnObserve = false;
      isPatched = false;
    }
  };
}
