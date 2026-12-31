const CHAT_HIDDEN_PREFIXES = ["/dispatch", "/corporate"] as const;

/**
 * Internal staff and corporate portal screens have their own workflows and
 * dense forms, so the floating customer chat launcher must not cover them.
 */
export function shouldShowChatWidget(pathname: string | null | undefined): boolean {
  if (!pathname) return true;
  return !CHAT_HIDDEN_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
