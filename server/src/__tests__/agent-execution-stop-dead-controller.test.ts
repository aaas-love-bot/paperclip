import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { agents, companies, createDb, heartbeatRuns } from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { agentExecutionStopBlocker } from "../services/agent-execution-stop.js";

const support = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = support.supported ? describe : describe.skip;

describeEmbeddedPostgres("agent stop with a cancelled legacy run whose controller died (OPE-4937)", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-dead-controller-");
    db = createDb(tempDb.connectionString);
  }, 20_000);
  afterEach(async () => {
    await db.delete(heartbeatRuns);
    await db.delete(agents);
    await db.delete(companies);
  });
  afterAll(async () => { await tempDb?.cleanup(); });

  async function seed(leaseExpiredMsAgo: number | null, stage = "dispatching") {
    const companyId = randomUUID(), agentId = randomUUID(), runId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Paperclip",
      issuePrefix: `T${companyId.replace(/-/g, "").slice(0, 6).toUpperCase()}`, requireBoardApprovalForNewAgents: false });
    await db.insert(agents).values({ id: agentId, companyId, name: "Pool", role: "engineer", status: "active",
      adapterType: "codex_local", adapterConfig: {}, runtimeConfig: {}, permissions: {} });
    await db.insert(heartbeatRuns).values({ id: runId, companyId, agentId, status: "cancelled", runtimeMode: "legacy",
      invocationSource: "manual", startedAt: new Date(Date.now() - 3_600_000), finishedAt: new Date(Date.now() - 3_000_000),
      executionStage: stage, controllerBootId: randomUUID(),
      controllerLeaseExpiresAt: leaseExpiredMsAgo === null ? null : new Date(Date.now() - leaseExpiredMsAgo),
      updatedAt: new Date(Date.now() - (leaseExpiredMsAgo ?? 3_000_000)) });
    return { agentId, runId };
  }

  it("settles the run and ends the pause when the lease lapsed past the grace", async () => {
    const { agentId, runId } = await seed(10 * 60_000);
    expect(await agentExecutionStopBlocker(db, [agentId])).toBeNull();
    const [run] = await db.select().from(heartbeatRuns).where(eq(heartbeatRuns.id, runId));
    expect(run!.executionStage).toBe("settled");
    expect(run!.controllerLeaseExpiresAt).toBeNull();
    expect((run!.resultJson as any).deadControllerSettlement.reason).toBe("controller_lease_lapsed");
  });

  it("keeps waiting while the lease only just lapsed and the owner is not proven gone", async () => {
    const { agentId, runId } = await seed(5_000);
    expect(await agentExecutionStopBlocker(db, [agentId])).toBe("legacy_stop_unproven");
    const [run] = await db.select().from(heartbeatRuns).where(eq(heartbeatRuns.id, runId));
    expect(run!.executionStage).toBe("dispatching");
  });

  it("never settles while the lease is still held", async () => {
    const { agentId } = await seed(-60_000);
    expect(await agentExecutionStopBlocker(db, [agentId])).toBe("run_controller_lease_held");
  });
});
