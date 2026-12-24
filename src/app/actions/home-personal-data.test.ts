import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/infrastructure/auth/auth";
import { listRadarFavoritesForUser } from "@/infrastructure/db/favorite.repository";
import { listMyFavoriteEventIds, listMyRadarFavorites } from "./favorites";
import { listMyCarnetsState } from "./groups";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/infrastructure/auth/auth", () => ({
  auth: { api: { getSession: vi.fn() } },
}));
vi.mock("@/infrastructure/db/favorite.repository", () => ({
  listRadarFavoritesForUser: vi.fn(async () => [
    { id: "a", category: "Musique" },
    { id: "b", category: "Musique" },
    { id: "c", category: "Musique" },
    { id: "d", category: "Visite" },
  ]),
  listFavoriteEventIdsForUser: async () => ["event-1"],
}));
vi.mock("@/application/groups", () => ({
  listGroupSummariesForUser: async () => [],
  listEventGroupMembershipsForUser: async () => [],
}));

describe("Hydratation des données personnelles de la Home", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renvoie uniquement les IDs et la catégorie majoritaire du compte vérifié", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "user-2", email: "test@example.org", emailVerified: true },
    } as never);
    expect(await listMyRadarFavorites()).toEqual({
      ok: true, eventIds: ["a", "b", "c", "d"], preferredCategory: "Musique",
    });
    expect(listRadarFavoritesForUser).toHaveBeenCalledExactlyOnceWith("user-2");
  });

  it("ne lit aucune préférence si le compte n'est pas vérifié", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "user-2", email: "test@example.org", emailVerified: false },
    } as never);
    expect(await listMyRadarFavorites()).toEqual({ ok: false, reason: "unauthenticated" });
    expect(listRadarFavoritesForUser).not.toHaveBeenCalled();
  });

  it.each([listMyFavoriteEventIds, listMyRadarFavorites, listMyCarnetsState])(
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
