import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agents, companies, createDb, heartbeatRuns, issues } from "@paperclipai/db";
import { SCHEDULER_TRANSIENT_RETRY_REASON } from "../services/recovery/continuation-ledger.js";
import { ROUTINE_WAKE_TRANSIENT_CAP, transientRetryWithinTaskCap } from "../services/recovery/task-automatic-attempts.js";
import { recoveryPostgresSupport, startRecoveryPostgres } from "./helpers/recovery-postgres.js";

const describePostgres = recoveryPostgresSupport.supported ? describe : describe.skip;
const INFRA_ERRORS = ["EAGAIN", "ERR_WORKER_INIT_FAILED", "Host memory is too low", "ECONNREFUSED"];

/** OPE-4250: infra-failure retries are capped per issue across routine wakes (sweeper, Dispatch, Resume-stalled). */
describePostgres("routine wake per-issue transient retry cap", () => {
  let temporary: Awaited<ReturnType<typeof startRecoveryPostgres>>;
  let db: ReturnType<typeof createDb>;
  beforeAll(async () => {
    process.env.PAPERCLIP_ROUTINE_WAKE_TRANSIENT_CAP = "on";
    temporary = await startRecoveryPostgres("routine-wake-cap-");
    db = createDb(temporary.connectionString);
  }, 240_000);
  afterAll(async () => {
    delete process.env.PAPERCLIP_ROUTINE_WAKE_TRANSIENT_CAP;
    await db?.$client.end({ timeout: 0 });
    await temporary?.cleanup();
  });

  it("stops retrying after the cap within an hour when every wake starts a fresh chain", async () => {
    const companyId = randomUUID(), agentId = randomUUID(), issueId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Cap fixture", issuePrefix: `C${companyId.slice(0, 7)}` });
    await db.insert(agents).values({ id: agentId, companyId, name: "Builder", adapterType: "codex_local", status: "idle", adapterConfig: {} });
    await db.insert(issues).values({ id: issueId, companyId, title: "Storm", status: "in_progress", assigneeAgentId: agentId,
      issueNumber: 1, identifier: `C${companyId.slice(0, 7)}-1` });
    let allowed = 0;
    for (let failure = 0; failure < 10; failure += 1) {
      const now = new Date(Date.now() + failure * 60_000);
      if (!(await transientRetryWithinTaskCap(db, companyId, issueId, now))) continue;
      allowed += 1;
      // each routine wake is a new chain: a fresh run, attempt 1, same issue
      await db.insert(heartbeatRuns).values({ companyId, agentId, invocationSource: "automation", status: "failed",
        errorCode: "adapter_failed", error: INFRA_ERRORS[failure % INFRA_ERRORS.length], startedAt: now, finishedAt: now,
        scheduledRetryReason: SCHEDULER_TRANSIENT_RETRY_REASON, scheduledRetryAttempt: 1,
        contextSnapshot: { issueId, taskId: issueId }, createdAt: now });
    }
    expect(ROUTINE_WAKE_TRANSIENT_CAP).toBe(3);
    expect(allowed).toBe(3);
  }, 60_000);
});
