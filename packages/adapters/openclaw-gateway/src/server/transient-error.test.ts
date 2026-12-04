import { describe, expect, it } from "vitest";
import { isTransientGatewayFailure } from "./transient-error.js";

describe("isTransientGatewayFailure", () => {
  it("treats a gateway startup rejection of the agent request as transient", () => {
    expect(
      isTransientGatewayFailure({
        message: "agent unavailable during gateway startup",
        stage: "rejected",
        gatewayCode: "UNAVAILABLE",
        gatewayDetails: { retryable: true, retryAfterMs: 500 },
      }),
    ).toBe(true);
  });

  it("treats a restart rejection without details as transient by message", () => {
    expect(
      isTransientGatewayFailure({
        message: "agent unavailable during gateway restart",
        stage: "rejected",
      }),
    ).toBe(true);
  });

  it("treats ECONNREFUSED and close 1006 before the agent request as transient", () => {
    expect(
      isTransientGatewayFailure({ message: "connect ECONNREFUSED 10.0.0.1:18789", stage: "not_sent" }),
    ).toBe(true);
    expect(
      isTransientGatewayFailure({ message: "gateway closed (1006): ", stage: "not_sent" }),
    ).toBe(true);
  });

  it("never treats a failure after the agent accepted the run as transient", () => {
    expect(
      isTransientGatewayFailure({
        message: "agent.wait unavailable during gateway restart",
        stage: "accepted",
      }),
    ).toBe(false);
    expect(
      isTransientGatewayFailure({ message: "gateway closed (1006): ", stage: "accepted" }),
    ).toBe(false);
  });

  it("does not retry when the agent request was sent and its outcome is unknown", () => {
    expect(
      isTransientGatewayFailure({ message: "gateway closed (1006): ", stage: "sent" }),
    ).toBe(false);
  });

  it("does not treat pairing errors or unrelated rejections as transient", () => {
    expect(isTransientGatewayFailure({ message: "pairing required", stage: "not_sent" })).toBe(false);
    expect(isTransientGatewayFailure({ message: "invalid params", stage: "rejected" })).toBe(false);
  });
});
