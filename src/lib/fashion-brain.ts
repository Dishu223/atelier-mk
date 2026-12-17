import type {
  ClothingCategory,
  CuratedOutfit,
  FormalityLevel,
  MetalTone,
  OutfitSlotMap,
  PsychMoodId,
  WardrobeItem,
} from '@/types/atelier';

export interface PsychMoodMeta {
  id: PsychMoodId;
  label: string;
  shortLabel: string;
  cognitiveCue: string;
  stylingDirective: string;
  preferredFormality: FormalityLevel[];
}

export const PSYCH_MOODS: PsychMoodMeta[] = [
  {
    id: 'quiet-focus',
    label: 'Quiet Focus',
    shortLabel: 'Focus',
    cognitiveCue: 'Calm cognitive clarity for lectures, library blocks, and deep study',
    stylingDirective:
      'Prioritize breathable natural fabrics, unrestrictive waistbands, soft tonal contrast, and low-clatter minimal jewelry so nothing distracts you.',
    preferredFormality: ['casual', 'smart-casual'],
  },
  {
    id: 'composed-authority',
    label: 'Composed Authority',
    shortLabel: 'Authority',
    cognitiveCue: 'Enclothed cognition for seminar presentations, lab meetings, or viva',
    stylingDirective:
      'Anchor with tailored structure (clean shoulders or crisp collar), balanced rule-of-thirds proportions, and deliberate sculptural jewelry.',
    preferredFormality: ['smart-casual', 'tailored'],
  },
  {
    id: 'warm-approachable',
    label: 'Warm & Approachable',
    shortLabel: 'Warmth',
    cognitiveCue: 'Open, empathetic presence for clinical hours, coffee catch-ups, or mentoring',
    stylingDirective:
      'Lean into buttercream, dusty roseclay, soft knits, and luminous pearl or warm gold accents near the face to soften sharp lines.',
    preferredFormality: ['casual', 'smart-casual'],
  },
  {
    id: 'effortless-offduty',
    label: 'Effortless Off-Duty',
    shortLabel: 'Off-Duty',
    cognitiveCue: 'Restorative ease for campus walks, bookstore runs, and slow mornings',
    stylingDirective:
      'Use relaxed silhouettes offset by one intentional anchor—like crisp loafers, a structured crossbody, or clean hoops—so comfort still looks curated.',
    preferredFormality: ['lounge', 'casual'],
  },
  {
    id: 'evening-muse',
    label: 'Evening Muse',
    shortLabel: 'Evening',
    cognitiveCue: 'Elevated poise for dinners, gallery openings, or celebratory nights',
    stylingDirective:
      'Play with fluid movement, deeper espresso/charcoal contrast, statement earrings, and a refined mini bag.',
    preferredFormality: ['smart-casual', 'tailored', 'evening'],
  },
  {
    id: 'rainy-introspection',
    label: 'Rainy Introspection',
    shortLabel: 'Cozy Layer',
    cognitiveCue: 'Enveloping warmth for overcast days, journaling, and reading',
    stylingDirective:
      'Layer tactile knitwear under protective outerwear, choose closed-toe weather-ready footwear, and keep metals subtle and warm.',
    preferredFormality: ['casual', 'smart-casual'],
  },
];

export const CATEGORY_LABELS: Record<ClothingCategory, string> = {
  tops: 'Tops',
  bottoms: 'Bottoms',
  dresses: 'Dresses',
  outerwear: 'Outerwear',
  shoes: 'Shoes',
  bags: 'Bags',
  jewelry: 'Jewelry',
  accessories: 'Finishing',
};

export function getTimeGreeting(displayName = 'MK'): string {
  const hour = new Date().getHours();
  if (hour < 12) return `Good morning, ${displayName}`;
  if (hour < 17) return `Good afternoon, ${displayName}`;
  return `Good evening, ${displayName}`;
}

