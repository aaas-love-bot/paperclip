// OPE-8835 / OPE-7778: Paperclip-assigned skills reach OpenClaw runs (port of agent-stack #1153 to source).
import { describe, expect, it } from "vitest";
import { listOpenClawGatewaySkills, syncOpenClawGatewaySkills, withSkillsBlock } from "./skills.js";

const cfg = (keys: string[]) => ({ paperclipSkillSync: { desiredSkills: keys } });
const env = { PAPERCLIP_COMPANY_ID: "c1", PAPERCLIP_API_URL: "http://p:3100/" };
const ctx = (config: Record<string, unknown>) => ({
  agentId: "a",
  companyId: "c1",
  adapterType: "openclaw_gateway",
  config,
});

describe("withSkillsBlock", () => {
  it("names both keys in order, before the task text", () => {
    const out = withSkillsBlock("TASK TEXT", cfg(["s1", "s2"]), env);
    const lines = out.split("\n");
    const i1 = lines.findIndex((l) => l.includes("s1"));
    const i2 = lines.findIndex((l) => l.includes("s2"));
    expect(i1).toBeGreaterThanOrEqual(0);
    expect(i2).toBeGreaterThan(i1);
    expect(out.indexOf("s2")).toBeLessThan(out.indexOf("TASK TEXT"));
    expect(out).toContain("files?path=SKILL.md");
  });

  it("leaves the message untouched when no skills are desired", () => {
    expect(withSkillsBlock("TASK TEXT", cfg([]), env)).toBe("TASK TEXT");
    expect(withSkillsBlock("TASK TEXT", {}, env)).toBe("TASK TEXT");
  });

  it("builds the same fetch URL with or without trailing slashes", () => {
    const want = "http://p:3100/api/companies/c1/skills/{skillId}/files?path=SKILL.md";
    for (const url of ["http://p:3100", "http://p:3100/", "http://p:3100//"]) {
      const out = withSkillsBlock("TASK TEXT", cfg(["s1"]), { ...env, PAPERCLIP_API_URL: url });
      expect(out).toContain(want);
    }
  });

  it("drops a removed key from the block", () => {
    const out = withSkillsBlock("TASK TEXT", cfg(["s1"]), env);
    expect(out).toContain("s1");
    expect(out).not.toContain("s2");
  });
});

describe("listOpenClawGatewaySkills / syncOpenClawGatewaySkills", () => {
  it("reports supported with the desired keys", async () => {
    const snap = await listOpenClawGatewaySkills(ctx(cfg(["s1", "s2"])));
    expect(snap.supported).toBe(true);
    expect(snap.adapterType).toBe("openclaw_gateway");
    expect(snap.desiredSkills).toEqual(["s1", "s2"]);
    expect(snap.entries.map((e) => [e.key, e.desired, e.state])).toEqual([
      ["s1", true, "configured"],
      ["s2", true, "configured"],
    ]);
    const synced = await syncOpenClawGatewaySkills(ctx(cfg(["s1", "s2"])), ["s1"]);
    expect(synced.desiredSkills).toEqual(["s1"]);
    const empty = await listOpenClawGatewaySkills(ctx({}));
    expect(empty.supported).toBe(true);
    expect(empty.desiredSkills).toEqual([]);
  });
});
