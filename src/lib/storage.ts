import { createClient } from '@supabase/supabase-js';
import { openDB, type IDBPDatabase } from 'idb';
import { createSampleWardrobe } from '@/lib/sample-atelier';
import type {
  AtelierBackupPayload,
  AtelierProfile,
  CuratedOutfit,
  JournalEntry,
  WardrobeItem,
} from '@/types/atelier';

const DB_NAME = 'atelier-mk-db';
const DB_VERSION = 1;

export const DEFAULT_PROFILE: AtelierProfile = {
  displayName: 'MK',
  stylistName: 'Celeste',
  atelierTitle: 'Atelier MK',
  dedicationNote:
    'Built exclusively for you—a quiet place to curate how you feel, dress with intention, and never stress before morning lectures.',
  curatorNote:
    'Whenever you upload new pieces, tap Auto-Tag and let Celeste pair your jewelry, bags, and shoes automatically.',
  themeId: 'buttery-roseclay',
  preferredMetals: ['gold', 'pearl'],
  campusOrCity: 'Campus & City',
  curatorPin: '1999',
  hasSeenWelcome: false,
};

async function getDb(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('items')) {
        db.createObjectStore('items', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('outfits')) {
        db.createObjectStore('outfits', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('journal')) {
        db.createObjectStore('journal', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    },
  });
}

export async function loadAtelierState(): Promise<{
  profile: AtelierProfile;
  items: WardrobeItem[];
  outfits: CuratedOutfit[];
  recentOutfits: CuratedOutfit[];
  journal: JournalEntry[];
}> {
  const db = await getDb();
  const profileRow = await db.get('meta', 'profile');
  const initializedRow = await db.get('meta', 'initialized');
  const recentRow = await db.get('meta', 'recent_outfits');

  const profile: AtelierProfile = {
    ...DEFAULT_PROFILE,
    ...(profileRow?.value ?? {}),
  };

  let items = (await db.getAll('items')) as WardrobeItem[];
  const outfits = ((await db.getAll('outfits')) as CuratedOutfit[]).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const recentOutfits = Array.isArray(recentRow?.value)
    ? (recentRow.value as CuratedOutfit[])
    : [];
  const journal = ((await db.getAll('journal')) as JournalEntry[]).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  // First-ever launch: seed starter illustrated capsule so every screen works immediately
  if (!initializedRow && items.length === 0) {
    const samples = createSampleWardrobe();
    const tx = db.transaction(['items', 'meta'], 'readwrite');
    for (const s of samples) {
      await tx.objectStore('items').put(s);
    }
    await tx.objectStore('meta').put({ key: 'initialized', value: true });
    await tx.objectStore('meta').put({ key: 'profile', value: profile });
    await tx.done;
    items = samples;
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { profile, items, outfits, recentOutfits, journal };
}

export async function saveRecentOutfits(recent: CuratedOutfit[]): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'recent_outfits', value: recent.slice(0, 10) });
}

export async function saveProfile(profile: AtelierProfile): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'profile', value: profile });
}

export async function upsertItem(item: WardrobeItem): Promise<void> {
  const db = await getDb();
  await db.put('items', item);
}

export async function upsertItemsBatch(items: WardrobeItem[]): Promise<void> {
  if (!items.length) return;
  const db = await getDb();
  const tx = db.transaction('items', 'readwrite');
  for (const item of items) {
    await tx.store.put(item);
  }
  await tx.done;
}

export async function deleteItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('items', id);
}

export async function clearSampleItems(): Promise<void> {
  const db = await getDb();
  const all = (await db.getAll('items')) as WardrobeItem[];
  const tx = db.transaction('items', 'readwrite');
  for (const item of all) {
    if (item.isSample) {
      await tx.store.delete(item.id);
    }
  }
  await tx.done;
}

export async function restoreSampleItems(): Promise<WardrobeItem[]> {
  const db = await getDb();
  const samples = createSampleWardrobe();
  const tx = db.transaction('items', 'readwrite');
  for (const s of samples) {
    await tx.store.put(s);
  }
  await tx.done;
  return samples;
}

export async function upsertOutfit(outfit: CuratedOutfit): Promise<void> {
  const db = await getDb();
  await db.put('outfits', outfit);
}

export async function deleteOutfit(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('outfits', id);
}

export async function upsertJournalEntry(entry: JournalEntry): Promise<void> {
  const db = await getDb();
  await db.put('journal', entry);
}

export async function deleteJournalEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('journal', id);
}

export async function exportAtelierBackup(): Promise<AtelierBackupPayload> {
  const { profile, items, outfits, journal } = await loadAtelierState();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    items,
    outfits,
    journal,
  };
}

