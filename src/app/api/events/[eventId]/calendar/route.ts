import { normalizeEventIdParam } from "@/lib/event-public-path";
import { getEventCalendarForId } from "@/application/calendar/get-event-calendar";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

/**
 * GET public — téléchargement .ics pour un événement Détour.
 * Auth non requise. La séance facultative doit exister en base.
 */
export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { eventId: rawId } = await context.params;
  const eventId = normalizeEventIdParam(rawId);
  if (!eventId) {
    return new Response("Not Found", { status: 404 });
  }

  const sessions = new URL(request.url).searchParams.getAll("session");
  const session = sessions[0];
  if (
    sessions.length > 1 ||
    (session !== undefined && !/^-?\d{1,16}\.-?\d{1,16}\.[01]$/.test(session))
  ) {
    return new Response("Séance invalide.", { status: 400 });
  }

  try {
    const payload = session
      ? await getEventCalendarForId(eventId, { session })
      : await getEventCalendarForId(eventId);
    if (!payload) {
      return new Response(
        session
          ? "Cette séance est indisponible. Actualisez la fiche pour choisir une autre date."
          : "Not Found",
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const asciiName = payload.filename.replace(/[^\x20-\x7E]/g, "_");
    return new Response(payload.ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${asciiName}"`,
        "Cache-Control": session ? "no-store" : "public, max-age=300",
      },
    });
  } catch (error) {
    console.error("[detour:calendar] GET failed", error);
    return new Response("Internal Server Error", { status: 500 });
  }
}
