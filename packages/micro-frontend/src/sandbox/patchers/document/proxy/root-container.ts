import type { Sandbox } from "../../../index";

export function patchRootContainer(container: HTMLElement, sandbox: Sandbox) {
  Object.defineProperty(container, "sandbox", {
    get() {
      return sandbox;
    },
    configurable: true,
    enumerable: false,
  });

  return function free() {
    delete (container as any).sandbox;
  };
}
