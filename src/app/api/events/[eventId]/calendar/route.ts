import { getAccountAuthState } from "@/app/_server/get-account-auth-state";
import { normalizeEventIdParam } from "@/lib/event-public-path";
import { getEventCalendarForId } from "@/application/calendar/get-event-calendar";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const privateHeaders = { "Cache-Control": "private, no-store" };

/** Export réservé aux comptes vérifiés, pour une séance ou la série complète. */
export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const auth = await getAccountAuthState();
  if (auth.status !== "authenticated") {
    return new Response("Unauthorized", { status: 401, headers: privateHeaders });
  }

  const { eventId: rawId } = await context.params;
  const eventId = normalizeEventIdParam(rawId);
  if (!eventId) {
    return new Response("Not Found", { status: 404, headers: privateHeaders });
  }

  const sessions = new URL(request.url).searchParams.getAll("session");
  const session = sessions[0];
  if (
    sessions.length > 1 ||
    (session !== undefined && !/^-?\d{1,16}\.-?\d{1,16}\.[01]$/.test(session))
  ) {
    return new Response("Séance invalide.", { status: 400, headers: privateHeaders });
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
        { status: 404, headers: privateHeaders },
      );
    }

    const asciiName = payload.filename.replace(/[^\x20-\x7E]/g, "_");
    return new Response(payload.ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${asciiName}"`,
        ...privateHeaders,
      },
    });
  } catch (error) {
    console.error("[detour:calendar] GET failed", error);
    return new Response("Internal Server Error", { status: 500, headers: privateHeaders });
  }
}
