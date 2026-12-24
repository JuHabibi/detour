import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/infrastructure/auth/auth";
import { radarSimilarities } from "@/infrastructure/db/radar-embeddings.repository";
import { listMyFavoriteEventIds, listMyRadarFavorites } from "./favorites";
import { listMyCarnetsState } from "./groups";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/infrastructure/auth/auth", () => ({
  auth: { api: { getSession: vi.fn() } },
}));
vi.mock("@/infrastructure/db/favorite.repository", () => ({
  listFavoriteEventIdsForUser: async () => ["a", "b", "c"],
}));
vi.mock("@/infrastructure/db/radar-embeddings.repository", () => ({
  radarSimilarities: vi.fn(async () => [
    { id: "x", nearest: [0.8, 0.7], coverage: 3 },
    { id: "y", nearest: [0.4, 0.3], coverage: 3 },
  ]),
}));
vi.mock("@/application/groups", () => ({
  listGroupSummariesForUser: async () => [],
  listEventGroupMembershipsForUser: async () => [],
}));

describe("Hydratation des données personnelles de la Home", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DETOUR_RADAR_EMBEDDINGS", "1");
  });

  it("renvoie uniquement les IDs et les correspondances du compte vérifié", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "user-2", email: "test@example.org", emailVerified: true },
    } as never);
    expect(await listMyRadarFavorites(["x"], ["y"])).toEqual({
      ok: true, eventIds: ["a", "b", "c"], radarMatches: [{ id: "x", replaces: "y" }],
    });
    expect(radarSimilarities).toHaveBeenCalledExactlyOnceWith("user-2", ["x", "y"], "text-embedding-3-small");
  });

  it("ne lit aucune préférence si le compte n'est pas vérifié", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "user-2", email: "test@example.org", emailVerified: false },
    } as never);
    expect(await listMyRadarFavorites(["x"], ["y"])).toEqual({ ok: false, reason: "unauthenticated" });
    expect(radarSimilarities).not.toHaveBeenCalled();
  });

  it("préserve les favoris si la réserve est invalide, désactivée ou indisponible", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "u", email: "u@example.org", emailVerified: true },
    } as never);
    const plain = { ok: true, eventIds: ["a", "b", "c"] };
    expect(await listMyRadarFavorites(Array(13).fill("x"), ["y"])).toEqual(plain);
    expect(radarSimilarities).not.toHaveBeenCalled();
    vi.mocked(radarSimilarities).mockRejectedValueOnce(new Error("offline"));
    expect(await listMyRadarFavorites(["x"], ["y"])).toEqual(plain);
    vi.stubEnv("DETOUR_RADAR_EMBEDDINGS", "0");
    expect(await listMyRadarFavorites(["x"], ["y"])).toEqual(plain);
    expect(radarSimilarities).toHaveBeenCalledTimes(1);
  });

  it.each([listMyFavoriteEventIds, () => listMyRadarFavorites(["x"], ["y"]), listMyCarnetsState])(
    "%s vérifie le compte en base sans renouveler le cookie qui relancerait le Radar",
    async (load) => {
      vi.mocked(auth.api.getSession).mockResolvedValue({
        user: { id: "user-1", email: "test@example.org", emailVerified: true },
      } as never);

      expect((await load()).ok).toBe(true);
      expect(auth.api.getSession).toHaveBeenCalledExactlyOnceWith({
        headers: expect.any(Headers),
        query: { disableCookieCache: true, disableRefresh: true },
      });
    },
  );
});
