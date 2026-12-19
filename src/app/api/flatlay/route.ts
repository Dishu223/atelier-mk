import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const imageDataUrl = String(body?.imageDataUrl ?? '');
    const garmentName = String(body?.garmentName ?? 'garment').slice(0, 80);
    const apiKey =
      String(body?.apiKeyOverride ?? '').trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      '';

    if (!imageDataUrl.startsWith('data:image/')) {
      return NextResponse.json({ error: 'Valid image data URL required.' }, { status: 400 });
    }

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'Flat-Lay Studio uses Gemini Image (Nano Banana). Add your Gemini key or use the free auto-crop cutout.',
        },
        { status: 400 }
      );
    }

    const match = imageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ error: 'Unsupported image encoding.' }, { status: 400 });
    }
    if (match[2].length > 8_000_000) {
      return NextResponse.json({ error: 'Image payload too large.' }, { status: 413 });
    }

    const mimeType = match[1];
    const base64Data = match[2];

    const prompt = `Extract ONLY the "${garmentName}" from this photo and render it as a crisp, studio-quality e-commerce flat-lay product photograph laying completely flat on a clean solid pure white (#FFFFFF) seamless background.
CRITICAL RULES:
- Remove ALL people, faces, skin, hands, arms, legs, hangers, and room background completely.
- Show ONLY the garment laid flat, neatly smoothed, centered, front-facing, fully visible from collar/top edge to hem and sleeve tips.
- Preserve the EXACT colors, stripes, patterns, knit/fabric texture, logo, collar shape, and proportions of the original item.
- Soft even studio daylight, no harsh shadows, minimalist boutique lookbook aesthetic.`;

    const imageModels = [
      'gemini-3.1-flash-image',
      'gemini-3.1-flash-image-preview',
      'gemini-2.5-flash-image',
    ];

    let lastStatus = 500;
    let lastMsg = '';

    for (const model of imageModels) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: mimeType, data: base64Data } },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ['IMAGE', 'TEXT'],
            },
          }),
          signal: AbortSignal.timeout(45000),
        }
      );

      if (!res.ok) {
        lastStatus = res.status;
        lastMsg = await res.text();
        continue;
      }

      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        for (const p of parts) {
          const inline = p?.inlineData ?? p?.inline_data;
          const b64 = inline?.data;
          const m = inline?.mimeType ?? inline?.mime_type ?? 'image/png';
          if (typeof b64 === 'string' && b64.length > 500) {
            return NextResponse.json({
              model,
              imageDataUrl: `data:${m};base64,${b64}`,
            });
          }
        }
      }
      lastMsg = `${model} returned no image.`;
    }

    return NextResponse.json(
      {
        error:
          lastStatus === 429
            ? 'Gemini Image (Nano Banana) quota is currently limited on this key. The free garment auto-crop cutout is already active!'
            : `Flat-Lay Studio unavailable (${lastStatus}): ${lastMsg.slice(0, 140)}`,
      },
      { status: lastStatus === 429 ? 429 : 502 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Flat-Lay generation error' },
      { status: 500 }
    );
  }
}
