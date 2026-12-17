import { Client, handle_file } from '@gradio/client';
import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 60;

function splitDataUrl(dataUrl: string): { mimeType: string; base64: string; blob: Blob } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data URL');
  }
  const mimeType = match[1];
  const base64 = match[2];
  const buffer = Buffer.from(base64, 'base64');
  return { mimeType, base64, blob: new Blob([buffer], { type: mimeType }) };
}

function extractCandidateUrls(data: unknown, rootUrl?: string): string[] {
  const urls: string[] = [];
  const resolveUrl = (raw: string) => {
    if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
      return raw;
    }
    if (rootUrl) {
      const base = rootUrl.replace(/\/$/, '');
      if (raw.startsWith('/')) return `${base}${raw}`;
      return `${base}/gradio_api/file=${raw}`;
    }
    return '';
  };

  const inspect = (val: unknown) => {
    if (!val) return;
    if (typeof val === 'string') {
      const resolved = resolveUrl(val);
      if (resolved) urls.push(resolved);
      return;
    }
    if (Array.isArray(val)) {
      val.forEach(inspect);
      return;
    }
    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      if (typeof obj.url === 'string') {
        const resolved = resolveUrl(obj.url);
        if (resolved) urls.push(resolved);
      } else if (typeof obj.path === 'string') {
        const resolved = resolveUrl(obj.path);
        if (resolved) urls.push(resolved);
      }
      if (obj.image) inspect(obj.image);
    }
  };

  inspect(data);
  return urls;
}

async function fetchAsDataUrl(
  candidates: string[],
  hfToken?: string
): Promise<string> {
  for (const url of candidates) {
    if (url.startsWith('data:image/')) return url;
    try {
      const headers: Record<string, string> = {};
      if (hfToken) headers.Authorization = `Bearer ${hfToken}`;
      const res = await fetch(url, { headers });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) continue;
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength < 1000) continue;
      const b64 = Buffer.from(arrayBuf).toString('base64');
      return `data:${contentType.split(';')[0]};base64,${b64}`;
    } catch {
      // Try next candidate
    }
  }
  throw new Error('Could not download generated image from the Try-On Space.');
}

