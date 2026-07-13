import { Sandbox } from "../../core/sandbox";

let currentRunningSandbox: Sandbox | null = null;

// https://github.com/umijs/qiankun/pull/2415/files
export const getCurrentRunningSandbox = () => currentRunningSandbox;

export const setCurrentRunningSandbox = (sandbox: Sandbox | null) => {
  if (sandbox?.active) {
    const currentSandbox = getCurrentRunningSandbox();
    if (!currentSandbox || currentSandbox.name !== sandbox.name) {
      currentRunningSandbox = sandbox;
    }
    nextTask(() => (currentRunningSandbox = null));
  }
};

let globalTaskPending = false;

const nextTick = (cb: () => void) => Promise.resolve().then(cb);

export function nextTask(cb: () => void): void {
  if (!globalTaskPending) {
    globalTaskPending = true;
    void nextTick(() => {
      cb();
      globalTaskPending = false;
    });
  }
}
