import { SandboxError } from "../../shared";
import type { noop } from "es-toolkit";
import { nativeDocument, nativeWindow } from "../../global";
import { rebindTarget2Fn } from "../../core/membrane/util";
import type { Sandbox } from "../../core/sandbox";
import { patchDocumentListener, type DocumentListenerOverrides } from "./proxy/listener";
import {
  getContainerBodyElement,
  getContainerHeadElement,
  getNewRemoveChild,
  getOverwrittenAppendChildOrInsertBefore,
} from "./common";
import type { SandboxAndSandboxConfig, SandboxConfig } from "./type";
import { DOCUMENT_PROXY_PROPERTIES } from "./constant";
import { patchRootContainer } from "./proxy/root-container";
import { getScripts, resolveScript } from "./proxy/current-script";

const { shadowMethods, shadowProperties } = DOCUMENT_PROXY_PROPERTIES;

const elementAttachedSymbol = Symbol("attachedApp");
declare global {
  interface HTMLElement {
    [elementAttachedSymbol]: string;
  }

  interface Window {
    __currentLockingSandbox__?: Sandbox;
  }

  interface Document {
    [p: string]: unknown;
  }
}

// Get native global window with a sandbox disgusted way, thus we could share it between qiankun instances🤪
Object.defineProperty(nativeWindow, "__sandboxConfigWeakMap__", {
  enumerable: false,
  writable: true,
});

Object.defineProperty(nativeWindow, "__currentLockingSandbox__", {
  enumerable: false,
  writable: true,
  configurable: true,
});

export const sandboxConfigWeakMap = new WeakMap<Sandbox, SandboxConfig>();

const elementAttachSandboxAndConfigMap = new WeakMap<HTMLElement, SandboxAndSandboxConfig>();
const documentListenerOverridesMap = new WeakMap<Document, DocumentListenerOverrides>();

const getSandboxConfig = (element: HTMLElement) => elementAttachSandboxAndConfigMap.get(element);

