import { patch as patchDocument } from "./document";
import type { SandboxAndSandboxConfig } from "./document/type";
import patchHistoryListener from "./window/history-listener";
import patchInterval from "./window/interval";
import type { Free } from "./type";
import patchWindowListener from "./window/window-listener";

export function patchAtBootstrapping(
  appName: string,
  getContainer: () => HTMLElement,
  opts: Pick<SandboxAndSandboxConfig, "sandbox" | "fetch" | "nodeTransformer">,
): Free[] {
  const patchersInSandbox = [
    () => patchDocument(appName, getContainer, { mounting: true, ...opts }),
  ];
  return patchersInSandbox.map((patch) => patch());
}

export function patchAtMounting(
  appName: string,
  getContainer: () => HTMLElement,
  opts: Pick<SandboxAndSandboxConfig, "sandbox" | "fetch" | "nodeTransformer">,
): Free[] {
  const { sandbox } = opts;
  const basePatchers = [
    () => patchInterval(sandbox.globalThis),
    () => patchWindowListener(sandbox.globalThis),
    () => patchHistoryListener(),
  ];

  const patchersInSandbox = [
    ...basePatchers,
    () => patchDocument(appName, getContainer, { mounting: true, ...opts }),
  ];

  return patchersInSandbox.map((patch) => patch());
}

export { dispose as disposePatcher } from "./document";
