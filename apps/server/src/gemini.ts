export type Content = { role: string; parts: any[] };
export type Llm = (req: { systemInstruction: unknown; contents: Content[]; tools: unknown[] }) => Promise<Content>;

export const usage = { input: 0, output: 0 };

export const gemini: Llm = async (req) => {
  const key = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL;
  if (!key || !model) throw new Error("Gemini is not configured");
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(req), signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const body = (await res.json()) as any;
  usage.input += body.usageMetadata?.promptTokenCount ?? 0;
  usage.output += (body.usageMetadata?.candidatesTokenCount ?? 0) + (body.usageMetadata?.thoughtsTokenCount ?? 0);
  const content = body.candidates?.[0]?.content;
  if (!content?.parts?.length) throw new Error("Gemini returned no content");
  return content; // parts go back unchanged, keeping thought signatures
};
