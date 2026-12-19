import { NextRequest, NextResponse } from 'next/server';
import {
  buildStylistSystemPrompt,
  filterAvailableItems,
  generateLocalStyledOutfits,
  getPsychMoodMeta,
} from '@/lib/fashion-brain';
import { generateGeminiJson } from '@/lib/gemini-client';
import type {
  ColorSeasonId,
  CuratedOutfit,
  MetalTone,
  OutfitSlotMap,
  PsychMoodId,
  StylistPersonaId,
  WardrobeItem,
  WeatherSnapshot,
} from '@/types/atelier';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const items = (rawItems.slice(0, 250)) as WardrobeItem[];
    const prompt = String(body?.prompt ?? '').slice(0, 500);
    const mood = (body?.mood ?? 'quiet-focus') as PsychMoodId;
    const displayName = String(body?.displayName ?? 'MK');
    const stylistName = String(body?.stylistName ?? 'Celeste');
    const preferredMetals = (body?.preferredMetals ?? ['gold', 'pearl']) as MetalTone[];
    const colorSeason = (body?.colorSeason ?? 'auto') as ColorSeasonId;
    const stylistPersona = (body?.stylistPersona ?? 'gentle-mentor') as StylistPersonaId;
    const repeatProtectionDays = Number(body?.repeatProtectionDays ?? 0);
    const anchorItemId = body?.anchorItemId ? String(body.anchorItemId) : undefined;
    const weather = (body?.weather ?? null) as WeatherSnapshot | null;

    const apiKey =
      String(body?.apiKeyOverride ?? '').trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      '';

    if (!items.length) {
      return NextResponse.json(
        { error: 'Please add a few wardrobe items first.' },
        { status: 400 }
      );
    }

    const availablePool = filterAvailableItems(items, repeatProtectionDays);
    const anchorItem = anchorItemId
      ? items.find((i) => i.id === anchorItemId)
      : undefined;
    if (anchorItem && !availablePool.some((i) => i.id === anchorItem.id)) {
      availablePool.unshift(anchorItem);
    }

    const validIds = new Set(availablePool.map((i) => i.id));
    const filterId = (id?: string) => (id && validIds.has(id) ? id : undefined);
    const filterIds = (ids?: string[]) =>
      Array.isArray(ids) ? ids.filter((id) => validIds.has(id)) : [];

    if (!apiKey) {
      const outfits = generateLocalStyledOutfits({
        items,
        prompt,
        mood,
        displayName,
        stylistName,
        preferredMetals,
        colorSeason,
        stylistPersona,
        repeatProtectionDays,
        anchorItemId,
        weather,
        count: 2,
      });
      return NextResponse.json({ source: 'atelier-local-brain', outfits });
    }

    const systemPrompt = buildStylistSystemPrompt(
      displayName,
      stylistName,
      preferredMetals,
      colorSeason,
      stylistPersona
    );
    const moodMeta = getPsychMoodMeta(mood);

    const compactWardrobe = availablePool.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      subCategory: i.subCategory,
      colors: i.colors,
      fabric: i.fabric,
      metalTone: i.metalTone,
      formality: i.formality,
      warmth: i.warmth,
      fitNotes: i.fitNotes,
      ...(i.bagCapacity ? { bagCapacity: i.bagCapacity } : {}),
      ...(typeof i.walkable === 'boolean' ? { walkable: i.walkable } : {}),
    }));

    const userPrompt = `
CURRENT REQUEST FROM ${displayName.toUpperCase()}:
- Occasion / Prompt: ${prompt.trim() || moodMeta.label}
- Chosen Enclothed Cognition State: ${moodMeta.label} (${moodMeta.cognitiveCue})
- Color Season / Undertone: ${colorSeason}
- Local Time: ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
${weather ? `- Live Weather (${weather.city}): ${weather.summary}${weather.layerAlert ? ` | Layer alert: ${weather.layerAlert}` : ''}` : ''}
${
  anchorItem
    ? `- MANDATORY ANCHOR PIECE: You MUST include "${anchorItem.name}" (id: "${anchorItem.id}", category: ${anchorItem.category}) in BOTH outfits and build everything else around it.`
    : ''
}

AVAILABLE WARDROBE JSON (ONLY use IDs from this list):
${JSON.stringify(compactWardrobe)}

Return ONLY valid JSON of shape:
{
  "outfits": [
    {
      "title": "poetic short look name (3-6 words)",
      "occasion": "short occasion label",
      "stylistGreeting": "warm, caring 2-sentence greeting & personal check-in from ${stylistName} tailored to ${displayName}'s day",
      "stylingRationale": "1-2 sentence Enclothed Cognition & occasion summary",
      "proportionNotes": "specific explanation of silhouette & proportion balance using the chosen items",
      "colorNotes": "specific explanation of color & texture harmony",
      "jewelryNotes": "specific explanation of jewelry metal pairing, shoes, and bag choice",
      "careReminder": "1 caring practical tip (weather, walking comfort, or carrying books/laptop)",
      "items": {
        "topId": "optional item id",
        "bottomId": "optional item id",
        "dressId": "optional item id (use either dressId OR topId+bottomId)",
        "outerwearId": "optional item id",
        "shoesId": "optional item id",
        "bagId": "optional item id",
        "jewelryIds": ["up to 2 jewelry ids"],
        "accessoryIds": ["up to 1 accessory id"]
      }
    }
  ]
}
Produce 2 distinct outfits when the wardrobe allows.`;

    try {
      const { model, json } = await generateGeminiJson({
        apiKey,
        systemInstruction: systemPrompt,
        parts: [{ text: userPrompt }],
        temperature: 0.7,
      });

      const parsed = json as { outfits?: Array<Record<string, unknown>> };
      const rawOutfits = Array.isArray(parsed?.outfits) ? parsed.outfits : [];
      if (rawOutfits.length === 0) {
        throw new Error('Empty Gemini outfit response');
      }

      const validated: CuratedOutfit[] = rawOutfits.map((o, idx) => {
        const rawSlots = (o.items ?? {}) as Partial<OutfitSlotMap>;
        const slots: OutfitSlotMap = {
          topId: filterId(rawSlots.topId),
          bottomId: filterId(rawSlots.bottomId),
          dressId: filterId(rawSlots.dressId),
          outerwearId: filterId(rawSlots.outerwearId),
          shoesId: filterId(rawSlots.shoesId),
          bagId: filterId(rawSlots.bagId),
          jewelryIds: filterIds(rawSlots.jewelryIds).slice(0, 2),
          accessoryIds: filterIds(rawSlots.accessoryIds).slice(0, 2),
        };

        // Guarantee anchor item inclusion without leaving conflicting dress/top+bottom slots
        if (anchorItem) {
          if (anchorItem.category === 'tops') {
            slots.topId = anchorItem.id;
            slots.dressId = undefined;
          } else if (anchorItem.category === 'bottoms') {
            slots.bottomId = anchorItem.id;
            slots.dressId = undefined;
          } else if (anchorItem.category === 'dresses') {
            slots.dressId = anchorItem.id;
            slots.topId = undefined;
            slots.bottomId = undefined;
          } else if (anchorItem.category === 'outerwear') {
            slots.outerwearId = anchorItem.id;
          } else if (anchorItem.category === 'shoes') {
            slots.shoesId = anchorItem.id;
          } else if (anchorItem.category === 'bags') {
            slots.bagId = anchorItem.id;
          } else if (
            anchorItem.category === 'jewelry' &&
            !slots.jewelryIds.includes(anchorItem.id)
          ) {
            slots.jewelryIds = [anchorItem.id, ...slots.jewelryIds].slice(0, 2);
          } else if (
            anchorItem.category === 'accessories' &&
            !slots.accessoryIds.includes(anchorItem.id)
          ) {
            slots.accessoryIds = [anchorItem.id];
          }
        }

        return {
          id: `look_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          title: String(o.title || `Curated Look ${idx + 1}`),
          occasion: String(o.occasion || prompt || moodMeta.label),
          psychMood: mood,
          stylistGreeting: String(o.stylistGreeting || ''),
          stylingRationale: String(o.stylingRationale || ''),
          proportionNotes: String(o.proportionNotes || ''),
          colorNotes: String(o.colorNotes || ''),
          jewelryNotes: String(o.jewelryNotes || ''),
          careReminder: o.careReminder ? String(o.careReminder) : undefined,
          items: slots,
          isSaved: false,
          wornDates: [],
          createdAt: new Date().toISOString(),
        };
      });

      return NextResponse.json({ source: model, outfits: validated });
    } catch {
      const outfits = generateLocalStyledOutfits({
        items,
        prompt,
        mood,
        displayName,
        stylistName,
        preferredMetals,
        colorSeason,
        stylistPersona,
        repeatProtectionDays,
        anchorItemId,
        weather,
        count: 2,
      });
      return NextResponse.json({
        source: 'atelier-local-fallback',
        outfits,
      });
    }
  } catch {
    return NextResponse.json(
      { error: 'Unable to style right now. Try Remix Mode or check your wardrobe items.' },
      { status: 500 }
    );
  }
}
