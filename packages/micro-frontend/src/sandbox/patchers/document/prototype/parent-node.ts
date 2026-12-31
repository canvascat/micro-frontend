import { getCurrentRunningSandbox, setCurrentRunningSandbox } from "../context";

let isPatched = false;
let parentNodeDescriptor: PropertyDescriptor | undefined;

export function patch() {
  // TODO https://github.com/umijs/qiankun/pull/2415 Not support yet as getCurrentRunningApp api is not reliable
  // patch parentNode getter to avoid document === html.parentNode
  // https://github.com/umijs/qiankun/issues/2408#issuecomment-1446229105
  if (!isPatched) {
    const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, "parentNode");
    const parentNodeGetter = descriptor
      ? (Reflect.get(descriptor, "get") as (() => Node | null) | undefined)
      : undefined;
    if (descriptor && parentNodeGetter && descriptor.configurable) {
      parentNodeDescriptor = descriptor;
      const patchedParentNodeDescriptor: PropertyDescriptor = {
        ...descriptor,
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
      isPatched = true;
    }
  }

  return function free() {
    if (isPatched && parentNodeDescriptor) {
      Object.defineProperty(Node.prototype, "parentNode", parentNodeDescriptor);
      parentNodeDescriptor = undefined;
      isPatched = false;
    }
  };
}
