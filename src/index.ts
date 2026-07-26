import { type WorkflowTask } from "@lucid-softworks/workflow-task";

export class WorkflowTaskTimeoutError extends Error {
  override readonly name = "WorkflowTaskTimeoutError";
  constructor(readonly milliseconds: number) {
    super(`Workflow task timed out after ${milliseconds}ms`);
  }
}

export function withTaskTimeout<TInput, TOutput>(
  task: WorkflowTask<TInput, TOutput>,
  milliseconds: number,
): WorkflowTask<TInput, TOutput> {
  if (!Number.isFinite(milliseconds) || milliseconds < 0)
    throw new RangeError("milliseconds must be finite and non-negative");
  return {
    ...task,
    run(input, context) {
      const controller = new AbortController();
      const forwardAbort = (): void => controller.abort(context.signal.reason);
      if (context.signal.aborted) forwardAbort();
      else
        context.signal.addEventListener("abort", forwardAbort, { once: true });
      let timeout: ReturnType<typeof setTimeout>;
      const deadline = new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          const error = new WorkflowTaskTimeoutError(milliseconds);
          controller.abort(error);
          reject(error);
        }, milliseconds);
      });
      return Promise.race([
        Promise.resolve(
          task.run(input, { ...context, signal: controller.signal }),
        ),
        deadline,
      ]).finally(() => {
        clearTimeout(timeout);
        context.signal.removeEventListener("abort", forwardAbort);
      });
    },
  };
}
