/**
 * Offline Voice Command Queue (IndexedDB with localStorage fallback).
 *
 * When a household member or delivery vendor logs a voice command without
 * mobile signal (e.g. basement parking / elevator), the command is queued
 * locally and auto-replayed to `/api/household/voice` or `/api/vendor/voice`
 * as soon as connectivity returns.
 */

export interface QueuedVoiceCommand {
  id: string;
  scope: 'household' | 'vendor';
  endpoint: '/api/household/voice' | '/api/vendor/voice';
  payload: Record<string, unknown>;
  transcript: string;
  createdAt: string;
}

const DB_NAME = 'rozhisaab_offline_db';
const STORE_NAME = 'voice_queue';
const LS_FALLBACK_KEY = 'rozhisaab_offline_voice_queue_v1';

function openQueueDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalStorageQueue(): QueuedVoiceCommand[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalStorageQueue(items: QueuedVoiceCommand[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export async function enqueueVoiceCommand(
  item: Omit<QueuedVoiceCommand, 'id' | 'createdAt'>
): Promise<QueuedVoiceCommand> {
  const entry: QueuedVoiceCommand = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };

  const db = await openQueueDb();
  if (!db) {
    const existing = readLocalStorageQueue();
    existing.push(entry);
    writeLocalStorageQueue(existing);
    return entry;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve(entry);
      tx.onerror = () => {
        const existing = readLocalStorageQueue();
        existing.push(entry);
        writeLocalStorageQueue(existing);
        resolve(entry);
      };
    } catch {
      resolve(entry);
    }
  });
}

export async function getQueuedVoiceCommands(
  scope?: 'household' | 'vendor'
): Promise<QueuedVoiceCommand[]> {
  const db = await openQueueDb();
  let items: QueuedVoiceCommand[] = [];

  if (!db) {
    items = readLocalStorageQueue();
  } else {
    items = await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve(readLocalStorageQueue());
      } catch {
        resolve(readLocalStorageQueue());
      }
    });
  }

  const sorted = items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return scope ? sorted.filter((i) => i.scope === scope) : sorted;
}

export async function removeQueuedVoiceCommand(id: string): Promise<void> {
  const db = await openQueueDb();
  if (!db) {
    writeLocalStorageQueue(readLocalStorageQueue().filter((i) => i.id !== id));
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function flushVoiceQueue(
  scope: 'household' | 'vendor'
): Promise<{ synced: number; failed: number }> {
  const pending = await getQueuedVoiceCommands(scope);
  if (pending.length === 0) return { synced: 0, failed: 0 };

  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      const res = await fetch(item.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload),
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        // Remove if succeeded or rejected due to validation error (so bad command doesn't block queue forever)
        await removeQueuedVoiceCommand(item.id);
        if (res.ok) synced += 1;
        else failed += 1;
      } else {
        failed += 1;
      }
    } catch {
      // Still offline — stop retrying remaining items until back online
      failed += 1;
      break;
    }
  }

  return { synced, failed };
}
