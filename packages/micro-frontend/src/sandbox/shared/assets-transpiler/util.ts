import { memoize } from "lodash-es";

export const createReusingObjectUrl: (
  src: string,
  url: string,
  type: "text/javascript" | "text/css",
) => string = memoize(
  (src: string, url: string, type: "text/javascript" | "text/css"): string => {
    return URL.createObjectURL(
      new Blob([`/* ${src} is reusing the execution result of ${url} */`], {
        type,
      }),
    );
  },
  (src, url, type) => `${src}#${url}#${type}`,
);

export const isValidJavaScriptType = (type?: string): boolean => {
  const handleTypes = [
    "text/javascript",
    "module",
    "application/javascript",
    "text/ecmascript",
    "application/ecmascript",
  ];
  return !type || handleTypes.indexOf(type) !== -1;
};
