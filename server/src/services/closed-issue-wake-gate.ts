/**
 * Gate for token-wasting wakes on finished issues (OPE-3903).
 *
 * Opt-in: set PAPERCLIP_CLOSED_ISSUE_WAKE_GATE=on (also 1, true, yes, enabled)
 * so upstream behaviour and tests stay unchanged by default. When enabled, the server does not
 *  - schedule `issue_disposition_repair` attempts for done, cancelled or blocked issues, and
 *  - reopen a done, cancelled or blocked issue (and wake its assignee with
 *    `issue_reopened_via_comment`) because an AGENT commented with reopen/resume.
 * Human comments keep reopening issues.
 */
export const CLOSED_ISSUE_WAKE_GATE_ENV = "PAPERCLIP_CLOSED_ISSUE_WAKE_GATE";

const ON_VALUES = new Set(["on", "1", "true", "yes", "enabled"]);

type Env = Record<string, string | undefined>;

export function closedIssueWakeGateEnabled(env: Env = process.env): boolean {
  const raw = env[CLOSED_ISSUE_WAKE_GATE_ENV]?.trim().toLowerCase();
  if (!raw) return false;
  return ON_VALUES.has(raw);
}

export function isClosedOrBlockedIssueStatus(status: string | null | undefined): boolean {
  return status === "done" || status === "cancelled" || status === "blocked";
}

/** True when a disposition repair must not run for an issue in this status. */
export function shouldSkipDispositionRepairForStatus(
  status: string | null | undefined,
  env: Env = process.env,
): boolean {
  return closedIssueWakeGateEnabled(env) && isClosedOrBlockedIssueStatus(status);
}

/** True when an agent-authored reopen/resume must not move a finished issue back to todo. */
export function shouldIgnoreAgentReopen(
  input: { actorType: "agent" | "user"; issueStatus: string | null | undefined },
  env: Env = process.env,
): boolean {
  return (
    input.actorType === "agent" &&
    closedIssueWakeGateEnabled(env) &&
    isClosedOrBlockedIssueStatus(input.issueStatus)
  );
}
