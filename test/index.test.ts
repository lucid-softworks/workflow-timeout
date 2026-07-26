import { stringSchema } from "@lucid-softworks/schema-primitives";
import { type WorkflowAbortSignal } from "@lucid-softworks/workflow-core";
import { defineTask } from "@lucid-softworks/workflow-task";
import { describe, expect, it, vi } from "vitest";

import { withTaskTimeout, WorkflowTaskTimeoutError } from "../src/index.js";

const context = {
  attempt: 1,
  executionId: "run",
  results: new Map<string, unknown>(),
  signal: new AbortController().signal,
  taskId: "task",
};

describe("withTaskTimeout", () => {
  it("returns early successes and clears the deadline", async () => {
    vi.useFakeTimers();
    const task = withTaskTimeout(
      defineTask({
        id: "task",
        input: stringSchema(),
        output: stringSchema(),
        run: (value) => value,
      }),
      10,
    );
    await expect(task.run("x", context)).resolves.toBe("x");
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it("rejects at the deadline and aborts task context", async () => {
    vi.useFakeTimers();
    let signal: WorkflowAbortSignal | undefined;
    const task = withTaskTimeout(
      defineTask({
        id: "task",
        input: stringSchema(),
        output: stringSchema(),
        run: (_value, current) => {
          signal = current.signal;
          return new Promise<string>(() => undefined);
        },
      }),
      10,
    );
    const rejection = Promise.resolve(task.run("x", context)).then(
      () => undefined,
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(10);
    expect(await rejection).toBeInstanceOf(WorkflowTaskTimeoutError);
    expect(signal?.aborted).toBe(true);
    vi.useRealTimers();
  });

  it("forwards parent abort and validates duration", async () => {
    const parent = new AbortController();
    let child: WorkflowAbortSignal | undefined;
    const task = withTaskTimeout(
      defineTask({
        id: "task",
        input: stringSchema(),
        output: stringSchema(),
        run: (_value, current) => {
          child = current.signal;
          return "done";
        },
      }),
      100,
    );
    parent.abort("stop");
    await task.run("x", { ...context, signal: parent.signal });
    expect(child?.aborted).toBe(true);
    expect(() => withTaskTimeout(task, -1)).toThrow(RangeError);
    expect(new WorkflowTaskTimeoutError(1).milliseconds).toBe(1);
  });
});
