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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const personImageDataUrl = String(body?.personImageDataUrl ?? '');
    const garmentImageDataUrl = String(body?.garmentImageDataUrl ?? '');
    const garmentDescription = String(body?.garmentDescription ?? 'stylish garment');
    const garmentCategory = String(body?.garmentCategory ?? 'tops');
    const spaceChoice = String(body?.space ?? 'yisol/IDM-VTON');
    const hfToken =
      String(body?.hfTokenOverride ?? '').trim() ||
      process.env.HF_TOKEN?.trim() ||
      undefined;

    if (
      !personImageDataUrl.startsWith('data:image/') ||
      !garmentImageDataUrl.startsWith('data:image/')
    ) {
      return NextResponse.json(
        { error: 'Please upload a personal reference photo and select a garment photo.' },
        { status: 400 }
      );
    }

    const personBlob = dataUrlToBlob(personImageDataUrl);
    const garmentBlob = dataUrlToBlob(garmentImageDataUrl);

    const connectOptions = hfToken
      ? { token: hfToken as `hf_${string}` }
      : undefined;

    let resultData: unknown;
    let spaceRoot: string | undefined;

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

    if (spaceChoice === 'franciszzj/Leffa') {
      const client = await Client.connect('franciszzj/Leffa', connectOptions);
      spaceRoot = client.config?.root;
      const result = await client.predict('/leffa_predict_vt', [
        handle_file(personBlob),
        handle_file(garmentBlob),
        false,
        30,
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
        50,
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
        30,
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
        error: `Free public Try-On queue is currently busy or sleeping (${message}). Try switching to Leffa / CatVTON below, or enjoy the Instant Lookbook.`,
      },
      { status: 503 }
    );
  }
}
