/**
 * Marks work that is planned but not written yet. Every stub names the task
 * in docs/TASKS.md that owns it, so a failing check points at the fix.
 */
export class NotImplementedError extends Error {
  readonly task: string;
  constructor(task: string, what: string) {
    super(`not implemented: ${what} (${task})`);
    this.name = "NotImplementedError";
    this.task = task;
  }
}

export function notImplemented(task: string, what: string): never {
  throw new NotImplementedError(task, what);
}

export function isNotImplemented(err: unknown): err is NotImplementedError {
  return err instanceof NotImplementedError;
}
