import type {
  AdapterSkillContext,
  AdapterSkillSnapshot,
} from "@paperclipai/adapter-utils";
import { readPaperclipSkillSyncPreference } from "@paperclipai/adapter-utils/server-utils";

// OPE-8835 / OPE-7778: Paperclip-assigned skills reach OpenClaw runs. The server puts the agent's desired skill
// keys in config.paperclipSkillSync.desiredSkills; the wake message names them (one line per key) and
// listSkills/syncSkills report them. Source port of agent-stack #1153 (bundle patch).

function desiredKeys(config: Record<string, unknown>): string[] {
  return [...new Set(readPaperclipSkillSyncPreference(config).desiredSkills)];
}

export function withSkillsBlock(
  wakeText: string,
  config: Record<string, unknown>,
  paperclipEnv: Record<string, string | undefined>,
): string {
  const keys = desiredKeys(config);
  if (keys.length === 0) return wakeText;
  const base = `${(paperclipEnv.PAPERCLIP_API_URL ?? "<PAPERCLIP_API_URL>").replace(/\/+$/, "")}/`;
  const company = paperclipEnv.PAPERCLIP_COMPANY_ID ?? "<PAPERCLIP_COMPANY_ID>";
  return [
    `Paperclip skills assigned to this agent. Load each one by name from your local skills before you start; if one is not available locally, fetch its SKILL.md with GET ${base}api/companies/${company}/skills/{skillId}/files?path=SKILL.md:`,
    ...keys.map((key) => `- ${key}`),
    "",
    wakeText,
  ].join("\n");
}

function buildSnapshot(keys: string[]): AdapterSkillSnapshot {
  return {
    adapterType: "openclaw_gateway",
    supported: true,
    mode: "ephemeral",
    desiredSkills: keys,
    entries: keys.map((key) => ({
      key,
      runtimeName: key,
      desired: true,
      managed: true,
      state: "configured" as const,
      origin: "company_managed" as const,
      originLabel: "Managed by Paperclip",
      readOnly: false,
      sourcePath: null,
      targetPath: null,
      detail: "Named in the wake message of each run.",
    })),
    warnings: [],
  };
}

export async function listOpenClawGatewaySkills(ctx: AdapterSkillContext): Promise<AdapterSkillSnapshot> {
  return buildSnapshot(desiredKeys(ctx.config));
}

export async function syncOpenClawGatewaySkills(
  _ctx: AdapterSkillContext,
  desiredSkills: string[],
): Promise<AdapterSkillSnapshot> {
  return buildSnapshot(desiredKeys({ paperclipSkillSync: { desiredSkills } }));
}
