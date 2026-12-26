"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bot, Loader2, MessageCircle, Phone, Send, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SITE, buildWhatsAppLink } from "@/lib/site";
import { formatPaymentMethod } from "@/lib/payment";
import { useNotificationSubmit } from "@/hooks/useNotificationSubmit";
import { streamChatResponse, type ChatMessage } from "@/lib/api/chat";
import { estimateDirectiveFare, type FareEstimate } from "@/lib/ai/fare";
import { directiveToPayload, makeReference } from "@/lib/ai/payload";
import type { ChatDirective } from "@/lib/ai/protocol";
import {
  draftFromDirective,
  draftFromPrefill,
  type ChatBookingDraft,
} from "@/lib/chat-booking";
import {
  OPEN_CHAT_BOOKING_EVENT,
  type ChatBookingPrefill,
} from "@/lib/chat-events";
import ChatBookingCard from "./ChatBookingCard";

const ASSISTANT_NAME = "Nyoks";

const GREETING = `Hi! I'm ${ASSISTANT_NAME}, the ${SITE.name} assistant. I can help with services, routes, prices and bookings. How can I help you today?`;

const SUGGESTIONS = [
  "How much to OR Tambo Airport?",
  "Do you operate 24/7?",
  "I'd like to book a shuttle",
  "Which areas do you cover?",
];

const WHATSAPP_URL = buildWhatsAppLink(
  `Hello ${SITE.name}, I'd like some help with a booking.`
);

