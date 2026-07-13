import { nativeWindow } from "./env";

export type EventHandler<T> = (event?: T) => void;

// 全局事件监听
export const subscribeEvent = <T>(topic: string, handler: EventHandler<T>) => {
  const eventListener: EventListener = (event) => handler((event as CustomEvent<T>).detail);
  nativeWindow.addEventListener(topic, eventListener);
  return () => nativeWindow.removeEventListener(topic, eventListener);
};

export const publishEvent = <T>(topic: string, event?: T) => {
  nativeWindow.dispatchEvent(new CustomEvent<T>(topic, { detail: event }));
};
