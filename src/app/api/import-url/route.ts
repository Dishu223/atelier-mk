import { NextRequest, NextResponse } from 'next/server';
import { generateGeminiJson } from '@/lib/gemini-client';

export const maxDuration = 30;

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !h ||
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h.startsWith('::ffff:127.') ||
    h.startsWith('::ffff:10.') ||
    h.startsWith('::ffff:192.168.') ||
    h.startsWith('::ffff:169.254.') ||
    h.startsWith('fc') ||
    h.startsWith('fd') ||
    h.startsWith('fe80:') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.startsWith('10.') ||
    h.startsWith('127.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  ) {
    return true;
  }
  return false;
}

function assertSafeExternalUrl(raw: string): URL {
  const parsed = new URL(raw);
  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    isPrivateOrBlockedHost(parsed.hostname)
  ) {
    throw new Error('Blocked or unsupported URL host.');
  }
  return parsed;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function extractMetaTag(html: string, attrName: string, attrVal: string): string {
  const patterns = [
    new RegExp(
      `<meta[^>]+${attrName}=["']${attrVal}["'][^>]+content=["']([^"']+)["']`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrVal}["']`,
      'i'
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtmlEntities(m[1]);
  }
  return '';
}

function extractJsonLdProduct(html: string): Record<string, unknown> | null {
  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const match of scripts) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.['@graph'])
          ? parsed['@graph']
          : [parsed];
      for (const node of list) {
        if (
          node &&
          typeof node === 'object' &&
          String((node as Record<string, unknown>)['@type'] ?? '')
            .toLowerCase()
            .includes('product')
        ) {
          return node as Record<string, unknown>;
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

function resolveAbsoluteUrl(candidate: string, base: string): string {
  if (!candidate) return '';
  try {
    return new URL(candidate, base).toString();
  } catch {
    return '';
  }
}

async function fetchImageAsDataUrl(imageUrl: string, referer?: string): Promise<{
  dataUrl: string;
  mimeType: string;
  base64: string;
}> {
  const safeImgUrl = assertSafeExternalUrl(imageUrl).toString();
  const res = await fetch(safeImgUrl, {
    redirect: 'manual',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
      ...(referer ? { Referer: referer } : {}),
    },
    signal: AbortSignal.timeout(12000),
  });

  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get('location');
    if (!loc) throw new Error('Image redirect missing target.');
    const nextUrl = assertSafeExternalUrl(new URL(loc, safeImgUrl).toString()).toString();
    const redirected = await fetch(nextUrl, {
      redirect: 'error',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!redirected.ok) throw new Error(`Image host returned HTTP ${redirected.status}`);
    const ct = (redirected.headers.get('content-type') || '').split(';')[0].trim();
    if (!ct.startsWith('image/')) throw new Error('Redirected URL did not return an image');
    const rBuf = await redirected.arrayBuffer();
    if (rBuf.byteLength > 6 * 1024 * 1024) throw new Error('Image is too large (>6MB)');
    const rB64 = Buffer.from(rBuf).toString('base64');
    return { dataUrl: `data:${ct};base64,${rB64}`, mimeType: ct, base64: rB64 };
  }

  if (!res.ok) {
    throw new Error(`Image host returned HTTP ${res.status}`);
  }

  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (!contentType.startsWith('image/')) {
    throw new Error('URL did not return a valid image');
  }

  const buf = await res.arrayBuffer();
  if (buf.byteLength > 6 * 1024 * 1024) {
    throw new Error('Image is too large (>6MB)');
  }

  const base64 = Buffer.from(buf).toString('base64');
  return {
    dataUrl: `data:${contentType};base64,${base64}`,
    mimeType: contentType,
    base64,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawUrl = String(body?.url ?? '').trim();
    const apiKey =
      String(body?.apiKeyOverride ?? '').trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      '';

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return NextResponse.json({ error: 'Please enter a valid https:// URL.' }, { status: 400 });
    }

    if (
      (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') ||
      isPrivateOrBlockedHost(parsedUrl.hostname)
    ) {
      return NextResponse.json({ error: 'Unsupported or blocked URL host.' }, { status: 400 });
    }

    const headLikeUrl = parsedUrl.toString();
    const res = await fetch(headLikeUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12000),
    });

    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return NextResponse.json(
        {
          error:
            'This store blocks automated page fetch. Tip: Long-press the product photo in Safari -> Copy Image URL or Save Photo, then upload via Bulk Photos.',
        },
        { status: 422 }
      );
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: `Could not open URL (HTTP ${res.status}).` },
        { status: 422 }
      );
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    let imageResult: { dataUrl: string; mimeType: string; base64: string };
    let pageTitle = '';
    let pageDesc = '';
    let jsonLdColor = '';
    let jsonLdMaterial = '';
    let jsonLdBrand = '';
    let jsonLdCategory = '';
    let jsonLdPrice: number | undefined;
    let compositionSnippet = '';

    if (contentType.startsWith('image/')) {
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 6 * 1024 * 1024) {
        return NextResponse.json({ error: 'Image is too large (>6MB).' }, { status: 413 });
      }
      const mime = contentType.split(';')[0].trim();
      const base64 = Buffer.from(buf).toString('base64');
      imageResult = {
        dataUrl: `data:${mime};base64,${base64}`,
        mimeType: mime,
        base64,
      };
    } else {
      const html = (await res.text()).slice(0, 600_000);
      const productLd = extractJsonLdProduct(html);

      const ogTitle =
        extractMetaTag(html, 'property', 'og:title') ||
        extractMetaTag(html, 'name', 'twitter:title');
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      pageTitle =
        String(productLd?.name ?? '') ||
        ogTitle ||
        (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '');

      pageDesc =
        String(productLd?.description ?? '') ||
        extractMetaTag(html, 'property', 'og:description') ||
        extractMetaTag(html, 'name', 'description');

      jsonLdColor = productLd?.color ? String(productLd.color) : '';
      jsonLdMaterial = productLd?.material ? String(productLd.material) : '';
      if (productLd?.brand) {
        jsonLdBrand =
          typeof productLd.brand === 'string'
            ? productLd.brand
            : String((productLd.brand as Record<string, unknown>).name ?? '');
      }
      jsonLdCategory = productLd?.category ? String(productLd.category) : '';

      // Extract real listing price from JSON-LD offers or product:* meta tags
      const rawOffers = productLd?.offers;
      const firstOffer = Array.isArray(rawOffers) ? rawOffers[0] : rawOffers;
      const rawPrice =
        (firstOffer && typeof firstOffer === 'object'
          ? (firstOffer as Record<string, unknown>).price ??
            (firstOffer as Record<string, unknown>).lowPrice
          : undefined) ??
        extractMetaTag(html, 'property', 'product:price:amount') ??
        extractMetaTag(html, 'property', 'og:price:amount');
      const parsedPrice =
        rawPrice !== undefined ? Number(String(rawPrice).replace(/[^0-9.]/g, '')) : NaN;
      if (!Number.isNaN(parsedPrice) && parsedPrice > 0) {
        jsonLdPrice = parsedPrice;
      }

      // Extract fabric / material / composition percentages from visible HTML text
      const visibleText = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ');
      const compMatches = visibleText.match(
        /(?:\d{1,3}%\s*(?:cotton|linen|silk|wool|cashmere|polyester|viscose|rayon|nylon|elastane|spandex|leather|suede|denim|modal|lyocell|tencel|acrylic|polyamide)(?:\s*[,;/]\s*\d{1,3}%\s*[a-z]+)*)/gi
      );
      if (compMatches?.length) {
        compositionSnippet = Array.from(new Set(compMatches.slice(0, 4))).join('; ').slice(0, 220);
      }

      let ldImage = '';
      if (productLd?.image) {
        if (typeof productLd.image === 'string') ldImage = productLd.image;
        else if (Array.isArray(productLd.image) && typeof productLd.image[0] === 'string') {
          ldImage = productLd.image[0];
        } else if (
          typeof productLd.image === 'object' &&
          typeof (productLd.image as Record<string, unknown>).url === 'string'
        ) {
          ldImage = String((productLd.image as Record<string, unknown>).url);
        }
      }

      const rawImg =
        ldImage ||
        extractMetaTag(html, 'property', 'og:image:secure_url') ||
        extractMetaTag(html, 'property', 'og:image') ||
        extractMetaTag(html, 'name', 'twitter:image');

      const resolvedImgUrl = resolveAbsoluteUrl(rawImg, headLikeUrl);
      if (!resolvedImgUrl) {
        return NextResponse.json(
          {
            error:
              'No product photo found on this page. Try pasting the direct image link instead.',
          },
          { status: 422 }
        );
      }

      imageResult = await fetchImageAsDataUrl(resolvedImgUrl, headLikeUrl);
    }

    // Use Gemini Flash-Lite if configured to infer structured wardrobe metadata from image + scraped info
    let tags: Record<string, unknown> = {
      name: pageTitle.slice(0, 60) || 'Imported Piece',
      category: 'tops',
      subCategory: 'Piece',
      colors: jsonLdColor ? [jsonLdColor] : ['Neutral'],
      primaryHex: '#CBB8AC',
      fabric: jsonLdMaterial || compositionSnippet || 'Cotton Blend',
      metalTone: 'none',
      formality: 'smart-casual',
      seasons: ['all-season'],
      warmth: 2,
      price: jsonLdPrice,
      fitNotes: pageDesc.slice(0, 90),
    };

    if (apiKey) {
      try {
        const prompt = `Analyze this clothing/accessory product image AND verified website product metadata for an editorial digital wardrobe.
VERIFIED WEBSITE DETAILS (TRUST THESE OVER GUESSING whenever present):
- Brand: ${jsonLdBrand || 'Unknown'}
- Title: ${pageTitle || 'Unknown'}
- Category Hint: ${jsonLdCategory || 'Unknown'}
- Color Listed on Site: ${jsonLdColor || 'Not listed'}
- Material Listed on Site: ${jsonLdMaterial || 'Not listed'}
- Fabric Composition Found on Page: ${compositionSnippet || 'None found'}
- Description: ${pageDesc.slice(0, 500) || 'None'}
${jsonLdPrice ? `- Listed Price: ${jsonLdPrice}` : ''}

Return ONLY valid JSON with these exact keys:
{
  "name": "clean concise item title using exact product style & brand if helpful, no store clutter/prices (3-6 words)",
  "category": "one of: tops | bottoms | dresses | outerwear | shoes | bags | jewelry | accessories",
  "subCategory": "e.g. Blouse, Cardigan, Wide-Leg Trousers, Midi Skirt, Midi Dress, Trench Coat, Loafers, Tote Bag, Earrings, Necklace, Silk Scarf",
  "colors": ["Exact color from website if listed, otherwise visual color", "Secondary Color if visible"],
  "primaryHex": "#RRGGBB hex color of main piece",
  "fabric": "use exact material/composition from the website if present (e.g. '100% Organic Cotton', '65% Linen, 35% Viscose'), otherwise visual estimate",
  "metalTone": "one of: gold | silver | rose-gold | pearl | mixed | none",
  "formality": "one of: lounge | casual | smart-casual | tailored | evening",
  "seasons": ["subset of: spring, summer, autumn, winter, all-season"],
  "warmth": 1 to 5 integer,
  "bagCapacity": "ONLY if category is bags: mini | everyday | laptop, otherwise null",
  "walkable": "ONLY if category is shoes: true if all-day campus walkable (flats/sneakers/loafers/low boots), false if heels/delicate, otherwise null",
  "fitNotes": "one short styling/proportion/fit note grounded in the website description (max 16 words)"
}`;

        const { json } = await generateGeminiJson({
          apiKey,
          temperature: 0.2,
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: imageResult.mimeType,
                data: imageResult.base64,
              },
            },
          ],
        });
        if (json && typeof json === 'object') {
          tags = {
            ...tags,
            ...(json as Record<string, unknown>),
            ...(jsonLdPrice !== undefined ? { price: jsonLdPrice } : {}),
          };
        }
      } catch {
        // Keep scraped fallback tags if Gemini fails
      }
    }

    return NextResponse.json({
      imageDataUrl: imageResult.dataUrl,
      tags,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Could not import this URL. Try direct image URL or photo upload.',
      },
      { status: 422 }
    );
  }
}
