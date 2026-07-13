import { nativeWindow } from "../../global";

// shadowDOM 冒泡到 document 时，event.target 会指向 shadowDOM 的根节点，导致事件处理函数无法正确获取 target
// https://developer.mozilla.org/en-US/docs/Web/API/Event/composed
// https://developer.mozilla.org/en-US/docs/Web/API/Event/composedPath
export const rewriteShadowDomEventTarget = (
  listener: EventListenerOrEventListenerObject,
): EventListener => {
  return function proxyListener(this: Window | Document, event: Event) {
    const originalListener =
      typeof listener === "function" ? listener : listener.handleEvent.bind(this);

    if (!event.composed) {
      return originalListener.call(this, event);
    }

    const paths = event.composedPath();
    const actualTarget = paths[0];
    try {
      Object.defineProperty(event, "target", {
        value: actualTarget,
        writable: false,
      });
      return originalListener.call(this, event);
    } catch (e) {
      console.warn("Event target rewrite failed: ", e);
      return originalListener.call(this, event);
    }
  };
};

const rawAddEventListener = Object.getOwnPropertyDescriptor(
  EventTarget.prototype,
  "addEventListener",
)?.value as typeof nativeWindow.addEventListener;
const rawRemoveEventListener = Object.getOwnPropertyDescriptor(
  EventTarget.prototype,
  "removeEventListener",
)?.value as typeof nativeWindow.removeEventListener;

export default function patch(global: WindowProxy) {
  const listenerMap = new Map<
    string,
    {
      originalListener: EventListenerOrEventListenerObject;
      proxyListener: EventListenerOrEventListenerObject;
    }[]
  >();

  global.addEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    const listeners = listenerMap.get(type) || [];
    const proxyListener = rewriteShadowDomEventTarget(listener);
    listenerMap.set(type, [
      ...listeners,
      {
        originalListener: listener,
        proxyListener,
      },
    ]);
    return rawAddEventListener.call(nativeWindow, type, proxyListener, options);
  };

  global.removeEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    const storedTypeListeners = listenerMap.get(type);
    let proxyListener = listener;
    if (storedTypeListeners && storedTypeListeners.length) {
      storedTypeListeners.some((storedListener, index) => {
        if (storedListener.originalListener === listener) {
          storedTypeListeners.splice(index, 1);
          proxyListener = storedListener.proxyListener;
          return true;
        }
      });
    }
    return rawRemoveEventListener.call(nativeWindow, type, proxyListener, options);
  };

  return function free() {
    listenerMap.forEach((listeners, type) =>
      [...listeners].forEach((listener) => global.removeEventListener(type, listener as any)),
    );
    global.addEventListener = rawAddEventListener;
    global.removeEventListener = rawRemoveEventListener;

    return () => Promise.resolve();
  };
}
