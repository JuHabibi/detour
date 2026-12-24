import "server-only";

export const RADAR_MODEL = "text-embedding-3-small";
const DIMENSIONS = 512;

export async function embedRadarTexts(inputs: string[]): Promise<number[][]> {
  const key = process.env.DETOUR_AI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("Missing embeddings API key");
  const base = process.env.DETOUR_AI_BASE_URL?.trim() || "https://api.openai.com/v1";
  const response = await fetch(base.replace(/\/+$/, "") + "/embeddings", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ model: RADAR_MODEL, input: inputs, dimensions: DIMENSIONS, encoding_format: "float" }),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Embeddings HTTP " + response.status);
  const { model, data } = await response.json();
  if (model !== RADAR_MODEL || !Array.isArray(data) || data.length !== inputs.length) {
    throw new Error("Invalid embeddings batch");
  }
  return data.sort((a, b) => a.index - b.index).map(({ index, embedding }, i) => {
    if (i !== index || !Array.isArray(embedding) || embedding.length !== DIMENSIONS ||
        !embedding.every(Number.isFinite) || !embedding.some(Boolean)) {
      throw new Error("Invalid embedding");
    }
    return embedding;
  });
}
