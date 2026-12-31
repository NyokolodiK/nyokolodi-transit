"use client";

import { usePathname } from "next/navigation";
import ChatWidget from "@/components/chat/ChatWidget";
import { shouldShowChatWidget } from "@/lib/site-chrome";

export default function PublicChatWidget() {
  const pathname = usePathname();
  if (!shouldShowChatWidget(pathname)) return null;
  return <ChatWidget />;
}
