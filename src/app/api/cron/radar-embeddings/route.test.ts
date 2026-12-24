import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pendingRadarInputs, storeRadarVectors } from "@/infrastructure/db/radar-embeddings.repository";
import { GET } from "./route";

vi.mock("@/infrastructure/db/radar-embeddings.repository", () => ({
  pendingRadarInputs: vi.fn(),
  storeRadarVectors: vi.fn(),
}));

const fetchEmbeddings = vi.fn();
const inputs = [{ id: "private-db-id", input: "Fiche publique" }, { id: "b", input: "Concert" }];
const model = "text-embedding-3-small";
function run(token = "secret") {
  return GET(new Request("https://example.org/api/cron/radar-embeddings", {
    headers: { authorization: "Bearer " + token },
  }));
}

describe("Indexation du catalogue", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "secret");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("DETOUR_AI_MODE", "auto");
    vi.stubEnv("DETOUR_AI_API_KEY", "fake");
    vi.stubEnv("DETOUR_AI_BASE_URL", "https://api.example.org/v1/");
    vi.stubEnv("DETOUR_RADAR_EMBEDDINGS", "1");
    vi.stubGlobal("fetch", fetchEmbeddings);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("refuse avant toute lecture sans autorisation ou sans activation explicite en production", async () => {
    expect((await run("bad")).status).toBe(401);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await run()).status).toBe(403);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("DETOUR_RADAR_EMBEDDINGS", undefined);
    expect(await (await run()).json()).toEqual({ status: "disabled" });
    expect(pendingRadarInputs).not.toHaveBeenCalled();
    expect(fetchEmbeddings).not.toHaveBeenCalled();
  });

  it("envoie les textes seuls, remet les réponses en ordre et ignore le catalogue à jour", async () => {
    vi.mocked(pendingRadarInputs).mockResolvedValueOnce(inputs).mockResolvedValueOnce([]);
    vi.mocked(storeRadarVectors).mockResolvedValue(2);
    const a = Array(512).fill(1);
    const b = Array(512).fill(2);
    fetchEmbeddings.mockResolvedValueOnce(Response.json({ model, data: [
      { index: 1, embedding: b }, { index: 0, embedding: a },
    ] }));
    expect(await (await run()).json()).toEqual({ status: "ok", indexed: 2, more: false });
    expect(await (await run()).json()).toEqual({ status: "ok", indexed: 0, more: false });
    expect(fetchEmbeddings).toHaveBeenCalledTimes(1);
    const [url, options] = fetchEmbeddings.mock.calls[0];
    expect(url).toBe("https://api.example.org/v1/embeddings");
    expect(JSON.parse(options.body)).toEqual({
      model, dimensions: 512, input: inputs.map(i => i.input), encoding_format: "float",
    });
    expect(storeRadarVectors).toHaveBeenCalledWith(model, inputs, [a, b]);
  });

  it("ne stocke aucun lot incomplet, invalide ou refusé", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(pendingRadarInputs).mockResolvedValue(inputs);
    for (const response of [
      Response.json({ model, data: [] }),
      Response.json({ model, data: [{ index: 0, embedding: [1] }, { index: 1, embedding: [] }] }),
      new Response("private", { status: 403 }),
    ]) {
      fetchEmbeddings.mockResolvedValueOnce(response);
      const result = await run();
      expect(result.status).toBe(503);
      expect(await result.json()).toEqual({ error: "radar_embeddings_failed", indexed: 0 });
    }
    expect(storeRadarVectors).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
