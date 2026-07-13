import type { MatchResult } from "./type";

declare global {
  interface HTMLElement {
    __matched_deps__?: string[];
  }
}

export type { MatchResult } from "./type";

export function moduleResolver(): MatchResult | undefined {
  // 此处可以处理模块解析逻辑
  return;
}
