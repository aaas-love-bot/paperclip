import { and, eq, sql } from "drizzle-orm";
import { issues } from "@paperclipai/db";
import type { Db } from "@paperclipai/db";
import type { IssueExecutionPolicy } from "@paperclipai/shared";

/**
 * Open review load per agent for stages with `selection: "least_loaded"`:
 * the number of `in_review` cards where the agent is
 * `executionState.currentParticipant`. Nothing else counts. Returns undefined
 * when no stage asks for it, so the default `first` path runs no query.
 */
export async function loadReviewParticipantLoads(
  db: Db,
  companyId: string,
  policy: IssueExecutionPolicy | null,
): Promise<Record<string, number> | undefined> {
  const agentIds = new Set<string>();
  for (const stage of policy?.stages ?? []) {
    if (stage.selection !== "least_loaded") continue;
    for (const participant of stage.participants) {
      if (participant.type === "agent" && participant.agentId) agentIds.add(participant.agentId);
    }
  }
  if (agentIds.size === 0) return undefined;
  const participantAgentId = sql<string>`${issues.executionState} -> 'currentParticipant' ->> 'agentId'`;
  const rows = await db
    .select({ agentId: participantAgentId, count: sql<number>`count(*)::int` })
    .from(issues)
    .where(
      and(
        eq(issues.companyId, companyId),
        eq(issues.status, "in_review"),
        sql`${participantAgentId} in (${sql.join([...agentIds].map((id) => sql`${id}`), sql`, `)})`,
      ),
    )
    .groupBy(participantAgentId);
  const loads: Record<string, number> = {};
  for (const row of rows) loads[row.agentId] = row.count;
  return loads;
}
