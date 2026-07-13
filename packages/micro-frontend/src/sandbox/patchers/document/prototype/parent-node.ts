import { getCurrentRunningSandbox, setCurrentRunningSandbox } from "../context";

const patchCacheWeakMap = new WeakMap<object, unknown>();

export function patch() {
  // TODO https://github.com/umijs/qiankun/pull/2415 Not support yet as getCurrentRunningApp api is not reliable
  // patch parentNode getter to avoid document === html.parentNode
  // https://github.com/umijs/qiankun/issues/2408#issuecomment-1446229105
  const parentNodeDescriptor = Object.getOwnPropertyDescriptor(Node.prototype, "parentNode");
  if (parentNodeDescriptor && !patchCacheWeakMap.has(parentNodeDescriptor)) {
    const parentNodeGetter = Reflect.get(parentNodeDescriptor, "get") as
      | (() => Node | null)
      | undefined;
    const { configurable } = parentNodeDescriptor;
    if (parentNodeGetter && configurable) {
      const patchedParentNodeDescriptor = {
        ...parentNodeDescriptor,
        get(this: Node) {
          const parentNode = Reflect.apply(parentNodeGetter, this, []) as HTMLElement;
          // todo: find better way to solve this
          const sandbox = (parentNode as any)?.sandbox ?? (parentNode?.shadowRoot as any)?.sandbox;
          if (sandbox) {
            setCurrentRunningSandbox(sandbox);
          }
          if (parentNode instanceof Document) {
            const proxy = getCurrentRunningSandbox()?.globalThis;
            if (proxy) {
              return proxy.document;
            }
          }

          return parentNode;
        },
      };
      Object.defineProperty(Node.prototype, "parentNode", patchedParentNodeDescriptor);

      patchCacheWeakMap.set(parentNodeDescriptor, patchedParentNodeDescriptor);
    }
  }

  return function free() {
    if (parentNodeDescriptor) {
      Object.defineProperty(Node.prototype, "parentNode", parentNodeDescriptor);
      patchCacheWeakMap.delete(parentNodeDescriptor);
    }
  };
}
