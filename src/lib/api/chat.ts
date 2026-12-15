import { ApiError } from "@/lib/api/http";
import {
  extractDirective,
  stripPartialDirective,
  type ChatDirective,
} from "@/lib/ai/protocol";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatStreamResult {
  text: string;
  directive: ChatDirective | null;
}

interface StreamChatOptions {
  messages: ChatMessage[];
  signal?: AbortSignal;
  onChunk?: (visibleText: string) => void;
}

/**
 * Streams the assistant reply. Plain-text chunks are forwarded through
 * `onChunk` as they arrive; the resolved value contains the final visible
 * text plus any structured directive the model appended.
 */
export async function streamChatResponse({
  messages,
  signal,
  onChunk,
}: StreamChatOptions): Promise<ChatStreamResult> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
    signal,
  });

  if (!response.ok || !response.body) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(
      data.error || "The assistant is unavailable right now.",
      response.status
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let accumulated = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    accumulated += decoder.decode(value, { stream: true });
    onChunk?.(stripPartialDirective(accumulated));
  }

  const { text, directive } = extractDirective(accumulated);
  return { text: text || "Sorry, could you rephrase that?", directive };
}
