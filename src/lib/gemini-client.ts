export const FREE_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
] as const;

export async function generateGeminiJson(params: {
  apiKey: string;
  systemInstruction?: string;
  parts: Array<Record<string, unknown>>;
  temperature?: number;
}): Promise<{ model: string; json: unknown }> {
  const { apiKey, systemInstruction, parts, temperature = 0.4 } = params;

  let lastError = 'Gemini API unavailable';

  for (const model of FREE_GEMINI_MODELS) {
    try {
      const payload: Record<string, unknown> = {
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature,
          responseMimeType: 'application/json',
        },
      };

      if (systemInstruction) {
        payload.system_instruction = { parts: [{ text: systemInstruction }] };
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        lastError = `${model} (${res.status}): ${errText.slice(0, 120)}`;
        continue;
      }

      const data = await res.json();
      const rawText = String(data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '');
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      if (!cleaned) {
        lastError = `${model} returned empty output`;
        continue;
      }

      return { model, json: JSON.parse(cleaned) };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  throw new Error(lastError);
}
