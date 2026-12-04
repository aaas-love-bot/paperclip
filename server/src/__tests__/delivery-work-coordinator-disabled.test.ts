import { describe, expect, it, vi } from "vitest";

const subscribe = vi.hoisted(() => vi.fn(() => () => {}));
vi.mock("@paperclipai/db/work-signals", () => ({
  subscribeDatabaseWork: subscribe,
  databaseWorkPending: vi.fn(async () => false),
  reconcileDatabaseWork: vi.fn(async () => {}),
}));
vi.mock("@paperclipai/db", () => ({ withDatabaseOperation: (_o: unknown, fn: () => unknown) => fn() }));

import { createDeliveryWorkCoordinator } from "../services/delivery-work-coordinator.js";

function register(enabled?: boolean) {
  const run = vi.fn(async () => {});
  const hasPending = vi.fn(async () => true);
  const c = createDeliveryWorkCoordinator({
    owner: {}, canRun: () => true, onError: () => {}, enabled,
  });
  const worker = c.register("agent-lifecycle" as never, { retryMs: 10, run, hasPending });
  return { run, hasPending, worker };
}

describe("delivery work coordinator enabled flag", () => {
  it("registers an inert worker when disabled", async () => {
    subscribe.mockClear();
    const { run, hasPending, worker } = register(false);
    await worker.ready;
    worker.wake();
    await worker.stop();
    expect(run).not.toHaveBeenCalled();
    expect(hasPending).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it("keeps the worker active by default", async () => {
    const { worker } = register(undefined);
    expect(typeof worker.wake).toBe("function");
    await worker.stop();
  });
});