export async function importAtelierBackup(payload: AtelierBackupPayload): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['items', 'outfits', 'journal', 'meta'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('outfits').clear();
  await tx.objectStore('journal').clear();

  for (const item of payload.items ?? []) {
    await tx.objectStore('items').put(item);
  }
  for (const outfit of payload.outfits ?? []) {
    await tx.objectStore('outfits').put(outfit);
  }
  for (const entry of payload.journal ?? []) {
    await tx.objectStore('journal').put(entry);
  }
  if (payload.profile) {
    await tx.objectStore('meta').put({
      key: 'profile',
      value: { ...DEFAULT_PROFILE, ...payload.profile },
    });
  }
  await tx.objectStore('meta').put({ key: 'initialized', value: true });
  await tx.done;
}

function getSupabaseCredentials(profile: AtelierProfile) {
  const url =
    profile.supabaseUrl?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const anonKey =
    profile.supabaseAnonKey?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    '';
  const roomId =
    profile.syncCode?.trim() || process.env.NEXT_PUBLIC_ATELIER_SYNC_CODE?.trim() || '';
  return { url, anonKey, roomId };
}

export function isCloudSyncConfigured(profile: AtelierProfile): boolean {
  const { url, anonKey, roomId } = getSupabaseCredentials(profile);
  return Boolean(url && anonKey && roomId);
}

export async function pushWorkspaceToSupabase(profile: AtelierProfile): Promise<string> {
  const { url, anonKey, roomId } = getSupabaseCredentials(profile);
  if (!url || !anonKey || !roomId) {
    throw new Error('Add Supabase URL, Anon Key, and Sync Code first.');
  }
  const supabase = createClient(url, anonKey);
  const payload = await exportAtelierBackup();
  // Strip local sensitive keys before cloud sync
  const sanitizedPayload: AtelierBackupPayload = {
    ...payload,
    profile: {
      ...payload.profile,
      geminiApiKeyOverride: undefined,
      hfTokenOverride: undefined,
      supabaseAnonKey: undefined,
      supabaseUrl: undefined,
    },
  };

  const { error } = await supabase.from('atelier_workspaces').upsert(
    {
      room_code: roomId,
      payload: sanitizedPayload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'room_code' }
  );

  if (error) throw new Error(error.message);
  return new Date().toISOString();
}

export async function pullWorkspaceFromSupabase(
  profile: AtelierProfile
): Promise<AtelierBackupPayload> {
  const { url, anonKey, roomId } = getSupabaseCredentials(profile);
  if (!url || !anonKey || !roomId) {
    throw new Error('Add Supabase URL, Anon Key, and Sync Code first.');
  }
  const supabase = createClient(url, anonKey);
  const { data, error } = await supabase
    .from('atelier_workspaces')
    .select('payload')
    .eq('room_code', roomId)
    .single();

  if (error || !data?.payload) {
    throw new Error(error?.message || 'No cloud workspace found for this Sync Code.');
  }

  const incoming = data.payload as AtelierBackupPayload;
  // Preserve device-local connection credentials, body photo, and reference poses
  const mergedPoses =
    incoming.profile.referencePhotos && incoming.profile.referencePhotos.length > 0
      ? incoming.profile.referencePhotos
      : profile.referencePhotos;

  incoming.profile = {
    ...incoming.profile,
    bodyPhotoDataUrl: incoming.profile.bodyPhotoDataUrl || profile.bodyPhotoDataUrl,
    referencePhotos: mergedPoses,
    geminiApiKeyOverride: profile.geminiApiKeyOverride,
    hfTokenOverride: profile.hfTokenOverride,
    supabaseUrl: profile.supabaseUrl,
    supabaseAnonKey: profile.supabaseAnonKey,
    syncCode: profile.syncCode,
    lastSyncedAt: new Date().toISOString(),
  };

  await importAtelierBackup(incoming);
  return incoming;
}

export async function checkAndAutoPullFromSupabase(
  profile: AtelierProfile
): Promise<'pulled' | 'up-to-date' | 'error'> {
  const { url, anonKey, roomId } = getSupabaseCredentials(profile);
  if (!url || !anonKey || !roomId) return 'error';
  try {
    const supabase = createClient(url, anonKey);
    const { data, error } = await supabase
      .from('atelier_workspaces')
      .select('updated_at')
      .eq('room_code', roomId)
      .single();

    if (error || !data?.updated_at) return 'error';

    const cloudTime = Date.parse(String(data.updated_at));
    const localTime = profile.lastSyncedAt ? Date.parse(profile.lastSyncedAt) : 0;

    if (!Number.isNaN(cloudTime) && cloudTime > localTime) {
      await pullWorkspaceFromSupabase(profile);
      return 'pulled';
    }
    return 'up-to-date';
  } catch {
    return 'error';
  }
}
