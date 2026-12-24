import { parseWhatsAppClickEvent } from "@/lib/whatsapp-clicks";

export async function POST(request: Request) {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return new Response(null, { status: 415 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 512) {
    return new Response(null, { status: 413 });
  }

  const rawBody = await request.text();
  if (rawBody.length > 512) {
    return new Response(null, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response(null, { status: 400 });
  }

  const event = parseWhatsAppClickEvent(payload);
  if (!event) {
    return new Response(null, { status: 400 });
  }

  console.info(JSON.stringify({ event: "whatsapp_click", ...event }));
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