export function patchProxyDocument(
  sandbox: Sandbox,
  getContainer: () => HTMLElement,
): CallableFunction {
  const container = getContainer();
  const proxyWindow = sandbox.globalThis;

  const unpatch = patchDocumentHeadAndBodyMethods(container);

  const attachElementToSandbox = (element: HTMLElement) => {
    const sandboxConfig = sandboxConfigWeakMap.get(sandbox);
    if (sandboxConfig) {
      elementAttachSandboxAndConfigMap.set(element, { ...sandboxConfig, sandbox });
    }
  };
  const getDocumentHeadElement = () => {
    const container = getContainer();
    const containerHeadElement = getContainerHeadElement(container);
    if (!containerHeadElement) {
      throw new SandboxError(
        `${sandbox.name} head element not existed while accessing document.head!`,
      );
    }
    return containerHeadElement;
  };
  const getDocumentBodyElement = () => {
    const container = getContainer();
    const containerBodyElement = getContainerBodyElement(container);

    if (!containerBodyElement) {
      throw new SandboxError(
        `${sandbox.name} body element not existed while accessing document.body!`,
      );
    }

    return containerBodyElement;
  };

  const modificationFns: {
    createElement?: typeof document.createElement;
    querySelector?: typeof document.querySelector;
  } = {};

  let proxyDocument = proxyWindow.document;

  if (!(proxyWindow as any).__isProxyDocument) {
    const listenerOverrides: DocumentListenerOverrides = {};
    proxyDocument = new Proxy(document, {
      /**
       * Read and write must be paired, otherwise the write operation will leak to the global
       */
      set: (target, propKey, value) => {
        switch (propKey) {
          case "addEventListener": {
            if (listenerOverrides.setAddEventListener) {
              listenerOverrides.setAddEventListener(value);
            } else {
              listenerOverrides.addEventListener = value;
            }
            break;
          }
          case "removeEventListener": {
            if (listenerOverrides.setRemoveEventListener) {
              listenerOverrides.setRemoveEventListener(value);
            } else {
              listenerOverrides.removeEventListener = value;
            }
            break;
          }
          case "createElement": {
            modificationFns.createElement = value;
            break;
          }
          case "querySelector": {
            modificationFns.querySelector = value;
            break;
          }
          default:
            target[propKey as keyof Document] = value;
            break;
        }

        return true;
      },
      get: (target, propKey, receiver) => {
        if (propKey === "addEventListener" && listenerOverrides.addEventListener) {
          return listenerOverrides.addEventListener;
        }
        if (propKey === "removeEventListener" && listenerOverrides.removeEventListener) {
          return listenerOverrides.removeEventListener;
        }
        if (propKey === "defaultView") return proxyWindow ?? nativeWindow;
        if (propKey === "documentURI" || propKey === "URL") return proxyWindow.location?.href;

        if (propKey === "documentElement" || propKey === "scrollingElement")
          return nativeDocument[propKey];
        if (propKey === "activeElement") return getDocumentBodyElement();
        if (propKey === "forms") return container.querySelectorAll("form");
        if (propKey === "images") return container.querySelectorAll("img");
        if (propKey === "links") return container.querySelectorAll("a");
        if (propKey === "scripts") return getScripts(container);
        if (propKey === "currentScript") {
          return resolveScript(Reflect.get(target, propKey) as HTMLScriptElement | null);
        }

        if (shadowProperties.includes(propKey as string)) {
          return (container as any)?.[propKey] ?? (nativeDocument as any)[propKey];
        }

        if (shadowMethods.includes(propKey as string)) {
          return (
            (container as any)?.[propKey]?.bind(container) ??
            (nativeDocument as any)[propKey].bind(nativeDocument)
          );
        }

        switch (propKey) {
          case "createElement": {
            // Must store the original createElement function to avoid error in nested sandbox
            const targetCreateElement =
              modificationFns.createElement ?? target.createElement.bind(target);
            return function createElement(...args: Parameters<typeof document.createElement>) {
              if (!nativeWindow.__currentLockingSandbox__) {
                nativeWindow.__currentLockingSandbox__ = sandbox;
              }

              const element = targetCreateElement(...args);

              // only record the element which is created by the current sandbox, thus we can avoid the element created by nested sandboxes
              if (nativeWindow.__currentLockingSandbox__ === sandbox) {
                attachElementToSandbox(element);
                delete nativeWindow.__currentLockingSandbox__;
              }

              return element;
            };
          }

          case "getElementsByTagName":
          case "getElementsByClassName":
          case "getElementsByName": {
            return new Proxy(container.querySelectorAll.bind(container), {
              apply(querySelectorAll, _ctx, args) {
                let arg = args[0];
                if (arg === "script") {
                  return getScripts(container);
                }
                if (propKey === "getElementsByClassName") arg = "." + arg;
                if (propKey === "getElementsByName") arg = `[name="${arg}"]`;

                let res: NodeListOf<Element> | [];
                try {
                  res = querySelectorAll(arg);
                } catch {
                  res = [];
                }

                return res;
              },
            });
          }

          case "getElementById": {
            return new Proxy(container.querySelector.bind(container), {
              apply(target, _ctx, args) {
                try {
                  return target(`[id="${args[0]}"]`);
                } catch {
                  return null;
                }
              },
            });
          }

          case "querySelector":
          case "querySelectorAll": {
            return new Proxy((container as any)[propKey], {
              apply(target, _ctx, args) {
                if (args[0] === "script") {
                  if (propKey === "querySelectorAll") {
                    return getScripts(container);
                  }
                  return getScripts(container)[0] ?? null;
                }

                if (args[0] === "head") {
                  if (propKey === "querySelectorAll") {
                    return [getDocumentHeadElement()];
                  }
                  return getDocumentHeadElement();
                }

                if (args[0] === "body") {
                  if (propKey === "querySelectorAll") {
                    return [getDocumentBodyElement()];
                  }
                  return getDocumentBodyElement();
                }

                return target.apply(container, args);
              },
            });
          }

          case "head": {
            return getDocumentHeadElement();
          }

          case "body": {
            return getDocumentBodyElement();
          }

          default:
            break;
        }

        const value = target[propKey as keyof Document];
        // must rebind the function to the target otherwise it will cause illegal invocation error
        return rebindTarget2Fn(target, value, receiver);
      },
    });

    documentListenerOverridesMap.set(proxyDocument, listenerOverrides);
    sandbox.addIntrinsics({
      document: { value: proxyDocument, writable: false, enumerable: true, configurable: true },
      __isProxyDocument: { value: true, writable: false, enumerable: true, configurable: true },
    });
  }

  let listenerOverrides = documentListenerOverridesMap.get(proxyDocument);
  if (!listenerOverrides) {
    listenerOverrides = {};
    documentListenerOverridesMap.set(proxyDocument, listenerOverrides);
  }

  const unpatchRootContainer = patchRootContainer(container, sandbox);
  const unpatchDocumentListener = patchDocumentListener(listenerOverrides);

  let cleaned = false;
  return () => {
    if (cleaned) return;
    cleaned = true;
    unpatchRootContainer();
    unpatchDocumentListener();
    unpatch();
  };
}

