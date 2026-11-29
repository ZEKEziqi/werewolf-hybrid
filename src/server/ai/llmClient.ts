import type { BYOKConfig } from "@/shared/types/game";
import type { ZodType, ZodTypeDef } from "zod";

export interface LLMRuntimeConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  source: "BYOK" | "ENV" | "MOCK";
}

export function resolveLLMConfig(byok?: BYOKConfig | null): LLMRuntimeConfig {
  if (byok?.apiKey?.trim()) {
    return {
      baseUrl: (byok.baseUrl?.trim() || "https://api.deepseek.com/v1").replace(/\/+$/, ""),
      apiKey: byok.apiKey.trim(),
      model: byok.model?.trim() || "deepseek-chat",
      source: "BYOK",
    };
  }
  const envKey =
    typeof process !== "undefined" ? process.env?.LLM_API_KEY?.trim() : undefined;
  if (envKey) {
    return {
      baseUrl: (
        (typeof process !== "undefined" ? process.env?.LLM_BASE_URL?.trim() : "") ||
        "https://api.deepseek.com/v1"
      ).replace(/\/+$/, ""),
      apiKey: envKey,
      model:
        (typeof process !== "undefined" ? process.env?.LLM_MODEL?.trim() : "") ||
        "deepseek-chat",
      source: "ENV",
    };
  }
  return {
    baseUrl: "",
    apiKey: "",
    model: "local-heuristic",
    source: "MOCK",
  };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  // Strip ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

async function rawChatCompletion(
  cfg: LLMRuntimeConfig,
  messages: ChatMessage[],
  opts: {
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
    timeoutMs?: number;
    modelOverride?: string;
  }
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? 28_000);

  const targetModel = opts.modelOverride || cfg.model;
  // Reasoning models (e.g. deepseek-flash / deepseek-reasoner) count reasoning_tokens inside max_tokens.
  // Give 4096+ headroom for reasoning models, leaner cap for fast non-reasoning models.
  const isFastChat = targetModel === "deepseek-chat";
  const effectiveMaxTokens = isFastChat
    ? Math.max(opts.maxTokens ?? 700, 600)
    : Math.max(opts.maxTokens ?? 4096, 4096);

  const attemptModel = async (modelName: string) => {
    const body: Record<string, unknown> = {
      model: modelName,
      messages,
      temperature: opts.temperature ?? 0.75,
      max_tokens: effectiveMaxTokens,
    };
    if (opts.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false as const, status: res.status, errText };
    }
    const data = (await res.json()) as {
      choices?: Array<{
        finish_reason?: string;
        message?: { content?: string };
      }>;
    };
    const choice = data.choices?.[0];
    const content = choice?.message?.content ?? "";
    if (!content.trim()) {
      throw new Error(
        `Empty content returned by ${modelName} (finish_reason=${choice?.finish_reason ?? "unknown"})`
      );
    }
    return { ok: true as const, content };
  };

  try {
    let result = await attemptModel(targetModel);

    // If provider rejects configured alias (e.g. model not found on api.deepseek.com),
    // automatically fallback once to deepseek-chat so the match runs seamlessly.
    if (
      !result.ok &&
      result.status === 400 &&
      cfg.baseUrl.includes("deepseek.com") &&
      targetModel !== "deepseek-chat" &&
      /model|exist/i.test(result.errText)
    ) {
      console.warn(
        `[LLMClient] Model "${targetModel}" rejected by DeepSeek (${result.status}), falling back to "deepseek-chat".`
      );
      result = await attemptModel("deepseek-chat");
    }

    if (!result.ok) {
      throw new Error(`LLM HTTP ${result.status}: ${result.errText.slice(0, 220)}`);
    }
    return result.content;
  } finally {
    clearTimeout(timeout);
  }
}

export async function callStructuredLLM<T>(
  cfg: LLMRuntimeConfig,
  messages: ChatMessage[],
  schema: ZodType<T, ZodTypeDef, unknown>,
  fallbackFactory: () => T,
  opts: {
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    preferFast?: boolean;
  } = {}
): Promise<T> {
  if (cfg.source === "MOCK") {
    return fallbackFactory();
  }

  const isDeepSeekReasoning =
    cfg.baseUrl.includes("deepseek.com") && cfg.model !== "deepseek-chat";

  for (let attempt = 0; attempt < 2; attempt++) {
    // Route quick single-choice decisions (vote/kill/check/witch/hunter) directly to fast non-thinking
    // deepseek-chat (1-2s latency, zero empty-content stalls); for rich speeches, use configured
    // reasoning model on attempt 1 and auto-fallback to deepseek-chat on attempt 2 if empty/truncated!
    const useFastOverride =
      isDeepSeekReasoning && (opts.preferFast || attempt > 0);
    const modelOverride = useFastOverride ? "deepseek-chat" : undefined;

    try {
      const raw = await rawChatCompletion(cfg, messages, {
        ...opts,
        modelOverride,
        timeoutMs: useFastOverride ? Math.min(opts.timeoutMs ?? 15_000, 15_000) : opts.timeoutMs,
        jsonMode: true,
      });
      const jsonStr = extractJsonObject(raw).replace(
        /[\u0000-\u0008\u000B\u000C\u000E-\u001F]+/g,
        " "
      );
      const parsed = JSON.parse(jsonStr);
      const validated = schema.safeParse(parsed);
      if (validated.success) {
        return validated.data;
      }
      console.warn(
        `[LLMClient] Schema mismatch on attempt ${attempt + 1} (${modelOverride ?? cfg.model}):`,
        validated.error.issues.slice(0, 2)
      );
    } catch (err) {
      console.warn(
        `[LLMClient] Request failed on attempt ${attempt + 1} (${modelOverride ?? cfg.model}):`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  return fallbackFactory();
}