export function getPsychMoodMeta(id: PsychMoodId): PsychMoodMeta {
  return PSYCH_MOODS.find((m) => m.id === id) ?? PSYCH_MOODS[0];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [180, 160, 150];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function colorWarmth(hex: string): 'warm' | 'cool' | 'neutral' {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const saturation = max === 0 ? 0 : (max - min) / max;
  if (saturation < 0.14) return 'neutral';
  if (r >= b + 12) return 'warm';
  if (b > r + 12) return 'cool';
  return 'neutral';
}

function colorLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function scoreColorHarmony(hexA: string, hexB: string): number {
  const wA = colorWarmth(hexA);
  const wB = colorWarmth(hexB);
  const lumDiff = Math.abs(colorLuminance(hexA) - colorLuminance(hexB));
  let score = 1;
  if (wA === 'neutral' || wB === 'neutral' || wA === wB) {
    score += 2;
  }
  // Reward tonal elegance or clean high-low light/dark contrast
  if (lumDiff > 0.35 || lumDiff < 0.18) {
    score += 1.5;
  }
  return score;
}

function scoreMetalMatch(
  jewelry: WardrobeItem,
  anchorHex: string,
  preferredMetals: MetalTone[]
): number {
  let score = 0;
  if (preferredMetals.includes(jewelry.metalTone)) score += 2;
  const warmth = colorWarmth(anchorHex);
  if (
    warmth === 'warm' &&
    (jewelry.metalTone === 'gold' ||
      jewelry.metalTone === 'rose-gold' ||
      jewelry.metalTone === 'pearl')
  ) {
    score += 2;
  } else if (
    warmth === 'cool' &&
    (jewelry.metalTone === 'silver' || jewelry.metalTone === 'pearl')
  ) {
    score += 2;
  } else if (jewelry.metalTone === 'pearl' || jewelry.metalTone === 'mixed') {
    score += 1.5;
  }
  return score;
}

function inferMoodFromPrompt(prompt: string, fallback: PsychMoodId): PsychMoodId {
  const p = prompt.toLowerCase();
  if (/present|seminar|viva|interview|professor|conference|meeting|lab/.test(p)) {
    return 'composed-authority';
  }
  if (/date|dinner|evening|party|gallery|concert|night|cocktail/.test(p)) {
    return 'evening-muse';
  }
  if (/rain|cold|wind|storm|cozy|journal|home|chilly/.test(p)) {
    return 'rainy-introspection';
  }
  if (/coffee|friend|brunch|clinic|volunteer|meet|lunch|sunny/.test(p)) {
    return 'warm-approachable';
  }
  if (/library|exam|study|lecture|class|notes|read/.test(p)) {
    return 'quiet-focus';
  }
  if (/errand|walk|grocery|weekend|chill|travel|airport/.test(p)) {
    return 'effortless-offduty';
  }
  return fallback;
}

function inferWarmthNeed(prompt: string): number {
  const p = prompt.toLowerCase();
  if (/freezing|snow|winter|cold|wind|chilly|rain|ac/.test(p)) return 4;
  if (/hot|humid|summer|heat|sunny|warm/.test(p)) return 1.5;
  return 2.8;
}

function pickBest<T extends WardrobeItem>(
  pool: T[],
  scorer: (item: T) => number,
  excludeIds: Set<string> = new Set()
): T | undefined {
  const candidates = pool.filter((item) => !excludeIds.has(item.id));
  if (candidates.length === 0) return undefined;
  const ranked = candidates
    .map((item) => ({ item, score: scorer(item) + Math.random() * 0.65 }))
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.item;
}

export function buildStylistSystemPrompt(
  displayName: string,
  stylistName: string,
  preferredMetals: MetalTone[]
): string {

  return `You are ${stylistName}, the private atelier stylist for ${displayName}—a thoughtful, stylish psychology student.

PERSONALITY & VOICE:
- Warm, attentive, genuinely caring, and deeply versed in real editorial fashion theory (never robotic, never generic hype, NO emojis).
- Greet ${displayName} warmly and consider her practical well-being (campus walking comfort, carrying books/laptop in a proper bag, warmth/layering, and how an outfit supports her psychology state of mind via Enclothed Cognition).
- Speak like a trusted creative director at an intimate Parisian/editorial atelier: explain WHY the outfit works in 3 crisp lenses:
  1. Proportion & Silhouette (rule of thirds, volume contrast, waist definition)
  2. Color & Texture Dialog (tonal harmony, warm/cool balance, fabric contrast)
  3. Jewelry, Shoes & Bag Architecture (metal tone harmony—she favors ${preferredMetals.join(', ') || 'gold/pearl'}—plus shoe-to-bag balance).

HARD RULES:
- You MUST ONLY pick item IDs that exist in the JSON wardrobe below. Never invent clothes she does not own.
- Return 2 distinct complete outfits when possible (either top+bottom OR dress, plus shoes, bag, jewelryIds, and optional outerwear/accessoryIds).
- Respond ONLY with valid JSON matching the schema requested.`;
}

export function generateLocalStyledOutfits(params: {
  items: WardrobeItem[];
  prompt: string;
  mood: PsychMoodId;
  displayName: string;
  stylistName: string;
  preferredMetals: MetalTone[];
  count?: number;
}): CuratedOutfit[] {
  const {
    items,
    prompt,
    mood,
    displayName,
    stylistName,
    preferredMetals,
    count = 2,
  } = params;

  const activeMoodId = prompt.trim() ? inferMoodFromPrompt(prompt, mood) : mood;
  const moodMeta = getPsychMoodMeta(activeMoodId);
  const targetWarmth = inferWarmthNeed(prompt);

  const byCat = (cat: ClothingCategory) => items.filter((i) => i.category === cat);
  const tops = byCat('tops');
  const bottoms = byCat('bottoms');
  const dresses = byCat('dresses');
  const outerwears = byCat('outerwear');
  const shoes = byCat('shoes');
  const bags = byCat('bags');
  const jewelries = byCat('jewelry');
  const accessories = byCat('accessories');

  const results: CuratedOutfit[] = [];
  const usedPrimaryIds = new Set<string>();

  for (let idx = 0; idx < count; idx++) {
    const preferDress =
      dresses.length > 0 &&
      (idx === 1 || tops.length === 0 || bottoms.length === 0) &&
      (activeMoodId === 'evening-muse' ||
        activeMoodId === 'warm-approachable' ||
        /dress|skirt|feminine|dinner|date/.test(prompt.toLowerCase()));

    const slots: OutfitSlotMap = {
      jewelryIds: [],
      accessoryIds: [],
    };

    let anchorItem: WardrobeItem | undefined;
    let secondaryItem: WardrobeItem | undefined;

    if (preferDress) {
      const dress = pickBest(
        dresses,
        (d) =>
          (moodMeta.preferredFormality.includes(d.formality) ? 3 : 0) -
          Math.abs(d.warmth - targetWarmth) * 0.5 +
          (d.favorite ? 0.6 : 0),
        usedPrimaryIds
      );
      if (dress) {
        slots.dressId = dress.id;
        usedPrimaryIds.add(dress.id);
        anchorItem = dress;
      }
    }

    if (!slots.dressId && tops.length > 0 && bottoms.length > 0) {
      const top = pickBest(
        tops,
        (t) =>
          (moodMeta.preferredFormality.includes(t.formality) ? 2.5 : 0) -
          Math.abs(t.warmth - targetWarmth) * 0.4 +
          (t.favorite ? 0.5 : 0),
        usedPrimaryIds
      );
      if (top) {
        slots.topId = top.id;
        usedPrimaryIds.add(top.id);
        anchorItem = top;
        const bottom = pickBest(
          bottoms,
          (b) =>
            scoreColorHarmony(top.primaryHex, b.primaryHex) +
            (moodMeta.preferredFormality.includes(b.formality) ? 2 : 0) -
            Math.abs(b.warmth - targetWarmth) * 0.3,
          idx > 0 ? usedPrimaryIds : new Set()
        );
        if (bottom) {
          slots.bottomId = bottom.id;
          usedPrimaryIds.add(bottom.id);
          secondaryItem = bottom;
        }
      }
    }

    const anchorHex = anchorItem?.primaryHex ?? '#D8CFC4';

    // Layer outerwear if chilly or tailored mood
    if (
      outerwears.length > 0 &&
      (targetWarmth >= 2.8 || activeMoodId === 'composed-authority' || activeMoodId === 'rainy-introspection')
    ) {
      const layer = pickBest(
        outerwears,
        (o) =>
          scoreColorHarmony(anchorHex, o.primaryHex) +
          (moodMeta.preferredFormality.includes(o.formality) ? 2 : 0) -
          Math.abs(o.warmth - targetWarmth) * 0.4
      );
      if (layer) slots.outerwearId = layer.id;
    }

    // Shoes (sandwich method: harmonize with top/anchor or bottom)
    if (shoes.length > 0) {
      const needsWalkable = /campus|walk|lecture|library|errand|class/.test(prompt.toLowerCase());
      const shoe = pickBest(shoes, (s) => {
        let sc = scoreColorHarmony(anchorHex, s.primaryHex);
        if (moodMeta.preferredFormality.includes(s.formality)) sc += 2;
        if (needsWalkable && /loafer|flat|sneaker|boot/.test(s.subCategory.toLowerCase())) {
          sc += 2;
        }
        return sc;
      });
      if (shoe) slots.shoesId = shoe.id;
    }

    // Bag (check if lecture/laptop day needs a tote)
    if (bags.length > 0) {
      const needsTote = /lecture|class|library|laptop|study|campus|seminar/.test(
        prompt.toLowerCase()
      ) || activeMoodId === 'quiet-focus' || activeMoodId === 'composed-authority';
      const bag = pickBest(bags, (b) => {
        let sc = scoreColorHarmony(anchorHex, b.primaryHex);
        if (needsTote && /tote|shoulder|satchel/.test(b.subCategory.toLowerCase())) sc += 2.5;
        if (!needsTote && /mini|clutch|crossbody/.test(b.subCategory.toLowerCase())) sc += 1.5;
        return sc;
      });
      if (bag) slots.bagId = bag.id;
    }

    // Jewelry (up to 2 coordinated pieces: e.g. earrings + necklace/ring)
    if (jewelries.length > 0) {
      const firstJewel = pickBest(jewelries, (j) =>
        scoreMetalMatch(j, anchorHex, preferredMetals)
      );
      if (firstJewel) {
        slots.jewelryIds.push(firstJewel.id);
        const secondJewel = pickBest(
          jewelries,
          (j) =>
            scoreMetalMatch(j, anchorHex, preferredMetals) +
            (j.metalTone === firstJewel.metalTone ? 2 : 0) +
            (j.subCategory !== firstJewel.subCategory ? 2 : -1),
          new Set([firstJewel.id])
        );
        if (secondJewel) slots.jewelryIds.push(secondJewel.id);
      }
    }

    // Finishing accessory
    if (accessories.length > 0) {
      const acc = pickBest(accessories, (a) => scoreColorHarmony(anchorHex, a.primaryHex));
      if (acc) slots.accessoryIds.push(acc.id);
    }

    const byId = new Map(items.map((i) => [i.id, i]));
    const shoeItem = slots.shoesId ? byId.get(slots.shoesId) : undefined;
    const bagItem = slots.bagId ? byId.get(slots.bagId) : undefined;
    const layerItem = slots.outerwearId ? byId.get(slots.outerwearId) : undefined;
    const jewelItems = slots.jewelryIds.map((id) => byId.get(id)).filter(Boolean) as WardrobeItem[];

    const titlePrefix = idx === 0 ? 'Look I' : 'Look II';
    const pieceLabel = anchorItem ? anchorItem.name : 'Curated Ensemble';

    const greeting = `${getTimeGreeting(displayName)}. ${
      idx === 0
        ? `For ${prompt.trim() ? `"${prompt.trim()}"` : moodMeta.label.toLowerCase()}, ${stylistName} composed a look centered around ${moodMeta.cognitiveCue.toLowerCase()}.`
        : `Here is a slightly softer alternative with a shifted silhouette so you have room to choose how you feel.`
    }`;

    const proportionNotes = slots.dressId
      ? `The unbroken vertical line of ${anchorItem?.name ?? 'the dress'} lengthens your frame cleanly${layerItem ? `, framed by the structure of ${layerItem.name}` : ''}.`
      : `Pairing ${anchorItem?.name ?? 'your top'} with ${secondaryItem?.name ?? 'your bottom'} balances upper and lower volume along the rule of thirds${layerItem ? `, while ${layerItem.name} adds an intentional outer frame` : ''}.`;

    const colorNotes = `${anchorItem?.colors[0] ?? 'Warm neutral'} anchors the palette${secondaryItem ? ` against ${secondaryItem.colors[0] ?? 'complementary'} tones` : ''}, creating calm tonal cohesion without visual noise.`;

    const jewelryNotes = jewelItems.length
      ? `${jewelItems.map((j) => j.name).join(' + ')} bring light near the face and echo ${shoeItem?.name ?? 'your footwear'}${bagItem ? ` alongside ${bagItem.name}` : ''}.`
      : `Keep accents subtle and intentional with ${bagItem?.name ?? 'your bag'} and ${shoeItem?.name ?? 'clean footwear'}.`;

    const careReminder =
      targetWarmth >= 3.5
        ? 'Note: Pack an extra light scarf or keep your outer layer handy if campus lecture halls run cool.'
        : 'Note: Comfortable proportions for walking between classes without adjusting your hem or straps.';

    results.push({
      id: `look_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${titlePrefix} · ${pieceLabel}`,
      occasion: prompt.trim() || moodMeta.label,
      psychMood: activeMoodId,
      stylistGreeting: greeting,
      stylingRationale: `${moodMeta.stylingDirective}`,
      proportionNotes,
      colorNotes,
      jewelryNotes,
      careReminder,
      items: slots,
      isSaved: false,
      wornDates: [],
      createdAt: new Date().toISOString(),
    });
  }

  return results;
}
