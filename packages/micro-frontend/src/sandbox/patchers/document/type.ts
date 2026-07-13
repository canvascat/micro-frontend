import type { Sandbox } from "../..";
import type { BaseLoaderOpts, Deferred, NodeTransformer } from "../../shared";

export type SandboxConfig = {
  appName: string;
  dynamicStyleSheetElements: Array<HTMLStyleElement | HTMLLinkElement>;
  dynamicExternalSyncScriptDeferredList: Array<Deferred<void>>;
  nodeTransformer: NodeTransformer;
} & BaseLoaderOpts;

export type SandboxAndSandboxConfig = { sandbox: Sandbox } & SandboxConfig;
