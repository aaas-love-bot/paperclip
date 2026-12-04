import { describe, expect, it } from "vitest";
import {
  closedIssueWakeGateEnabled,
  shouldIgnoreAgentReopen,
  shouldSkipDispositionRepairForStatus,
} from "./closed-issue-wake-gate.js";

const ON = { PAPERCLIP_CLOSED_ISSUE_WAKE_GATE: "on" };
const OFF = {};

describe("closed issue wake gate", () => {
  it("is off by default and on for explicit on values", () => {
    expect(closedIssueWakeGateEnabled({})).toBe(false);
    expect(closedIssueWakeGateEnabled({ PAPERCLIP_CLOSED_ISSUE_WAKE_GATE: "off" })).toBe(false);
    for (const v of ["on", "1", "true", "YES", " enabled "]) {
      expect(closedIssueWakeGateEnabled({ PAPERCLIP_CLOSED_ISSUE_WAKE_GATE: v })).toBe(true);
    }
  });

  it("skips disposition repair on done, cancelled and blocked only", () => {
    for (const s of ["done", "cancelled", "blocked"]) {
      expect(shouldSkipDispositionRepairForStatus(s, ON)).toBe(true);
      expect(shouldSkipDispositionRepairForStatus(s, OFF)).toBe(false);
    }
    for (const s of ["todo", "in_progress", "in_review", null]) {
      expect(shouldSkipDispositionRepairForStatus(s, ON)).toBe(false);
    }
  });

  it("ignores agent reopen on closed/blocked issues but never human reopen", () => {
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "done" }, ON)).toBe(true);
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "blocked" }, ON)).toBe(true);
    expect(shouldIgnoreAgentReopen({ actorType: "user", issueStatus: "done" }, ON)).toBe(false);
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "todo" }, ON)).toBe(false);
    expect(shouldIgnoreAgentReopen({ actorType: "agent", issueStatus: "done" }, OFF)).toBe(false);
  });
});
