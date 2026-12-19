/**
 * Supabase keeps the whole session (access + refresh token, user) under one key, and it is larger
 * than the ~2 KB a single Keychain/Keystore entry should hold. This splits a value into chunks:
 * `<key>.__n` holds the count, `<key>.__0 … __{n-1}` the parts. Pure: the backend is injected, so
 * it is testable without native modules (the app passes expo-secure-store).
 */

export interface KeyValueBackend {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const CHUNK = 1800;
const countKey = (key: string) => `${key}.__n`;
const partKey = (key: string, i: number) => `${key}.__${i}`;

export function createChunkedStorage(backend: KeyValueBackend): AsyncStorageLike {
  async function count(key: string): Promise<number> {
    const raw = await backend.getItemAsync(countKey(key));
    const n = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  async function removeParts(key: string, from: number, to: number) {
    for (let i = from; i < to; i++) await backend.deleteItemAsync(partKey(key, i));
  }

  return {
    async getItem(key) {
      const n = await count(key);
      if (!n) return null;
      const parts: string[] = [];
      for (let i = 0; i < n; i++) {
        const part = await backend.getItemAsync(partKey(key, i));
        // A partial write (app killed mid-save) reads as signed out, never as a corrupt session.
        if (part === null) return null;
        parts.push(part);
      }
      return parts.join('');
    },
    async setItem(key, value) {
      const previous = await count(key);
      const parts = Math.max(1, Math.ceil(value.length / CHUNK));
      for (let i = 0; i < parts; i++) await backend.setItemAsync(partKey(key, i), value.slice(i * CHUNK, (i + 1) * CHUNK));
      await backend.setItemAsync(countKey(key), String(parts));
      if (previous > parts) await removeParts(key, parts, previous);
    },
    async removeItem(key) {
      const n = await count(key);
      await removeParts(key, 0, n);
      await backend.deleteItemAsync(countKey(key));
    },
  };
}
