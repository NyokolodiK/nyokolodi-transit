import { NextResponse } from "next/server";
import { buildSystemPrompt } from "@/lib/ai/knowledge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface IncomingMessage {
  role?: unknown;
  content?: unknown;
}

interface NormalizedMessage {
  role: "user" | "model";
  content: string;
}

const MAX_MESSAGES = 24;
const MAX_CHARS = 4000;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const MAX_TRACKED_IPS = 5000;

const requestLog = new Map<string, number[]>();

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "local";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (requestLog.get(ip) ?? []).filter((time) => now - time < RATE_WINDOW_MS);

  if (recent.length >= RATE_LIMIT) {
    requestLog.set(ip, recent);
    return true;
  }

  recent.push(now);
  requestLog.set(ip, recent);

  if (requestLog.size > MAX_TRACKED_IPS) requestLog.clear();

  return false;
}

function normalizeMessages(input: unknown): NormalizedMessage[] {
  if (!Array.isArray(input)) return [];

  return input
    .filter(
      (message): message is IncomingMessage =>
        Boolean(message) && typeof message === "object"
    )
    .map((message) => {
      const role =
        message.role === "assistant" || message.role === "model" ? "model" : "user";
      return {
        role: role as "user" | "model",
        content: String(message.content ?? "").slice(0, MAX_CHARS).trim(),
      };
    })
    .filter((message) => message.content.length > 0)
    .slice(-MAX_MESSAGES);
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "The assistant is not configured yet. Please reach us on WhatsApp." },
      { status: 503 }
    );
  }

  let body: { messages?: unknown };
  try {
    body = (await request.json()) as { messages?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const messages = normalizeMessages(body?.messages);
  if (messages.length === 0 || messages[messages.length - 1]!.role !== "user") {
    return NextResponse.json({ error: "Please send a message." }, { status: 400 });
  }

  if (isRateLimited(clientIp(request))) {
    return NextResponse.json(
      { error: "You're sending messages a little too quickly. Please wait a moment." },
      { status: 429 }
    );
  }

  const models = (process.env.GEMINI_MODEL || "gemini-flash-latest")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const basePayload = {
    systemInstruction: { parts: [{ text: buildSystemPrompt() }] },
    contents: messages.map((message) => ({
      role: message.role,
      parts: [{ text: message.content }],
    })),
  };

  const thinkingBudget = Number(process.env.GEMINI_THINKING_BUDGET ?? 0);

  const callModel = (model: string, withThinking: boolean) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...basePayload,
          generationConfig: {
            temperature: 0.5,
            topP: 0.95,
            maxOutputTokens: 2048,
            ...(withThinking ? { thinkingConfig: { thinkingBudget } } : {}),
          },
        }),
        cache: "no-store",
      }
    );

  let upstream: Response | null = null;
  try {
    for (const model of models) {
      let response = await callModel(model, true);
      if (response.status === 400) response = await callModel(model, false);
      upstream = response;
      if (response.ok && response.body) break;
    }
  } catch {
    return NextResponse.json(
      { error: "We couldn't reach the assistant. Please try again or use WhatsApp." },
      { status: 502 }
    );
  }

  if (!upstream || !upstream.ok || !upstream.body) {
    return NextResponse.json(
      { error: "The assistant is busy right now. Please try again or use WhatsApp." },
      { status: upstream?.status === 429 ? 429 : 502 }
    );
  }

  const upstreamBody = upstream.body;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = upstreamBody.getReader();
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();
      let buffer = "";

      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;

            const json = trimmed.slice(5).trim();
            if (!json || json === "[DONE]") continue;

            try {
              const parsed = JSON.parse(json) as {
                candidates?: Array<{
                  content?: { parts?: Array<{ text?: string; thought?: boolean }> };
                }>;
              };
              const parts = parsed.candidates?.[0]?.content?.parts ?? [];
              const chunk = parts
                .filter((part) => !part.thought)
                .map((part) => part.text ?? "")
                .join("");
              if (chunk) controller.enqueue(encoder.encode(chunk));
            } catch {
              continue;
            }
          }
        }
      } catch (error) {
        console.error("Chat stream error", error);
      } finally {
        controller.close();
        reader.releaseLock();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
