import { describe, expect, it } from "vitest";
import { issueExecutionPolicySchema } from "@paperclipai/shared";
import {
  applyIssueExecutionPolicyTransition,
  normalizeIssueExecutionPolicy,
} from "../services/issue-execution-policy.ts";

const coder = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function policyOf(selection: "first" | "least_loaded" | undefined, ids = [A, B, C]) {
  return normalizeIssueExecutionPolicy({
    stages: [
      {
        type: "review",
        ...(selection ? { selection } : {}),
        participants: ids.map((agentId) => ({ type: "agent", agentId })),
      },
    ],
  })!;
}

// executor hands the card to review: stage entry
function enter(policy: ReturnType<typeof policyOf>, loads?: Record<string, number>) {
  const result = applyIssueExecutionPolicyTransition({
    issue: {
      status: "in_progress",
      assigneeAgentId: coder,
      assigneeUserId: null,
      executionPolicy: policy,
      executionState: null,
    },
    policy,
    requestedStatus: "in_review",
    requestedAssigneePatch: {},
    actor: { agentId: coder },
    commentBody: "ready",
    participantLoads: loads,
  });
  return (result.patch.executionState as any).currentParticipant?.agentId as string;
}

describe("stage selection least_loaded", () => {
  it("default selection first: ignores load, returns participants[0]", () => {
    expect(enter(policyOf(undefined), { [A]: 5, [B]: 0, [C]: 0 })).toBe(A);
  });

  it("explicit selection first: unchanged", () => {
    expect(enter(policyOf("first"), { [A]: 5, [B]: 0, [C]: 0 })).toBe(A);
  });

  it("least_loaded picks participant with fewest in_review cards", () => {
    expect(enter(policyOf("least_loaded"), { [A]: 3, [B]: 1, [C]: 2 })).toBe(B);
  });

  it("least_loaded counts only in_review cards where agent is currentParticipant", () => {
    // the caller passes only that count; a participant missing from the map has load 0
    expect(enter(policyOf("least_loaded", [A, B]), { [B]: 1 })).toBe(A);
  });

  it("least_loaded tie breaks to earliest participant in list", () => {
    expect(enter(policyOf("least_loaded"), { [A]: 2, [B]: 1, [C]: 1 })).toBe(B);
  });

  it("least_loaded with zero load returns participants[0]", () => {
    expect(enter(policyOf("least_loaded"), {})).toBe(A);
    expect(enter(policyOf("least_loaded"), undefined)).toBe(A);
  });

  const stageState = (policy: ReturnType<typeof policyOf>, status: string, who: string) => ({
    status,
    currentStageId: policy.stages[0].id,
    currentStageIndex: 0,
    currentStageType: "review",
    currentParticipant: { type: "agent", agentId: who },
    returnAssignee: { type: "agent", agentId: coder },
    completedStageIds: [],
    lastDecisionId: "decision-1",
    lastDecisionOutcome: status === "changes_requested" ? "changes_requested" : null,
  });

  it("changes_requested starts a new round and re-picks by current load", () => {
    const policy = policyOf("least_loaded");
    const result = applyIssueExecutionPolicyTransition({
      issue: {
        status: "in_progress",
        assigneeAgentId: coder,
        assigneeUserId: null,
        executionPolicy: policy,
        executionState: stageState(policy, "changes_requested", A) as any,
      },
      policy,
      requestedStatus: "in_review",
      requestedAssigneePatch: {},
      actor: { agentId: coder },
      commentBody: "fixed",
      participantLoads: { [A]: 4, [B]: 0, [C]: 2 },
    });
    expect((result.patch.executionState as any).currentParticipant.agentId).toBe(B);
    expect(result.patch.assigneeAgentId).toBe(B);
  });

  it("sweep / watchdog / heartbeat does not re-pick, currentParticipant and lastDecisionId unchanged", () => {
    const policy = policyOf("least_loaded");
    const result = applyIssueExecutionPolicyTransition({
      issue: {
        status: "in_review",
        assigneeAgentId: A,
        assigneeUserId: null,
        executionPolicy: policy,
        executionState: stageState(policy, "pending", A) as any,
      },
      policy,
      previousPolicy: policy,
      requestedAssigneePatch: {},
      actor: { agentId: A },
      participantLoads: { [A]: 9, [B]: 0, [C]: 0 },
    });
    const state = result.patch.executionState as any;
    if (state) {
      expect(state.currentParticipant.agentId).toBe(A);
      expect(state.lastDecisionId).toBe("decision-1");
    }
    expect(result.patch.assigneeAgentId ?? A).toBe(A);
  });

  it("manual assigneeAgentId rebalance leaves lastDecisionId and brief key (stage+round) unchanged", () => {
    const policy = policyOf("least_loaded");
    const before = stageState(policy, "pending", A);
    const result = applyIssueExecutionPolicyTransition({
      issue: {
        status: "in_review",
        assigneeAgentId: A,
        assigneeUserId: null,
        executionPolicy: policy,
        executionState: before as any,
      },
      policy,
      previousPolicy: policy,
      requestedAssigneePatch: { assigneeAgentId: B },
      actor: { userId: "board-user" },
      allowBoardOverride: true,
    });
    const state = result.patch.executionState as any;
    if (state) {
      expect(state.lastDecisionId).toBe("decision-1");
      expect(state.currentStageId).toBe(before.currentStageId);
      expect(state.currentStageIndex).toBe(before.currentStageIndex);
    }
  });

  it("schema accepts selection first|least_loaded and rejects other values; absent = first", () => {
    const base = { stages: [{ type: "review", participants: [{ type: "agent", agentId: A }] }] };
    const ok = (selection?: string) =>
      issueExecutionPolicySchema.safeParse({
        stages: [{ ...base.stages[0], ...(selection ? { selection } : {}) }],
      });
    expect(ok().success).toBe(true);
    expect(ok("first").success).toBe(true);
    expect(ok("least_loaded").success).toBe(true);
    expect(ok("random").success).toBe(false);
    expect(normalizeIssueExecutionPolicy(base)!.stages[0].selection ?? "first").toBe("first");
    expect(policyOf("least_loaded").stages[0].selection).toBe("least_loaded");
  });
});
