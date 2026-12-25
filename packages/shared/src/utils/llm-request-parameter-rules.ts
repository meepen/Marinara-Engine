import { z } from "zod";
import { chatModeSchema } from "../schemas/chat.schema.js";
import { utf8ByteLength } from "./bytes.js";
import { isJsonRecord, recordOrNull } from "./json-record.js";

const MAX_RESOLVED_RULE_PARAMETERS_BYTES = 16 * 1024;

const parameterMapSchema = z.record(z.string().min(1).max(128), z.unknown());

export const llmRequestParameterRuleSchema = z.object({
  id: z.string().trim().min(1).max(128),
  enabled: z.boolean().optional(),
  requireCapability: z.array(z.string().trim().min(1).max(128)).max(16).optional(),
  requireProvider: z.array(z.string().trim().min(1).max(64)).max(16).optional(),
  default: parameterMapSchema.optional(),
  byMode: z.partialRecord(chatModeSchema, parameterMapSchema).optional(),
});

export const llmRequestParameterRulesSchema = z.array(llmRequestParameterRuleSchema).max(32);

export type LlmRequestParameterRule = z.infer<typeof llmRequestParameterRuleSchema>;

export interface ResolveLlmRequestParameterRulesContext {
  chatMode?: string | null;
  provider?: string | null;
  capabilities?: readonly string[] | null;
}

function mergeAllowedParams(
  target: Record<string, unknown>,
  source: Record<string, unknown> | undefined,
  allowedTopLevelKeys: ReadonlySet<string> | null,
): void {
  if (!source) return;
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (allowedTopLevelKeys && !allowedTopLevelKeys.has(key.toLowerCase())) continue;
    const existing = Object.hasOwn(target, key) ? target[key] : undefined;
    if (isJsonRecord(existing) && isJsonRecord(value)) {
      mergeAllowedParams(existing, value, null);
    } else {
      target[key] = structuredClone(value);
    }
  }
}

export function extractCharacterLlmRequestParameterRules(characterData: unknown): LlmRequestParameterRule[] {
  let parsed = characterData;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }
  const root = recordOrNull(parsed);
  const extensions = recordOrNull(root?.extensions);
  const raw = extensions?.llmRequestParameterRules;
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const result = llmRequestParameterRulesSchema.safeParse(raw);
  return result.success ? result.data : [];
}

export function resolveLlmRequestParameterRules(
  rules: readonly LlmRequestParameterRule[],
  ctx: ResolveLlmRequestParameterRulesContext,
): Record<string, unknown> {
  if (!rules.length) return {};
  const capabilitySet = new Set((ctx.capabilities ?? []).map((c) => c.toLowerCase()));
  if (capabilitySet.size === 0) return {};
  const provider = (ctx.provider ?? "").toLowerCase();
  const parsedMode = chatModeSchema.safeParse(ctx.chatMode?.toLowerCase());
  const mode = parsedMode.success ? parsedMode.data : null;
  const resolved: Record<string, unknown> = Object.create(null);

  for (const rule of rules) {
    if (rule.enabled === false) continue;
    if (rule.requireProvider?.length) {
      const ok = rule.requireProvider.some((p) => p.toLowerCase() === provider);
      if (!ok) continue;
    }
    if (rule.requireCapability?.length) {
      const ok = rule.requireCapability.every((c) => capabilitySet.has(c.toLowerCase()));
      if (!ok) continue;
    }
    mergeAllowedParams(resolved, rule.default, capabilitySet);
    if (mode) {
      mergeAllowedParams(resolved, rule.byMode?.[mode], capabilitySet);
    }
  }
  try {
    if (utf8ByteLength(JSON.stringify(resolved)) > MAX_RESOLVED_RULE_PARAMETERS_BYTES) {
      return {};
    }
  } catch {
    return {};
  }
  return resolved;
}
