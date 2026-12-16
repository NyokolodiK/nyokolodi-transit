import { getSupabaseConfig } from "./bookings-store";
import type { ChatDirective } from "./ai/protocol";

export interface WhatsAppTurn {
  role: "user" | "assistant";
  content: string;
}

export interface WhatsAppConversation {
  waId: string;
  history: WhatsAppTurn[];
  pending: ChatDirective | null;
}

/** Keep prompts small and cheap: only the most recent turns are replayed. */
export const MAX_HISTORY_TURNS = 20;

export function trimHistory(
  history: WhatsAppTurn[],
  max: number = MAX_HISTORY_TURNS
): WhatsAppTurn[] {
  return history.slice(-max);
}

interface StoreOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

// In-memory fallback for local development or when Supabase is not set up.
const memoryConversations = new Map<string, WhatsAppConversation>();
const memoryMessageIds = new Set<string>();

export function resetWhatsAppMemory(): void {
  memoryConversations.clear();
  memoryMessageIds.clear();
}

function authHeaders(serviceRoleKey: string, extra: Record<string, string> = {}) {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    ...extra,
  };
}

function toHistory(value: unknown): WhatsAppTurn[] {
  if (!Array.isArray(value)) return [];
  return value.filter((turn): turn is WhatsAppTurn => {
    if (!turn || typeof turn !== "object") return false;
    const candidate = turn as WhatsAppTurn;
    return (
      (candidate.role === "user" || candidate.role === "assistant") &&
      typeof candidate.content === "string"
    );
  });
}

function toPending(value: unknown): ChatDirective | null {
  if (!value || typeof value !== "object") return null;
  const kind = (value as { kind?: unknown }).kind;
  return kind === "booking" || kind === "quote"
    ? (value as ChatDirective)
    : null;
}

/**
 * Records an inbound message id exactly once. Returns false for duplicates,
 * so Meta's webhook retries never book the same trip twice.
 */
export async function rememberMessage(
  messageId: string,
  options: StoreOptions = {}
): Promise<boolean> {
  if (!messageId) return false;

  const config = getSupabaseConfig(options.env);
  if (!config) {
    if (memoryMessageIds.has(messageId)) return false;
    memoryMessageIds.add(messageId);
    return true;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`${config.url}/rest/v1/whatsapp_messages`, {
      method: "POST",
      headers: authHeaders(config.serviceRoleKey, {
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates,return=representation",
      }),
      body: JSON.stringify({ message_id: messageId }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[whatsapp] Dedupe insert failed: ${detail}`);
      return true; // Fail open: better a duplicate check than a dropped message.
    }

    const rows = (await response.json().catch(() => [])) as unknown;
    return Array.isArray(rows) && rows.length > 0;
  } catch (error) {
    console.error("[whatsapp] Dedupe request failed:", error);
    return true;
  }
}

export async function loadConversation(
  waId: string,
  options: StoreOptions = {}
): Promise<WhatsAppConversation> {
  const fallback = memoryConversations.get(waId);
  const config = getSupabaseConfig(options.env);
  if (!config) {
    return fallback
      ? { ...fallback, history: [...fallback.history] }
      : { waId, history: [], pending: null };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `${config.url}/rest/v1/whatsapp_conversations?wa_id=eq.${encodeURIComponent(
        waId
      )}&select=wa_id,history,pending`,
      { headers: authHeaders(config.serviceRoleKey) }
    );

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[whatsapp] Conversation read failed: ${detail}`);
      return fallback ?? { waId, history: [], pending: null };
    }

    const rows = (await response.json().catch(() => [])) as Array<{
      history?: unknown;
      pending?: unknown;
    }>;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row) return { waId, history: [], pending: null };

    return {
      waId,
      history: toHistory(row.history),
      pending: toPending(row.pending),
    };
  } catch (error) {
    console.error("[whatsapp] Conversation request failed:", error);
    return fallback ?? { waId, history: [], pending: null };
  }
}

export async function saveConversation(
  conversation: WhatsAppConversation,
  options: StoreOptions = {}
): Promise<void> {
  const record: WhatsAppConversation = {
    ...conversation,
    history: trimHistory(conversation.history),
  };
  memoryConversations.set(record.waId, record);

  const config = getSupabaseConfig(options.env);
  if (!config) return;

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `${config.url}/rest/v1/whatsapp_conversations`,
      {
        method: "POST",
        headers: authHeaders(config.serviceRoleKey, {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify({
          wa_id: record.waId,
          history: record.history,
          pending: record.pending,
          updated_at: new Date().toISOString(),
        }),
      }
    );

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[whatsapp] Conversation save failed: ${detail}`);
    }
  } catch (error) {
    console.error("[whatsapp] Conversation save request failed:", error);
  }
}
