import { disposePatcher, patchAtBootstrapping, patchAtMounting } from "../../patchers";
import type { SandboxConfig } from "../../patchers/document/type";
import type { Free, Rebuild } from "../../patchers/type";
import type { Endowments } from "../membrane";
import { Sandbox } from "./sandbox";

export { Sandbox };

export function createSandboxContainer(
  appName: string,
  getContainer: () => HTMLElement,
  opts: {
    globalContext?: WindowProxy;
    extraGlobals?: Endowments;
  } & Pick<SandboxConfig, "fetch" | "nodeTransformer">,
) {
  const { globalContext, extraGlobals = {}, ...sandboxCfg } = opts;
  const sandbox = new Sandbox(appName, extraGlobals, globalContext);

  // some side effect could be invoked while bootstrapping, such as dynamic stylesheet injection with style-loader, especially during the development phase
  const bootstrappingFrees = patchAtBootstrapping(appName, getContainer, {
    sandbox,
    ...sandboxCfg,
  });

  // mounting frees are one-off and should be re-init at every mounting time
  let mountingFrees: Free[] = [];

  let sideEffectsRebuilds: Rebuild[] = [];

  let sandboxRunning = false;
  let disposed = false;

  return {
    instance: sandbox,

    /**
     * 沙箱被 mount
     * 可能是从 bootstrap 状态进入的 mount
     * 也可能是从 unmount 之后再次唤醒进入 mount
     */
    async mount(container: HTMLElement) {
      if (disposed || sandboxRunning) {
        return;
      }

      /* ------------------------------------------ 因为有上下文依赖（window），以下代码执行顺序不能变 ------------------------------------------ */

      /* ------------------------------------------ 1. 启动/恢复 沙箱------------------------------------------ */
      sandbox.active();

      const sideEffectsRebuildsAtBootstrapping = sideEffectsRebuilds.slice(
        0,
        bootstrappingFrees.length,
      );
      const sideEffectsRebuildsAtMounting = sideEffectsRebuilds.slice(bootstrappingFrees.length);

      // must rebuild the side effects which added at bootstrapping firstly to recovery to nature state
      if (sideEffectsRebuildsAtBootstrapping.length) {
        for (const rebuildSideEffects of sideEffectsRebuildsAtBootstrapping) {
          await rebuildSideEffects(container);
        }
      }

      /* ------------------------------------------ 2. 开启全局变量补丁 ------------------------------------------*/
      // render 沙箱启动时开始劫持各类全局监听，尽量不要在应用初始化阶段有 事件监听/定时器 等副作用
      mountingFrees = patchAtMounting(appName, getContainer, { sandbox, ...sandboxCfg });

      /* ------------------------------------------ 3. 重置一些初始化时的副作用 ------------------------------------*/
      // 存在 rebuilds 则表明有些副作用需要重建
      if (sideEffectsRebuildsAtMounting.length) {
        for (const rebuildSideEffects of sideEffectsRebuildsAtMounting) {
          await rebuildSideEffects(container);
        }
      }

      // clean up rebuilds
      sideEffectsRebuilds = [];
      sandboxRunning = true;
    },

    /**
     * 恢复 global 状态，使其能回到应用加载之前的状态
     */
    async unmount() {
      if (!sandboxRunning) {
        return;
      }

      // record the rebuilds of window side effects (event listeners or timers)
      // note that the frees of mounting phase are one-off as it will be re-init at next mounting
      const frees = mountingFrees;
      mountingFrees = [];
      sideEffectsRebuilds = [...bootstrappingFrees, ...frees].map((free) => free());

      sandbox.inactive();
      sandboxRunning = false;
    },

    async unload() {
      if (disposed) {
        return;
      }

      if (sandboxRunning) {
        await this.unmount();
      }

      sideEffectsRebuilds = [];
      sandbox.dispose();
      disposePatcher(sandbox);
      disposed = true;
    },
  };
}
