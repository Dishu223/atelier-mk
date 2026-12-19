export type ClothingCategory =
  | 'tops'
  | 'bottoms'
  | 'dresses'
  | 'outerwear'
  | 'shoes'
  | 'bags'
  | 'jewelry'
  | 'accessories';

export type MetalTone =
  | 'gold'
  | 'silver'
  | 'rose-gold'
  | 'pearl'
  | 'mixed'
  | 'none';

export type SeasonTag = 'spring' | 'summer' | 'autumn' | 'winter' | 'all-season';

export type FormalityLevel =
  | 'lounge'
  | 'casual'
  | 'smart-casual'
  | 'tailored'
  | 'evening';

export type PsychMoodId =
  | 'quiet-focus'
  | 'composed-authority'
  | 'warm-approachable'
  | 'effortless-offduty'
  | 'evening-muse'
  | 'rainy-introspection';

export type ThemeId =
  | 'buttery-roseclay'
  | 'sage-parchment'
  | 'warm-oat'
  | 'moonlit-espresso';

export type ColorSeasonId =
  | 'auto'
  | 'soft-autumn'
  | 'warm-autumn'
  | 'deep-autumn'
  | 'warm-spring'
  | 'light-spring'
  | 'cool-summer'
  | 'cool-winter'
  | 'deep-winter';

export type StylistPersonaId =
  | 'gentle-mentor'
  | 'vogue-editor'
  | 'best-friend';

export interface ReferencePhotoProfile {
  id: string;
  label: string;
  dataUrl: string;
}

export interface WeatherSnapshot {
  city: string;
  tempC: number;
  feelsLikeC: number;
  condition: string;
  windKmh: number;
  isRainy: boolean;
  minC?: number;
  maxC?: number;
  tempSwingC?: number;
  layerAlert?: string;
  summary: string;
}

export interface WardrobeItem {
  id: string;
  name: string;
  category: ClothingCategory;
  subCategory: string;
  colors: string[];
  primaryHex: string;
  fabric: string;
  metalTone: MetalTone;
  formality: FormalityLevel;
  seasons: SeasonTag[];
  warmth: 1 | 2 | 3 | 4 | 5;
  fitNotes: string;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  wearCount: number;
  lastWornAt?: string;
  favorite: boolean;
  inLaundry?: boolean;
  price?: number;
  bagCapacity?: 'mini' | 'everyday' | 'laptop';
  walkable?: boolean;
  isSample?: boolean;
  archiveCode: string;
  createdAt: string;
}

export interface OutfitSlotMap {
  topId?: string;
  bottomId?: string;
  dressId?: string;
  outerwearId?: string;
  shoesId?: string;
  bagId?: string;
  jewelryIds: string[];
  accessoryIds: string[];
}

export interface CanvasTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
}

export interface CuratedOutfit {
  id: string;
  title: string;
  occasion: string;
  psychMood: PsychMoodId;
  stylistGreeting: string;
  stylingRationale: string;
  proportionNotes: string;
  colorNotes: string;
  jewelryNotes: string;
  careReminder?: string;
  items: OutfitSlotMap;
  tryOnImageUrl?: string;
  canvasLayout?: Record<string, CanvasTransform>;
  plannedDate?: string;
  isSaved: boolean;
  isAnchor?: boolean;
  wornDates: string[];
  journalNote?: string;
  createdAt: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  outfitId?: string;
  outfitTitle: string;
  psychMood: PsychMoodId;
  feelingScore: 1 | 2 | 3 | 4 | 5;
  reflection: string;
  weatherNote?: string;
  createdAt: string;
}

export interface AtelierProfile {
  displayName: string;
  stylistName: string;
  atelierTitle: string;
  dedicationNote: string;
  curatorNote: string;
  themeId: ThemeId;
  preferredMetals: MetalTone[];
  campusOrCity: string;
  colorSeason?: ColorSeasonId;
  stylistPersona?: StylistPersonaId;
  repeatProtectionDays?: number;
  bodyPhotoDataUrl?: string;
  referencePhotos?: ReferencePhotoProfile[];
  curatorPin: string;
  geminiApiKeyOverride?: string;
  hfTokenOverride?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  syncCode?: string;
  lastSyncedAt?: string;
  hasSeenWelcome: boolean;
}

export interface AtelierBackupPayload {
  version: number;
  exportedAt: string;
  profile: AtelierProfile;
  items: WardrobeItem[];
  outfits: CuratedOutfit[];
  journal: JournalEntry[];
}