function patchDocumentHeadAndBodyMethods(container: HTMLElement): typeof noop {
  const nativeHeadAppendChild = Reflect.get(
    nativeDocument.head,
    "appendChild",
  ) as typeof HTMLHeadElement.prototype.appendChild;
  const nativeHeadInsertBefore = Reflect.get(
    nativeDocument.head,
    "insertBefore",
  ) as typeof HTMLHeadElement.prototype.insertBefore;
  const nativeHeadRemoveChild = Reflect.get(
    nativeDocument.head,
    "removeChild",
  ) as typeof HTMLHeadElement.prototype.removeChild;
  const nativeBodyAppendChild = Reflect.get(
    nativeDocument.body,
    "appendChild",
  ) as typeof HTMLBodyElement.prototype.appendChild;
  const nativeBodyInsertBefore = Reflect.get(
    nativeDocument.body,
    "insertBefore",
  ) as typeof HTMLBodyElement.prototype.insertBefore;
  const nativeBodyRemoveChild = Reflect.get(
    nativeDocument.body,
    "removeChild",
  ) as typeof HTMLBodyElement.prototype.removeChild;
  const createRemoveChild = (nativeRemoveChild: typeof HTMLElement.prototype.removeChild) => {
    return function removeChild<T extends Node>(this: HTMLElement, child: T): T {
      if (this.contains(child)) {
        return nativeRemoveChild.call(this, child) as T;
      }
      return undefined as unknown as T;
    };
  };
  const removeHeadChild = createRemoveChild(nativeHeadRemoveChild);
  const removeBodyChild = createRemoveChild(nativeBodyRemoveChild);

  const patchHeadElementMethod = (headElement: HTMLHeadElement) => {
    headElement.appendChild = getOverwrittenAppendChildOrInsertBefore(
      nativeHeadAppendChild,
      getSandboxConfig,
      "head",
    );
    headElement.insertBefore = getOverwrittenAppendChildOrInsertBefore(
      nativeHeadInsertBefore,
      getSandboxConfig,
      "head",
    );
    headElement.removeChild = getNewRemoveChild(removeHeadChild, getSandboxConfig);
  };
  let containerHeadElement = getContainerHeadElement(container);
  if (!containerHeadElement) {
    // patch container head element after it is mounted
    const observer = new MutationObserver(() => {
      containerHeadElement = getContainerHeadElement(container);
      if (containerHeadElement) {
        patchHeadElementMethod(containerHeadElement);
        observer.disconnect();
      }
    });
    observer.observe(container, { subtree: true, childList: true });
  } else {
    patchHeadElementMethod(containerHeadElement);
  }

  const patchBodyElementMethod = (bodyElement: HTMLBodyElement) => {
    bodyElement.appendChild = getOverwrittenAppendChildOrInsertBefore(
      nativeBodyAppendChild,
      getSandboxConfig,
      "body",
    );
    bodyElement.insertBefore = getOverwrittenAppendChildOrInsertBefore(
      nativeBodyInsertBefore,
      getSandboxConfig,
      "body",
    );
    bodyElement.removeChild = getNewRemoveChild(removeBodyChild, getSandboxConfig);
  };
  let containerBodyElement = getContainerBodyElement(container);
  if (!containerBodyElement) {
    // patch container body element after it is mounted
    const observer = new MutationObserver(() => {
      containerBodyElement = getContainerBodyElement(container);
      if (containerBodyElement) {
        patchBodyElementMethod(containerBodyElement);
        observer.disconnect();
      }
    });
    observer.observe(container, { subtree: true, childList: true });
  } else {
    patchBodyElementMethod(containerBodyElement);
  }

  return () => {
    if (containerHeadElement) {
      // @ts-ignore
      delete containerHeadElement.appendChild;
      // @ts-ignore
      delete containerHeadElement.insertBefore;
      // @ts-ignore
      containerHeadElement.removeChild = removeHeadChild;
    }

    if (containerBodyElement) {
      // @ts-ignore
      delete containerBodyElement.appendChild;
      // @ts-ignore
      delete containerBodyElement.insertBefore;
      // @ts-ignore
      containerBodyElement.removeChild = removeBodyChild;
    }
  };
}