async function runNanoBananaTryOn(params: {
  apiKey: string;
  personImageDataUrl: string;
  garments: Array<{ label: string; description: string; imageDataUrl: string }>;
}): Promise<string> {
  const { apiKey, personImageDataUrl, garments } = params;
  const person = splitDataUrl(personImageDataUrl);

  const hasBag = garments.some((g) => /bag|purse|tote|clutch|crossbody/i.test(`${g.label} ${g.description}`));
  const hasShoes = garments.some((g) => /shoe|boot|heel|loafer|flat|sneaker|footwear/i.test(`${g.label} ${g.description}`));
  const hasJewelry = garments.some((g) => /jewel|earring|necklace|ring|bracelet|pearl/i.test(`${g.label} ${g.description}`));

  const accessoryGuidance = [
    hasBag
      ? '- Since a bag/purse is included, naturally adjust her arm, hand, or shoulder pose slightly (e.g., holding the bag cleanly in her hand or wearing it naturally on her shoulder/crossbody) so the bag is clearly visible.'
      : '',
    hasShoes
      ? '- Since footwear is included, use a natural head-to-toe full-body mirror framing so the shoes on her feet are clearly visible.'
      : '',
    hasJewelry
      ? '- Since jewelry/accessories are included, render the earrings, necklace, or finishing piece clearly and proportionately.'
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<Record<string, unknown>> = [
    {
      text: `Create a photorealistic virtual try-on photograph.
Keep the EXACT same person (face, hair, skin tone, body proportions) and the same room/lighting aesthetic from Image 1.
Dress this person realistically in ALL of the following wardrobe pieces shown in the subsequent reference images:
${garments.map((g, i) => `- Image ${i + 2} (${g.label}): ${g.description}`).join('\n')}
${accessoryGuidance}
Preserve fabric texture, silhouette, natural draping, and realistic lighting. Output one single high-resolution photograph.`,
    },
    { inline_data: { mime_type: person.mimeType, data: person.base64 } },
  ];

  for (const g of garments) {
    if (!g.imageDataUrl.startsWith('data:image/')) continue;
    const parsed = splitDataUrl(g.imageDataUrl);
    parts.push({ inline_data: { mime_type: parsed.mimeType, data: parsed.base64 } });
  }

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
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['IMAGE', 'TEXT'],
          },
        }),
      }
    );

    if (!res.ok) {
      lastStatus = res.status;
      lastMsg = await res.text();
      continue;
    }

    const data = await res.json();
    const respParts = data?.candidates?.[0]?.content?.parts;
    if (Array.isArray(respParts)) {
      for (const p of respParts) {
        const inline = p?.inlineData || p?.inline_data;
        if (inline?.data) {
          const mime = inline.mimeType || inline.mime_type || 'image/png';
          return `data:${mime};base64,${inline.data}`;
        }
      }
    }
  }

  if (lastStatus === 429) {
    throw new Error(
      'Nano Banana API quota is 0 on free keys without Google AI Pro developer credits claimed in Google AI Studio. Claim your AI Pro credits in AI Studio -> Billing, or switch to FASHN VTON 1.5 (100% Free).'
    );
  }
  throw new Error(`Nano Banana unavailable (${lastStatus}): ${lastMsg.slice(0, 140)}`);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const personImageDataUrl = String(body?.personImageDataUrl ?? '');
    const garmentImageDataUrl = String(body?.garmentImageDataUrl ?? '');
    const garmentDescription = String(body?.garmentDescription ?? 'stylish garment');
    const garmentCategory = String(body?.garmentCategory ?? 'tops');
    const spaceChoice = String(body?.space ?? 'fashn-ai/fashn-vton-1.5');
    const garments = Array.isArray(body?.garments) ? body.garments : [];
    const hfToken =
      String(body?.hfTokenOverride ?? '').trim() ||
      process.env.HF_TOKEN?.trim() ||
      undefined;
    const geminiKey =
      String(body?.geminiApiKeyOverride ?? '').trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      '';

    if (!personImageDataUrl.startsWith('data:image/')) {
      return NextResponse.json(
        { error: 'Please upload a personal reference photo first.' },
        { status: 400 }
      );
    }

    if (spaceChoice === 'gemini-nano-banana') {
      if (!geminiKey) {
        return NextResponse.json(
          { error: 'Add a Gemini API key first, or use FASHN VTON 1.5 (Free).' },
          { status: 400 }
        );
      }
      const list =
        garments.length > 0
          ? garments
          : [
              {
                label: garmentCategory,
                description: garmentDescription,
                imageDataUrl: garmentImageDataUrl,
              },
            ];
      const imgUrl = await runNanoBananaTryOn({
        apiKey: geminiKey,
        personImageDataUrl,
        garments: list,
      });
      return NextResponse.json({ imageUrl: imgUrl, space: spaceChoice });
    }

    if (!garmentImageDataUrl.startsWith('data:image/')) {
      return NextResponse.json(
        { error: 'Please select a valid garment photo.' },
        { status: 400 }
      );
    }

    const personBlob = splitDataUrl(personImageDataUrl).blob;
    const garmentBlob = splitDataUrl(garmentImageDataUrl).blob;

    const connectOptions = hfToken
      ? { token: hfToken as `hf_${string}` }
      : undefined;

    let resultData: unknown;
    let spaceRoot: string | undefined;

    const fashnCategory =
      garmentCategory === 'dresses'
        ? 'one-pieces'
        : garmentCategory === 'bottoms'
          ? 'bottoms'
          : 'tops';

    const leffaGarmentType =
      garmentCategory === 'dresses'
        ? 'dresses'
        : garmentCategory === 'bottoms'
          ? 'lower_body'
          : 'upper_body';
    const leffaModelType =
      garmentCategory === 'dresses' || garmentCategory === 'bottoms'
        ? 'dress_code'
        : 'viton_hd';
    const catType =
      garmentCategory === 'dresses'
        ? 'overall'
        : garmentCategory === 'bottoms'
          ? 'lower'
          : 'upper';

    if (spaceChoice === 'fashn-ai/fashn-vton-1.5') {
      const client = await Client.connect('fashn-ai/fashn-vton-1.5', connectOptions);
      spaceRoot = client.config?.root;
      const result = await client.predict('/try_on', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        fashnCategory,
        'flat-lay',
        22,
        1.5,
        42,
        true,
      ]);
      resultData = result.data;
    } else if (spaceChoice === 'franciszzj/Leffa') {
      const client = await Client.connect('franciszzj/Leffa', connectOptions);
      spaceRoot = client.config?.root;
      const result = await client.predict('/leffa_predict_vt', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        false,
        20,
        2.5,
        42,
        leffaModelType,
        leffaGarmentType,
        false,
      ]);
      resultData = result.data;
    } else if (spaceChoice === 'Kwai-Kolors/Kolors-Virtual-Try-On') {
      const client = await Client.connect(
        'Kwai-Kolors/Kolors-Virtual-Try-On',
        connectOptions
      );
      spaceRoot = client.config?.root;
      const result = await client.predict('/tryon', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        0,
        true,
      ]);
      resultData = result.data;
    } else if (spaceChoice === 'zhengchong/CatVTON') {
      const client = await Client.connect('zhengchong/CatVTON', connectOptions);
      spaceRoot = client.config?.root;
      const result = await client.predict('/submit_function', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        catType,
        32,
        2.5,
        42,
      ]);
      resultData = result.data;
    } else {
      const client = await Client.connect('yisol/IDM-VTON', connectOptions);
      spaceRoot = client.config?.root;
      const result = await client.predict('/tryon', [
        { background: handle_file(personBlob), layers: [], composite: null },
        handle_file(garmentBlob),
        garmentDescription,
        true,
        false,
        20,
        42,
      ]);
      resultData = result.data;
    }

    const candidates = extractCandidateUrls(resultData, spaceRoot);
    if (candidates.length === 0) {
      throw new Error('Virtual Try-On Space returned no image.');
    }

    const dataUrl = await fetchAsDataUrl(candidates, hfToken);
    return NextResponse.json({ imageUrl: dataUrl, space: spaceChoice });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Virtual Try-On Space unavailable';
    return NextResponse.json(
      {
        error: message,
      },
      { status: 503 }
    );
  }
}
