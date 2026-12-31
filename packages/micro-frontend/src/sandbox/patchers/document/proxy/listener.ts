import { nativeDocument } from "../../../global";
import { rewriteShadowDomEventTarget } from "../../window/window-listener";

const rawAddEventListener = Reflect.get(
  nativeDocument,
  "addEventListener",
) as typeof nativeDocument.addEventListener;
const rawRemoveEventListener = Reflect.get(
  nativeDocument,
  "removeEventListener",
) as typeof nativeDocument.removeEventListener;

export interface DocumentListenerOverrides {
  addEventListener?: typeof nativeDocument.addEventListener;
  removeEventListener?: typeof nativeDocument.removeEventListener;
  setAddEventListener?: (value: typeof nativeDocument.addEventListener) => void;
  setRemoveEventListener?: (value: typeof nativeDocument.removeEventListener) => void;
}

const isCaptureOption = (options?: boolean | EventListenerOptions): boolean =>
  typeof options === "boolean" ? options : Boolean(options?.capture);

export function patchDocumentListener(overrides: DocumentListenerOverrides) {
  const {
    createMicroAddEventListener: createDocumentAddEventListener,
    createMicroRemoveEventListener: createDocumentRemoveEventListener,
    clearMicroListener: clearDocumentListener,
  } = useMicroListener(nativeDocument);

  overrides.addEventListener = createDocumentAddEventListener(rawAddEventListener);
  overrides.setAddEventListener = (value) => {
    overrides.addEventListener = createDocumentAddEventListener(value);
  };

  overrides.removeEventListener = createDocumentRemoveEventListener(rawRemoveEventListener);
  overrides.setRemoveEventListener = (value) => {
    overrides.removeEventListener = createDocumentRemoveEventListener(value);
  };

  return function free() {
    clearDocumentListener();
    delete overrides.addEventListener;
    delete overrides.removeEventListener;
    delete overrides.setAddEventListener;
    delete overrides.setRemoveEventListener;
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
        const capture = isCaptureOption(options);
        const listenerSet = listenerMap.get(type);
        for (const item of listenerSet || []) {
          if (item.originalListener === listener && isCaptureOption(item.options) === capture) {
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
