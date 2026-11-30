import { cancelUploadSession, verifyTicket } from "@/lib/community/chunked-upload";

export const dynamic = "force-dynamic";

/**
 * POST /api/community/upload/cancel   (header x-upload-ticket)
 * The member cancelled: the pieces already received are deleted from our server
 * and a transfer in progress stops.
 */
export async function POST(request: Request) {
  const ticket = verifyTicket(request.headers.get("x-upload-ticket"));
  if (!ticket) return Response.json({ ok: false, error: "TICKET" }, { status: 401 });
  await cancelUploadSession(ticket.id);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
