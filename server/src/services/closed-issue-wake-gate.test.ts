import { describe, expect, it } from "vitest";
import {
  closedIssueWakeGateEnabled,
  shouldIgnoreAgentReopen,
  shouldSkipDispositionRepairForStatus,
} from "./closed-issue-wake-gate.js";

const OFF = { PAPERCLIP_CLOSED_ISSUE_WAKE_GATE: "off" };

describe("closed issue wake gate", () => {
  it("is on by default and off for explicit off values", () => {
    expect(closedIssueWakeGateEnabled({})).toBe(true);
    expect(closedIssueWakeGateEnabled({ PAPERCLIP_CLOSED_ISSUE_WAKE_GATE: "on" })).toBe(true);
    for (const v of ["off", "0", "false", "NO", " disabled "]) {
      expect(closedIssueWakeGateEnabled({ PAPERCLIP_CLOSED_ISSUE_WAKE_GATE: v })).toBe(false);
    }
  });

  it("skips disposition repair on done, cancelled and blocked only", () => {
    for (const s of ["done", "cancelled", "blocked"]) {
      expect(shouldSkipDispositionRepairForStatus(s, {})).toBe(true);
      expect(shouldSkipDispositionRepairForStatus(s, OFF)).toBe(false);
    }
    for (const s of ["todo", "in_progress", "in_review", null]) {
      expect(shouldSkipDispositionRepairForStatus(s, {})).toBe(false);
    }
  });

  it("ignores agent reopen on closed/blocked issues but never human reopen", () => {
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "done" }, {})).toBe(true);
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "blocked" }, {})).toBe(true);
    expect(shouldIgnoreAgentReopen({ actorType: "user", issueStatus: "done" }, {})).toBe(false);
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "todo" }, {})).toBe(false);
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "done" }, OFF)).toBe(false);
  });
});
