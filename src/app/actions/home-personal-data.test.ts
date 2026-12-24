import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/infrastructure/auth/auth";
import { listMyFavoriteEventIds } from "./favorites";
import { listMyCarnetsState } from "./groups";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/infrastructure/auth/auth", () => ({
  auth: { api: { getSession: vi.fn() } },
}));
vi.mock("@/infrastructure/db/favorite.repository", () => ({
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

  it.each([listMyFavoriteEventIds, listMyCarnetsState])(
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
