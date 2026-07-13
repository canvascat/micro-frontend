import { Deferred, SandboxError } from "../../shared";
import { appHeadTagName } from "../../constant";
import type { Sandbox } from "../../core/sandbox";
import type { Free } from "../type";
import {
  calcAppCount,
  getContainerHeadElement,
  isAllAppsUnmounted,
  rebuildCSSRules,
  recordStyledComponentsCSSRules,
  styleElementRefNodeNo,
  styleElementTargetSymbol,
} from "./common";
import type { SandboxConfig } from "./type";
import { patchPrototypes } from "./prototype";
import { sandboxConfigWeakMap, patchProxyDocument } from "./proxy-document";

// FIXME should not use global variable, should get it every time it is used, otherwise it may miss the runtime container or the business itself monkey patch logic
const rawHeadInsertBefore = Object.getOwnPropertyDescriptor(Node.prototype, "insertBefore")
  ?.value as typeof HTMLHeadElement.prototype.insertBefore;
const rawHeadAppendChild = Object.getOwnPropertyDescriptor(Node.prototype, "appendChild")
  ?.value as typeof HTMLHeadElement.prototype.appendChild;

export function patch(
  appName: string,
  getContainer: () => HTMLElement,
  opts: {
    sandbox: Sandbox;
    mounting?: boolean;
  } & Pick<SandboxConfig, "fetch" | "nodeTransformer">,
): Free {
  const { sandbox, mounting = true, nodeTransformer, fetch } = opts;
  let sandboxConfig = sandboxConfigWeakMap.get(sandbox);
  if (!sandboxConfig) {
    sandboxConfig = {
      appName,
      fetch,
      nodeTransformer,
      dynamicStyleSheetElements: [],
      dynamicExternalSyncScriptDeferredList: [],
    };
    sandboxConfigWeakMap.set(sandbox, sandboxConfig);
  }
  // all dynamic style sheets are stored in proxy container
  const { dynamicStyleSheetElements } = sandboxConfig;

  const unpatchProxyDocument = patchProxyDocument(sandbox, getContainer);
  const unpatchPrototypes = patchPrototypes();

  if (!mounting) calcAppCount(appName, "increase", "bootstrapping");
  if (mounting) calcAppCount(appName, "increase", "mounting");

  return function free() {
    if (!mounting) calcAppCount(appName, "decrease", "bootstrapping");
    if (mounting) calcAppCount(appName, "decrease", "mounting");

    // release the overwritten document
    unpatchProxyDocument();

    // release the overwritten prototype after all the micro apps unmounted
    if (isAllAppsUnmounted()) {
      unpatchPrototypes();
    }

    recordStyledComponentsCSSRules(dynamicStyleSheetElements as HTMLStyleElement[]);

    // As now the sub app content all wrapped with a special id container,
    // the dynamic style sheet could be removed automatically while unmounting
    return async function rebuild(container: HTMLElement) {
      const isElementExisted = (element: HTMLStyleElement | HTMLLinkElement) => {
        if (container.contains(element)) return true;
        if ("rel" in element && element.rel === "stylesheet" && element.href)
          return !!container.querySelector(`link[rel=stylesheet][href=${element.href}]`);
        return false;
      };

      await Promise.all(
        rebuildCSSRules(dynamicStyleSheetElements, async (stylesheetElement) => {
          if (!isElementExisted(stylesheetElement)) {
            const mountDom =
              stylesheetElement[styleElementTargetSymbol] === "head"
                ? (() => {
                    const containerHeadElement = getContainerHeadElement(container);
                    if (!containerHeadElement) {
                      throw new SandboxError(
                        `${appName} container ${appHeadTagName} element not ready while rebuilding!`,
                      );
                    }
                    return containerHeadElement;
                  })()
                : container;

            let styleElement = stylesheetElement;

            const deferred = new Deferred<boolean>();
            if ("rel" in styleElement && styleElement.rel === "stylesheet" && styleElement.href) {
              // micro app rendering should wait unit the rebuilding link element is loaded, otherwise it may cause style blink
              // As one external link element will just trigger loaded event once, although we append it multiple times, we need to clone it before every appending
              styleElement = styleElement.cloneNode(true) as HTMLLinkElement;
              styleElement.onload = () => deferred.resolve(true);
              styleElement.onerror = () => deferred.resolve(false);
            } else {
              deferred.resolve(true);
            }

            const refNo = stylesheetElement[styleElementRefNodeNo];
            if (typeof refNo === "number" && refNo !== -1) {
              // the reference node may be dynamic script comment which is not rebuilt while remounting thus reference node no longer exists
              // in this case, we should append the style element to the end of mountDom
              const refNode = mountDom.childNodes[refNo];
              rawHeadInsertBefore.call(mountDom, styleElement, refNode);
            } else {
              rawHeadAppendChild.call(mountDom, styleElement);
            }

            return deferred.promise;
          }

          return false;
        }),
      );
    };
  };
}

export function dispose(sandbox: Sandbox) {
  const sandboxConfig = sandboxConfigWeakMap.get(sandbox);
  sandboxConfig?.dynamicStyleSheetElements.splice(0);
  sandboxConfig?.dynamicExternalSyncScriptDeferredList.splice(0);
  sandboxConfigWeakMap.delete(sandbox);
}
