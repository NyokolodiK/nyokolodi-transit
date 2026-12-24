import { estimateDirectiveFare, type FareEstimate } from "./ai/fare";
import { generateGeminiReply } from "./ai/gemini";
import { buildSystemPrompt } from "./ai/knowledge";
import { directiveToPayload, makeReference } from "./ai/payload";
import { extractDirective, type ChatDirective } from "./ai/protocol";
import { processNotification } from "./booking-intake";
import { formatPaymentMethod } from "./payment";
import { SITE } from "./site";
import {
  getWhatsAppConfig,
  sendWhatsAppButtons,
  sendWhatsAppText,
  type InboundWhatsAppMessage,
} from "./whatsapp";
import {
  loadConversation,
  rememberMessage,
  saveConversation,
  trimHistory,
  type WhatsAppConversation,
} from "./whatsapp-store";

export type ConfirmationChoice = "confirm" | "cancel";

const CONFIRM_WORDS = new Set([
  "yes",
  "y",
  "confirm",
  "ok",
  "okay",
  "sure",
  "proceed",
  "send it",
]);

const CANCEL_WORDS = new Set(["no", "n", "cancel", "not yet", "stop", "wait"]);

/** Recognizes a yes/no answer, from free text or a quick-reply button. */
export function matchConfirmationChoice(
  message: InboundWhatsAppMessage
): ConfirmationChoice | null {
  if (message.kind === "interactive" || message.kind === "button") {
    const id = (message.buttonId ?? "").toLowerCase();
    const title = message.text.toLowerCase();
    if (id === "ai_confirm" || title === "confirm" || title === "yes") {
      return "confirm";
    }
    if (id === "ai_cancel" || title === "not yet" || title === "cancel" || title === "no") {
      return "cancel";
    }
  }

  if (message.kind === "text") {
    const text = message.text.trim().toLowerCase();
    if (CONFIRM_WORDS.has(text)) return "confirm";
    if (CANCEL_WORDS.has(text)) return "cancel";
  }

  return null;
}

function labelValue(
  label: string,
  value?: string | number | null
): string | null {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  return `${label}: ${value}`;
}

/** Short, WhatsApp-friendly summary shown before the confirm buttons. */
export function buildPendingSummary(
  directive: ChatDirective,
  estimate: FareEstimate | null
): string {
  const lines: Array<string | null> = [];

  if (directive.kind === "quote") {
    lines.push(
      "Quote request",
      labelValue("Company", directive.companyName),
      labelValue("Contact", directive.contactName),
      labelValue("Phone", directive.phone),
      labelValue("Email", directive.email),
      labelValue("Service", directive.serviceType),
      labelValue("Fleet size", directive.estimatedVehicles),
      labelValue("Details", directive.notes)
    );
  } else {
    lines.push(
      "Booking request",
      labelValue("Service", directive.service),
      labelValue("Pickup", directive.pickup),
      labelValue("Drop-off", directive.dropoff),
      labelValue("Date", directive.date),
      labelValue("Time", directive.time),
      labelValue("Passengers", directive.passengers),
      labelValue("Luggage", directive.luggage),
      labelValue("Payment", formatPaymentMethod(directive.paymentMethod)),
      labelValue("Flight", directive.flightNumber),
      labelValue("Name", directive.name),
      labelValue("Phone", directive.phone),
      labelValue("Email", directive.email),
      estimate
        ? labelValue(
            "Chargeable distance",
            estimate.distanceKm ? `${estimate.distanceKm} km` : undefined
          )
        : null,
      estimate ? labelValue("Estimated fare", estimate.display) : null
    );
  }

  return [
    ...lines.filter((line): line is string => Boolean(line)),
    "",
    "Reply YES to confirm or NO to change something.",
  ].join("\n");
}

interface HandleOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

/**
 * Handles one inbound WhatsApp message: dedupes it, advances the
 * conversation state, answers with the AI assistant and turns a booking or
 * quote directive into a confirmed request.
 */
export async function handleInboundMessage(
  message: InboundWhatsAppMessage,
  options: HandleOptions = {}
): Promise<void> {
  const isNew = await rememberMessage(message.id, options);
  if (!isNew) return;

  const config = getWhatsAppConfig(options.env) ?? undefined;
  const conversation = await loadConversation(message.from, options);
  conversation.history = trimHistory([
    ...conversation.history,
    { role: "user", content: message.text },
  ]);

  const choice = matchConfirmationChoice(message);
  if (conversation.pending && choice) {
    await resolvePending(conversation, choice, message, options);
    return;
  }

  // A new message supersedes any draft the customer is still editing.
  conversation.pending = null;

  const result = await generateGeminiReply({
    systemPrompt: buildSystemPrompt(),
    messages: conversation.history.map((turn) => ({
      role: turn.role === "assistant" ? "model" : "user",
      content: turn.content,
    })),
    env: options.env,
    fetchImpl: options.fetchImpl,
  });

  if (!result.ok) {
    const reply = `Sorry, the assistant is unavailable right now. Please try again in a moment or call us on ${SITE.phoneDisplay}.`;
    await sendWhatsAppText(message.from, reply, {
      config,
      fetchImpl: options.fetchImpl,
    });
    return;
  }

  const { text, directive } = extractDirective(result.text);
  const visible = text || "Could you tell me a little more about your trip?";
  conversation.history = trimHistory([
    ...conversation.history,
    { role: "assistant", content: visible },
  ]);

  if (!directive) {
    await saveConversation(conversation, options);
    await sendWhatsAppText(message.from, visible, {
      config,
      fetchImpl: options.fetchImpl,
    });
    return;
  }

  const summary = buildPendingSummary(
    directive,
    estimateDirectiveFare(directive)
  );
  conversation.pending = directive;
  conversation.history = trimHistory([
    ...conversation.history,
    { role: "assistant", content: summary },
  ]);
  await saveConversation(conversation, options);
  await sendWhatsAppButtons(
    message.from,
    `${visible}\n\n${summary}`,
    [
      { id: "ai_confirm", title: "Confirm" },
      { id: "ai_cancel", title: "Not yet" },
    ],
    { config, fetchImpl: options.fetchImpl }
  );
}

async function resolvePending(
  conversation: WhatsAppConversation,
  choice: ConfirmationChoice,
  message: InboundWhatsAppMessage,
  options: HandleOptions
): Promise<void> {
  const config = getWhatsAppConfig(options.env) ?? undefined;
  const pending = conversation.pending;
  conversation.pending = null;

  let reply: string;
  if (choice === "confirm" && pending) {
    const reference = makeReference();
    const result = await processNotification(
      directiveToPayload(pending, reference, estimateDirectiveFare(pending))
    );
    reply = result.ok
      ? `Thank you! Your request ${reference} has been sent to our team. We will confirm the details with you shortly.`
      : `Sorry, we could not send that automatically. Please try again, or call ${SITE.phoneDisplay}.`;
  } else {
    reply =
      "No problem - I've cleared that request. Tell me what you'd like to change.";
  }

  conversation.history = trimHistory([
    ...conversation.history,
    { role: "assistant", content: reply },
  ]);
  await saveConversation(conversation, options);
  await sendWhatsAppText(message.from, reply, {
    config,
    fetchImpl: options.fetchImpl,
  });
}
