/**
 * Classifies a failed OpenClaw gateway request as safely retryable.
 *
 * Retrying is only safe when the gateway provably did not accept the work, so a
 * retry (a new heartbeat run, a new idempotency key) cannot do the work twice:
 * - the connection failed before the `agent` request was sent, or
 * - the gateway answered the `agent` request with an explicit rejection
 *   ("unavailable during gateway startup" / "restart").
 * A failure after the agent accepted the run (for example `agent.wait`
 * unavailable during restart) is never transient here.
 */
export type AgentRequestStage = "not_sent" | "sent" | "rejected" | "accepted";

export type GatewayFailureInput = {
  message: string;
  stage: AgentRequestStage;
  gatewayCode?: string | null;
  gatewayDetails?: Record<string, unknown> | null;
};

const STARTUP_RESTART_RE = /unavailable during gateway (startup|restart)/i;
const CONNECT_LEVEL_RE =
  /econnrefused|econnreset|socket hang up|gateway closed(?: before open)? \(1006\)/i;

export function isTransientGatewayFailure(input: GatewayFailureInput): boolean {
  const { message, stage } = input;
  if (/pairing required/i.test(message)) return false;
  if (message.toLowerCase().includes("agent.wait")) return false;
  if (stage === "accepted" || stage === "sent") return false;
  if (stage === "rejected") {
    return input.gatewayDetails?.retryable === true || STARTUP_RESTART_RE.test(message);
  }
  // not_sent: the gateway never received the agent request.
  return CONNECT_LEVEL_RE.test(message) || STARTUP_RESTART_RE.test(message);
}
