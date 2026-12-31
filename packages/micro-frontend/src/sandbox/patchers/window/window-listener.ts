import { nativeWindow } from "../../global";

const isCaptureOption = (options?: boolean | EventListenerOptions): boolean =>
  typeof options === "boolean" ? options : Boolean(options?.capture);

// shadowDOM 冒泡到 document 时，event.target 会指向 shadowDOM 的根节点，导致事件处理函数无法正确获取 target
// https://developer.mozilla.org/en-US/docs/Web/API/Event/composed
// https://developer.mozilla.org/en-US/docs/Web/API/Event/composedPath
export const rewriteShadowDomEventTarget = (
  listener: EventListenerOrEventListenerObject,
): EventListener => {
  return function proxyListener(this: Window | Document, event: Event) {
    const invoke = () =>
      typeof listener === "function" ? listener.call(this, event) : listener.handleEvent(event);

    if (!event.composed) {
      return invoke();
    }

    const paths = typeof event.composedPath === "function" ? event.composedPath() : [];
    const actualTarget = paths[0];
    if (!actualTarget || actualTarget === event.target) {
      return invoke();
    }

    const ownTargetDescriptor = Object.getOwnPropertyDescriptor(event, "target");
    try {
      Object.defineProperty(event, "target", {
        value: actualTarget,
        configurable: true,
        writable: false,
      });
    } catch (e) {
      console.warn("Event target rewrite failed: ", e);
      return invoke();
    }

    try {
      return invoke();
    } finally {
      try {
        if (ownTargetDescriptor) {
          Object.defineProperty(event, "target", ownTargetDescriptor);
        } else {
          Reflect.deleteProperty(event, "target");
        }
      } catch (e) {
        console.warn("Event target restore failed: ", e);
      }
    }
  };
};

const rawAddEventListener = Reflect.get(
  nativeWindow,
  "addEventListener",
) as typeof nativeWindow.addEventListener;
const rawRemoveEventListener = Reflect.get(
  nativeWindow,
  "removeEventListener",
) as typeof nativeWindow.removeEventListener;

export default function patch(global: WindowProxy) {
  const listenerMap = new Map<
    string,
    {
      originalListener: EventListenerOrEventListenerObject;
      proxyListener: EventListenerOrEventListenerObject;
      options?: boolean | AddEventListenerOptions;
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
        options,
      },
    ]);
    return rawAddEventListener.call(nativeWindow, type, proxyListener, options);
  };

  global.removeEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ) => {
    const storedTypeListeners = listenerMap.get(type);
    const capture = isCaptureOption(options);
    let proxyListener = listener;
    if (storedTypeListeners && storedTypeListeners.length) {
      storedTypeListeners.some((storedListener, index) => {
        if (
          storedListener.originalListener === listener &&
          isCaptureOption(storedListener.options) === capture
        ) {
          storedTypeListeners.splice(index, 1);
          proxyListener = storedListener.proxyListener;
          return true;
        }
        return false;
      });
    }
    return rawRemoveEventListener.call(nativeWindow, type, proxyListener, options);
  };

  return function free() {
    listenerMap.forEach((listeners, type) =>
      [...listeners].forEach(({ originalListener, options }) =>
        global.removeEventListener(type, originalListener, options),
      ),
    );
    listenerMap.clear();
    global.addEventListener = rawAddEventListener;
    global.removeEventListener = rawRemoveEventListener;

    return () => Promise.resolve();
  };
}
