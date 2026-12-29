"use client";

import React, { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
import Alert from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import Field from "@/components/ui/Field";
import Input from "@/components/ui/Input";
import TextArea from "@/components/ui/TextArea";
import {
  MAX_REPLY_MESSAGE_LENGTH,
  MAX_REPLY_SUBJECT_LENGTH,
} from "@/lib/reply-limits";
import { SITE } from "@/lib/site";

interface BookingReplyFormProps {
  reference: string;
  token: string;
  defaultSubject: string;
  defaultMessage: string;
  customerEmail: string;
}

type Status = "idle" | "sending" | "sent" | "error";

export default function BookingReplyForm({
  reference,
  token,
  defaultSubject,
  defaultMessage,
  customerEmail,
}: BookingReplyFormProps) {
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState(defaultMessage);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    setError("");

    try {
      const response = await fetch("/api/bookings/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, token, subject, message }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
      };

      if (!response.ok || !data.ok) {
        throw new Error(data.message || "Could not send the reply.");
      }

      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Could not send the reply.");
    }
  }

  if (status === "sent") {
    return (
      <div className="bg-white border border-emerald-100 rounded-2xl p-6 shadow-card text-center">
        <div className="w-12 h-12 rounded-full bg-[#EAF7EE] text-[#146C36] flex items-center justify-center mx-auto mb-3">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-gray-900">Reply sent</h2>
        <p className="text-sm text-gray-600 mt-1">
          Your branded reply is on its way to {customerEmail}.
        </p>
        <Button
          type="button"
          variant="secondary"
          className="mt-5"
          onClick={() => {
            setStatus("idle");
            setError("");
          }}
        >
          Send another reply
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-gray-100 rounded-2xl p-5 sm:p-6 shadow-card space-y-4"
    >
      <div>
        <h2 className="text-lg font-black text-gray-900">Compose reply</h2>
        <p className="text-xs sm:text-sm text-gray-600 mt-1">
          This sends a branded Nyokolodi Transit email. Customer replies will
          come straight back to the bookings inbox.
        </p>
      </div>

      <Field label="Subject">
        <Input
          name="subject"
          type="text"
          value={subject}
          maxLength={MAX_REPLY_SUBJECT_LENGTH}
          onChange={(event) => setSubject(event.target.value)}
          required
        />
      </Field>

      <Field
        label="Message"
        hint={`${message.length}/${MAX_REPLY_MESSAGE_LENGTH} characters`}
      >
        <TextArea
          name="message"
          rows={10}
          value={message}
          maxLength={MAX_REPLY_MESSAGE_LENGTH}
          onChange={(event) => setMessage(event.target.value)}
          required
        />
      </Field>

      {status === "error" && error && <Alert>{error}</Alert>}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <Button
          type="submit"
          variant="primary"
          isLoading={status === "sending"}
          loadingText="Sending reply..."
          className="w-full sm:w-auto"
        >
          <Send className="w-4 h-4" />
          <span>Send reply</span>
        </Button>
        <p className="text-[11px] text-gray-500">
          Sent from {SITE.bookingsEmail} · Reply-to is the bookings inbox.
        </p>
      </div>
    </form>
  );
}
