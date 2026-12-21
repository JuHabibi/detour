import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventItem } from "@/data/types";
import { DetourSection } from "@/features/home/components/radar/DetourSection";
import { recordRadarSelection } from "@/infrastructure/db/radar-history.repository";
import { GET } from "./route";

vi.mock("@/infrastructure/db/radar-history.repository", () => ({
  recordRadarSelection: vi.fn(),
}));

const write = vi.mocked(recordRadarSelection);
const fetchHome = vi.fn();

function get(token = "secret") {
  return GET(new Request("https://preview.example/api/cron/radar-history", {
    headers: { authorization: `Bearer ${token}` },
  }));
}

function render(ids: string[]) {
  const events = ids.map((id): EventItem => ({
    id, title: "Concert", category: "Spectacle", genre: "Concert",
    venue: null, city: null, date: "2027-05-01", dateLabel: "1er mai",
  }));
  return renderToStaticMarkup(
    <DetourSection events={events} favorites={new Set()} onToggleFavorite={() => {}} />,
  );
}

function home(html: string, status = 200) {
  fetchHome.mockResolvedValueOnce(new Response(html, {
    status, headers: { "content-type": "text/html; charset=utf-8" },
  }));
}

describe("GET /api/cron/radar-history", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "secret");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubGlobal("fetch", fetchHome);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("refuse avant tout accès réseau ou DB hors production ou sans le bon secret", async () => {
    expect((await get("bad")).status).toBe(401);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await get()).status).toBe(403);
    expect(fetchHome).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("relève la tête et le carrousel dans l'ordre SSR sans transmettre le secret", async () => {
    const ids = ["openagenda:3", "source:l'été & \"arts\"/10%", "openagenda:1"];
    home(render(ids));
    write.mockResolvedValueOnce(true);
    expect(await (await get()).json()).toEqual({ status: "recorded", count: 3 });
    expect(fetchHome).toHaveBeenCalledTimes(1);
    expect(fetchHome.mock.calls[0][0]).toBe("https://detour.website");
    expect(fetchHome.mock.calls[0][1].headers).toBeUndefined();
    expect(write).toHaveBeenCalledWith(ids, expect.any(Date));
  });

  it("signale une relance sans annoncer la nouvelle sélection comme publiée en base", async () => {
    home(render(["a"]));
    write.mockResolvedValueOnce(false);
    expect(await (await get()).json()).toEqual({ status: "already_recorded" });
  });

  it("laisse le jour disponible en cas de réponse vide, ambiguë, invalide ou en erreur", async () => {
    const valid = render(["a"]);
    for (const html of [render([]), valid + valid, render([" "]), render(["a", "a"]),
      '<section data-radar-ids="%"></section>']) {
      home(html);
      expect((await get()).status).toBe(503);
    }
    home(valid, 503);
    expect((await get()).status).toBe(503);
    fetchHome.mockRejectedValueOnce(new Error("timeout"));
    expect((await get()).status).toBe(503);
    expect(write).not.toHaveBeenCalled();
  });

  it("ne divulgue pas les détails d'une panne SQL", async () => {
    home(render(["a"]));
    write.mockRejectedValueOnce(new Error("DATABASE_URL"));
    const res = await get();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "radar_history_write_failed" });
  });
});
