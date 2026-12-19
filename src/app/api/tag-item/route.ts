import { NextRequest, NextResponse } from 'next/server';
import { generateGeminiJson } from '@/lib/gemini-client';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const imageDataUrl = String(body?.imageDataUrl ?? '');
    const apiKey =
      String(body?.apiKeyOverride ?? '').trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      '';

    if (!imageDataUrl.startsWith('data:image/')) {
      return NextResponse.json({ error: 'Valid image data URL required.' }, { status: 400 });
    }

    if (!apiKey) {
      return NextResponse.json({
        fallback: true,
        reason: 'No Gemini API key configured yet; using manual quick-tagger.',
      });
    }

    const match = imageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ fallback: true, reason: 'Unsupported image encoding.' });
    }
    if (match[2].length > 8_000_000) {
      return NextResponse.json({ error: 'Image payload too large.' }, { status: 413 });
    }

    const mimeType = match[1];
    const base64Data = match[2];

    const prompt = `Analyze this wardrobe photo for an editorial digital closet.
Return ONLY valid JSON with these exact keys:
{
  "name": "concise editorial title (3-5 words, e.g. 'Buttercream Linen Tie Blouse' or 'Sculpted Gold Hoop Earrings')",
  "category": "one of: tops | bottoms | dresses | outerwear | shoes | bags | jewelry | accessories",
  "subCategory": "e.g. Blouse, Cardigan, Wide-Leg Trousers, Midi Skirt, Midi Dress, Trench Coat, Loafers, Tote Bag, Earrings, Necklace, Silk Scarf",
  "colors": ["Primary Color Name", "Secondary Color Name if visible"],
  "primaryHex": "#RRGGBB hex color of main piece",
  "fabric": "estimated material (e.g. Cotton Poplin, Ribbed Knit, Denim, Leather, Gold Vermeil, Freshwater Pearl)",
  "metalTone": "one of: gold | silver | rose-gold | pearl | mixed | none",
  "formality": "one of: lounge | casual | smart-casual | tailored | evening",
  "seasons": ["subset of: spring, summer, autumn, winter, all-season"],
  "warmth": 1 to 5 integer (1=breezy summer, 3=midweight, 5=heavy winter coat),
  "bagCapacity": "ONLY if category is bags: mini | everyday | laptop, otherwise null",
  "walkable": "ONLY if category is shoes: true if all-day campus walkable (flats/sneakers/loafers/low boots), false if heels/delicate, otherwise null",
  "hasPerson": "boolean — true if a human face, body, or person is wearing/holding the item in the photo",
  "garmentBox": "tight bounding box around ONLY the main garment/item itself (excluding face, head, hands, legs, and background) as [ymin, xmin, ymax, xmax] integers from 0 to 1000",
  "fitNotes": "one short styling/proportion note (max 14 words)"
}`;

    const { model, json } = await generateGeminiJson({
      apiKey,
      temperature: 0.2,
      parts: [
        { text: prompt },
        { inline_data: { mime_type: mimeType, data: base64Data } },
      ],
    });

    return NextResponse.json({ fallback: false, model, tags: json });
  } catch (err) {
    return NextResponse.json({
      fallback: true,
      reason: err instanceof Error ? err.message : 'Auto-tag error',
    });
  }
}
