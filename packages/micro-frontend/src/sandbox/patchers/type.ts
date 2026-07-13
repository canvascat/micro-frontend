export type Rebuild = (container: HTMLElement) => Promise<void>;
export type Free = () => Rebuild;
export type Patch = () => Free;
