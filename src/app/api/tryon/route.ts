import { Client, handle_file } from '@gradio/client';
import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 60;

function dataUrlToBlob(dataUrl: string): Blob {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data URL');
  }
  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  return new Blob([buffer], { type: mime });
}

function extractImageUrlFromGradioResult(data: unknown): string | null {
  if (!Array.isArray(data)) return null;
  for (const entry of data) {
    if (typeof entry === 'string' && (entry.startsWith('http') || entry.startsWith('data:'))) {
      return entry;
    }
    if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      if (typeof obj.url === 'string') return obj.url;
      if (typeof obj.path === 'string' && obj.path.startsWith('http')) return obj.path;
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const personImageDataUrl = String(body?.personImageDataUrl ?? '');
    const garmentImageDataUrl = String(body?.garmentImageDataUrl ?? '');
    const garmentDescription = String(body?.garmentDescription ?? 'stylish garment');
    const spaceChoice = String(body?.space ?? 'yisol/IDM-VTON');
    const hfToken =
      String(body?.hfTokenOverride ?? '').trim() ||
      process.env.HF_TOKEN?.trim() ||
      undefined;

    if (!personImageDataUrl.startsWith('data:image/') || !garmentImageDataUrl.startsWith('data:image/')) {
      return NextResponse.json(
        { error: 'Please upload a personal reference photo and select a real garment photo (not an SVG icon).' },
        { status: 400 }
      );
    }

    const personBlob = dataUrlToBlob(personImageDataUrl);
    const garmentBlob = dataUrlToBlob(garmentImageDataUrl);

    const connectOptions = hfToken
      ? { token: hfToken as `hf_${string}` }
      : undefined;

    if (spaceChoice === 'franciszzj/Leffa') {
      const client = await Client.connect('franciszzj/Leffa', connectOptions);
      const result = await client.predict('/leffa_predict_vt', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        false,
        30,
        2.5,
        42,
        'upper_body',
        'viton_hd',
      ]);
      const url = extractImageUrlFromGradioResult(result.data);
      if (!url) throw new Error('Leffa Space did not return an image.');
      return NextResponse.json({ imageUrl: url, space: spaceChoice });
    }

    if (spaceChoice === 'Kwai-Kolors/Kolors-Virtual-Try-On') {
      const client = await Client.connect('Kwai-Kolors/Kolors-Virtual-Try-On', connectOptions);
      const result = await client.predict('/tryon', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        0,
        true,
      ]);
      const url = extractImageUrlFromGradioResult(result.data);
      if (!url) throw new Error('Kolors Space did not return an image.');
      return NextResponse.json({ imageUrl: url, space: spaceChoice });
    }

    if (spaceChoice === 'zhengchong/CatVTON') {
      const client = await Client.connect('zhengchong/CatVTON', connectOptions);
      const result = await client.predict('/submit_function', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        'upper',
        50,
        2.5,
        42,
      ]);
      const url = extractImageUrlFromGradioResult(result.data);
      if (!url) throw new Error('CatVTON Space did not return an image.');
      return NextResponse.json({ imageUrl: url, space: spaceChoice });
    }

    // Default: yisol/IDM-VTON
    const client = await Client.connect('yisol/IDM-VTON', connectOptions);
    const result = await client.predict('/tryon', [
      { background: handle_file(personBlob), layers: [], composite: null },
      handle_file(garmentBlob),
      garmentDescription,
      true,
      false,
      30,
      42,
    ]);

    const url = extractImageUrlFromGradioResult(result.data);
    if (!url) {
      throw new Error('Virtual Try-On Space returned no image.');
    }

    return NextResponse.json({ imageUrl: url, space: spaceChoice });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Virtual Try-On Space unavailable';
    return NextResponse.json(
      {
        error: `Free public Try-On queue is currently busy or sleeping (${message}). Your Instant Editorial Lookbook below is always ready, or try switching the Try-On engine in Settings.`,
      },
      { status: 503 }
    );
  }
}
