"use client";

import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { NotificationPayload, submitNotification } from "@/lib/notification";

interface SubmitResult {
  ok: boolean;
  error?: string;
}

const UNKNOWN_ERROR = "We couldn't send that right now. Please try again.";

/**
 * Encapsulates the "post a notification" concern so forms stay focused on
 * rendering and validation. React Query owns the pending/error state and the
 * hook maps failures into a result object forms can act on.
 */
export function useNotificationSubmit() {
  const { mutateAsync, isPending, error: mutationError } = useMutation({
    mutationFn: submitNotification,
  });

  const submit = useCallback(
    async (payload: NotificationPayload): Promise<SubmitResult> => {
      try {
        await mutateAsync(payload);
        return { ok: true };
      } catch (error) {
        const message =
          error instanceof Error && error.message ? error.message : UNKNOWN_ERROR;
        return { ok: false, error: message };
      }
    },
    [mutateAsync]
  );

  const error =
    mutationError instanceof Error && mutationError.message
      ? mutationError.message
      : "";

  return { submit, isSubmitting: isPending, error };
}