function summaryRows(
  directive: ChatDirective,
  estimate: FareEstimate | null
): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value?: string | number) => {
    if (value === undefined || value === null || value === "") return;
    rows.push({ label, value: String(value) });
  };

  if (directive.kind === "quote") {
    push("Company", directive.companyName);
    push("Contact", directive.contactName);
    push("Phone", directive.phone);
    push("Email", directive.email);
    push("Service", directive.serviceType);
    push("Fleet size", directive.estimatedVehicles);
    push("Details", directive.notes);
    return rows;
  }

  push("Service", directive.service);
  push("Pickup", directive.pickup);
  push("Drop-off", directive.dropoff);
  push("Date", directive.date);
  push("Time", directive.time);
  if (estimate) push("Est. fare", estimate.display);
  push("Passengers", directive.passengers);
  push("Luggage", directive.luggage);
  push("Payment", formatPaymentMethod(directive.paymentMethod));
  push("Flight", directive.flightNumber);
  push("Name", directive.name);
  push("Phone", directive.phone);
  push("Email", directive.email);
  return rows;
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", content: GREETING },
  ]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<ChatDirective | null>(null);
  const [bookingRequest, setBookingRequest] = useState<{
    id: number;
    mode: "quick" | "review";
    draft: ChatBookingDraft;
  } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { submit, isSubmitting } = useNotificationSubmit();

  const handleChunk = useCallback((visible: string) => {
    setMessages((prev) => {
      const copy = prev.slice();
      copy[copy.length - 1] = { role: "assistant", content: visible };
      return copy;
    });
  }, []);

  const { mutateAsync: sendMessage, isPending: isStreaming } = useMutation({
    mutationFn: ({
      history,
      signal,
    }: {
      history: ChatMessage[];
      signal: AbortSignal;
    }) => streamChatResponse({ messages: history, signal, onChunk: handleChunk }),
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, pending, bookingRequest, notice, isStreaming]);

  const openQuickBooking = useCallback(() => {
    setPending(null);
    setNotice(null);
    setBookingRequest({
      id: Date.now(),
      mode: "quick",
      draft: draftFromPrefill({}),
    });
  }, []);

  useEffect(() => {
    const handleOpenBooking = (event: Event) => {
      const detail =
        (event as CustomEvent<ChatBookingPrefill>).detail ?? {};
      setOpen(true);
      setPending(null);
      setNotice(null);
      setError("");
      setBookingRequest({
        id: Date.now(),
        mode: "quick",
        draft: draftFromPrefill(detail),
      });
    };
    window.addEventListener(OPEN_CHAT_BOOKING_EVENT, handleOpenBooking);
    return () =>
      window.removeEventListener(OPEN_CHAT_BOOKING_EVENT, handleOpenBooking);
  }, []);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || isStreaming) return;

      setError("");
      setNotice(null);
      setPending(null);
      setInput("");

      const history: ChatMessage[] = [
        ...messages,
        { role: "user", content: text },
      ];
      setMessages([...history, { role: "assistant", content: "" }]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const result = await sendMessage({
          history,
          signal: controller.signal,
        });
        setMessages((prev) => {
          const copy = prev.slice();
          copy[copy.length - 1] = { role: "assistant", content: result.text };
          return copy;
        });
        if (result.directive?.kind === "booking") {
          setPending(null);
          setBookingRequest({
            id: Date.now(),
            mode: "review",
            draft: draftFromDirective(result.directive),
          });
        } else if (result.directive) {
          setBookingRequest(null);
          setPending(result.directive);
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(
          err instanceof Error && err.message
            ? err.message
            : "The assistant is unavailable right now."
        );
        setMessages((prev) => {
          const copy = prev.slice();
          if (copy[copy.length - 1]?.content === "") copy.pop();
          return copy;
        });
      } finally {
        abortRef.current = null;
      }
    },
    [isStreaming, messages, sendMessage]
  );

  const confirmRequest = useCallback(async () => {
    if (!pending) return;
    const reference = makeReference();
    const result = await submit(
      directiveToPayload(pending, reference, estimateDirectiveFare(pending))
    );

    if (!result.ok) {
      setNotice({ ok: false, text: result.error ?? "" });
      return;
    }

    setNotice({
      ok: true,
      text: `Thank you! Your request ${reference} has been sent. Our team will confirm the details with you shortly.`,
    });
    setPending(null);
  }, [pending, submit]);

  const handleBookingSuccess = useCallback((reference: string) => {
    setBookingRequest(null);
    setPending(null);
    setNotice({
      ok: true,
      text: `Thank you! Your booking request ${reference} has been sent. Our team will confirm the details with you shortly.`,
    });
  }, []);

  const estimate = pending ? estimateDirectiveFare(pending) : null;
  const rows = pending ? summaryRows(pending, estimate) : [];
  const showSuggestions = messages.length <= 1 && !isStreaming;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Chat with the ${SITE.name} assistant`}
          className="fixed bottom-5 right-5 z-[60] flex items-center gap-2 rounded-full bg-[#0E4D25] px-4 py-3.5 text-white shadow-floating transition-all hover:bg-[#083E1A] hover:shadow-glow"
        >
          <span className="relative flex h-6 w-6 items-center justify-center">
            <MessageCircle className="h-6 w-6" />
            <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#22C55E] ring-2 ring-[#0E4D25]" />
          </span>
          <span className="hidden text-sm font-bold sm:inline">Chat with us</span>
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={`${SITE.name} assistant`}
          className="fixed inset-x-0 bottom-0 z-[60] flex h-[85vh] flex-col overflow-hidden rounded-t-3xl border border-gray-100 bg-white shadow-floating sm:inset-x-auto sm:bottom-24 sm:right-6 sm:h-[600px] sm:w-[400px] sm:rounded-3xl"
        >
          <div className="flex items-center gap-3 bg-[#0E4D25] px-4 py-3.5 text-white">
            <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
              <Bot className="h-5 w-5" />
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#0E4D25] bg-[#22C55E]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold leading-tight">
                {ASSISTANT_NAME} · {SITE.name}
              </p>
              <p className="text-[11px] text-green-200">
                Virtual assistant · replies instantly
              </p>
            </div>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Continue on WhatsApp"
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Phone className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            ref={scrollRef}
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto bg-[#FAFDFB] px-4 py-4"
          >
            {messages.map((message, index) => (
              <div
                key={index}
                className={
                  message.role === "user"
                    ? "ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-[#146C36] px-3.5 py-2.5 text-sm text-white"
                    : "max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-tl-sm border border-gray-100 bg-white px-3.5 py-2.5 text-sm text-gray-800 shadow-sm"
                }
              >
                {message.content ||
                  (isStreaming && index === messages.length - 1 ? (
                    <span className="flex items-center gap-1 py-0.5">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-300 [animation-delay:-0.3s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-300 [animation-delay:-0.15s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-300" />
                    </span>
                  ) : (
                    ""
                  ))}
              </div>
            ))}

            {showSuggestions && (
              <>
                <div className="flex flex-wrap gap-2 pt-1">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => send(suggestion)}
                      className="flex items-center gap-1.5 rounded-full border border-[#CDE9D6] bg-white px-3 py-1.5 text-xs font-semibold text-[#146C36] transition-colors hover:bg-[#EAF9EE]"
                    >
                      <Sparkles className="h-3 w-3" />
                      {suggestion}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={openQuickBooking}
                  className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#CDE9D6] bg-white px-3 py-2.5 text-left transition-colors hover:bg-[#EAF9EE]"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#146C36]">
                    <Sparkles className="h-3.5 w-3.5" />
                    Quick booking form
                  </span>
                  <span className="text-[10px] text-gray-500">
                    Autocomplete · live fare
                  </span>
                </button>
              </>
            )}

            {pending && (
              <div className="rounded-2xl border border-[#CDE9D6] bg-white p-4 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-[#146C36]">
                  {pending.kind === "quote"
                    ? "Confirm your quote request"
                    : "Confirm your booking request"}
                </p>
                <dl className="mt-3 space-y-1.5">
                  {rows.map((row) => (
                    <div key={row.label} className="flex justify-between gap-4 text-sm">
                      <dt className="text-gray-500">{row.label}</dt>
                      <dd className="text-right font-semibold text-gray-900">{row.value}</dd>
                    </div>
                  ))}
                </dl>
                {estimate && (
                  <p className="mt-2 text-[11px] leading-snug text-gray-400">
                    {estimate.explanation} · estimate only, the final fare is confirmed by our team.
                  </p>
                )}
                <div className="mt-4 flex gap-2">
                  <Button
                    variant="success"
                    isLoading={isSubmitting}
                    loadingText="Sending..."
                    onClick={confirmRequest}
                    className="flex-1 py-2.5 text-xs"
                  >
                    Confirm &amp; send
                  </Button>
                  <button
                    type="button"
                    onClick={() => setPending(null)}
                    className="rounded-full border border-gray-200 px-4 text-xs font-bold text-gray-500 transition-colors hover:bg-gray-50"
                  >
                    Not yet
                  </button>
                </div>
              </div>
            )}

            {bookingRequest && (
              <ChatBookingCard
                key={bookingRequest.id}
                initialDraft={bookingRequest.draft}
                mode={bookingRequest.mode}
                onClose={() => setBookingRequest(null)}
                onSuccess={handleBookingSuccess}
              />
            )}

            {notice && (
              <div
                className={`rounded-2xl border px-4 py-3 text-sm ${
                  notice.ok
                    ? "border-[#CDE9D6] bg-[#EAF9EE] text-[#0E4D25]"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {notice.text}
                {!notice.ok && (
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 block font-bold underline"
                  >
                    Send it on WhatsApp instead
                  </a>
                )}
              </div>
            )}

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 block font-bold underline"
                >
                  Continue on WhatsApp
                </a>
              </div>
            )}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
            className="border-t border-gray-100 bg-white px-3 py-3"
          >
            {!bookingRequest && (
              <button
                type="button"
                onClick={openQuickBooking}
                className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-full border border-[#CDE9D6] bg-[#FAFDFB] px-3 py-2 text-[11px] font-semibold text-[#146C36] transition-colors hover:bg-[#EAF9EE]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Quick book with live fare
              </button>
            )}
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Ask about prices, routes or booking..."
                aria-label="Message"
                className="min-w-0 flex-1 rounded-full border border-gray-200 px-4 py-2.5 text-sm text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-[#146C36]"
              />
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0E4D25] text-white transition-colors hover:bg-[#083E1A] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isStreaming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="mt-2 text-center text-[10px] text-gray-400">
              AI assistant · fares are estimates · {SITE.phoneDisplay}
            </p>
          </form>
        </div>
      )}
    </>
  );
}
