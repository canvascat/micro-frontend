export class SandboxError extends Error {
  constructor(message: string) {
    super(`[sandbox]: ${message}`);
  }
}
