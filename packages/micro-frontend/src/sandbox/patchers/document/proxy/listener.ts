import { nativeDocument } from "../../../global";
import { rewriteShadowDomEventTarget } from "../../window/window-listener";

const rawAddEventListener = Object.getOwnPropertyDescriptor(
  EventTarget.prototype,
  "addEventListener",
)?.value as typeof nativeDocument.addEventListener;
const rawRemoveEventListener = Object.getOwnPropertyDescriptor(
  EventTarget.prototype,
  "removeEventListener",
)?.value as typeof nativeDocument.removeEventListener;

export function patchDocumentListener(proxyDocument: Document) {
  const {
    createMicroAddEventListener: createDocumentAddEventListener,
    createMicroRemoveEventListener: createDocumentRemoveEventListener,
    clearMicroListener: clearDocumentListener,
  } = useMicroListener(nativeDocument);

  let addEventListener = createDocumentAddEventListener(rawAddEventListener);
  Object.defineProperty(proxyDocument, "addEventListener", {
    get() {
      return addEventListener;
    },
    set(value) {
      addEventListener = createDocumentAddEventListener(value);
    },
    configurable: true,
    enumerable: false,
  });

  let removeEventListener = createDocumentRemoveEventListener(rawRemoveEventListener);
  Object.defineProperty(proxyDocument, "removeEventListener", {
    get() {
      return removeEventListener;
    },
    set(value) {
      removeEventListener = createDocumentRemoveEventListener(value);
    },
    configurable: true,
    enumerable: false,
  });

  return function free() {
    clearDocumentListener();
  };
}

export const useMicroListener = (context: Document = nativeDocument) => {
  const listenerMap = new Map<
    string,
    Set<{
      listener: EventListenerOrEventListenerObject;
      originalListener?: EventListenerOrEventListenerObject;
      options?: boolean | AddEventListenerOptions;
    }>
  >();

  return {
    createMicroAddEventListener:
      (target = rawAddEventListener) =>
      (
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ) => {
        const newListener = rewriteShadowDomEventTarget(listener);
        const result = target.call(context, type, newListener, options);

        if (!listenerMap.has(type)) {
          listenerMap.set(type, new Set());
        }

        const listenerSet = listenerMap.get(type);
        listenerSet?.add({ listener: newListener, originalListener: listener, options });

        return result;
      },
    createMicroRemoveEventListener:
      (target = rawRemoveEventListener) =>
      (
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | EventListenerOptions,
      ) => {
        const listenerSet = listenerMap.get(type);
        for (const item of listenerSet || []) {
          if (item.originalListener === listener) {
            target.call(context, type, item.listener, options);
            listenerSet?.delete(item);
            break;
          }
        }
      },
    clearMicroListener: (target = rawRemoveEventListener) => {
      for (const [type, listenerSet] of listenerMap) {
        for (const item of listenerSet) {
          target.call(context, type, item.listener, item.options);
        }
      }

      listenerMap.clear();
      return () => {};
    },
  };
};
