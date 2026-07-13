const getNativeWindow = Reflect.construct(Function, ["return window"]) as () => Window;

export const nativeWindow = getNativeWindow();
export const nativeDocument = nativeWindow.document;
export const nativeLocation = nativeWindow.location;
