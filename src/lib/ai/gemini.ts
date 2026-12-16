export interface GeminiMessage {
  role: "user" | "model";
  content: string;
}

export interface GeminiOptions {
  messages: GeminiMessage[];
  systemPrompt?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  temperature?: number;
  maxOutputTokens?: number;
}

export type GeminiResult =
  | { ok: true; text: string }
  | { ok: false; error: string; status?: number };

/** Comma-separated fallback list from GEMINI_MODEL, first entry wins. */
export function getGeminiModels(
  env: Record<string, string | undefined> = process.env
): string[] {
  return (env.GEMINI_MODEL || "gemini-flash-latest")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function extractText(data: unknown): string {
  if (!data || typeof data !== "object") return "";

  const candidates = (data as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return "";

  const content = (candidates[0] as { content?: unknown } | undefined)?.content;
  if (!content || typeof content !== "object") return "";

  const parts = (content as { parts?: unknown }).parts;
  if (!Array.isArray(parts)) return "";

  return parts
    .filter(
      (part): part is { text?: string; thought?: boolean } =>
        Boolean(part) && typeof part === "object"
    )
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

/**
 * Non-streaming Gemini reply used by the WhatsApp assistant, which has no
 * incremental UI to stream into. Tries each configured model in order so a
 * single overloaded model does not take the assistant down.
 */
export async function generateGeminiReply(
  options: GeminiOptions
): Promise<GeminiResult> {
  const env = options.env ?? process.env;
  const apiKey = env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "The assistant is not configured yet.", status: 503 };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const payload = {
    ...(options.systemPrompt
      ? { systemInstruction: { parts: [{ text: options.systemPrompt }] } }
      : {}),
    contents: options.messages.map((message) => ({
      role: message.role,
      parts: [{ text: message.content }],
    })),
    generationConfig: {
      temperature: options.temperature ?? 0.5,
      topP: 0.95,
      maxOutputTokens: options.maxOutputTokens ?? 1024,
    },
  };

  let lastStatus: number | undefined;

  for (const model of getGeminiModels(env)) {
    try {
      const response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          cache: "no-store",
        }
      );

      if (!response.ok) {
        lastStatus = response.status;
        continue;
      }

      const text = extractText(await response.json().catch(() => null));
      if (text) return { ok: true, text };
    } catch {
      continue;
    }
  }

  return {
    ok: false,
    error: "The assistant is busy right now. Please try again.",
    status: lastStatus === 429 ? 429 : 502,
  };
}
