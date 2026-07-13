import { memoize } from "es-toolkit";

type ReusingObjectUrlArgs = readonly [
  src: string,
  url: string,
  type: "text/javascript" | "text/css",
];

const memoizedCreateReusingObjectUrl = memoize(
  ([src, url, type]: ReusingObjectUrlArgs): string => {
    return URL.createObjectURL(
      new Blob([`/* ${src} is reusing the execution result of ${url} */`], {
        type,
      }),
    );
  },
  {
    getCacheKey: ([src, url, type]) => `${src}#${url}#${type}`,
  },
);

export const createReusingObjectUrl = (
  src: string,
  url: string,
  type: "text/javascript" | "text/css",
): string => memoizedCreateReusingObjectUrl([src, url, type]);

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
