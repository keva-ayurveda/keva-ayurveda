/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChunkedStorage, type KeyValueBackend } from './secure-storage';

function memoryBackend(limit = 2048) {
  const store = new Map<string, string>();
  const backend: KeyValueBackend = {
    getItemAsync: async (k) => store.get(k) ?? null,
    setItemAsync: async (k, v) => {
      if (v.length > limit) throw new Error('value too large');
      store.set(k, v);
    },
    deleteItemAsync: async (k) => void store.delete(k),
  };
  return { store, backend };
}

test('round-trips a 5 KB session through 1800-character chunks', async () => {
  const { store, backend } = memoryBackend();
  const storage = createChunkedStorage(backend);
  const value = JSON.stringify({ access_token: 'a'.repeat(3000), refresh_token: 'r'.repeat(2000) });
  await storage.setItem('sb-test-auth-token', value);
  assert.equal(await storage.getItem('sb-test-auth-token'), value);
  for (const v of store.values()) assert.ok(v.length <= 1800);
});

test('a shorter value replaces a longer one and leaves no stale chunks', async () => {
  const { store, backend } = memoryBackend();
  const storage = createChunkedStorage(backend);
  await storage.setItem('k', 'x'.repeat(5000));
  await storage.setItem('k', 'short');
  assert.equal(await storage.getItem('k'), 'short');
  assert.deepEqual([...store.keys()].sort(), ['k.__0', 'k.__n']);
});

test('removeItem deletes every chunk', async () => {
  const { store, backend } = memoryBackend();
  const storage = createChunkedStorage(backend);
  await storage.setItem('k', 'y'.repeat(4000));
  await storage.removeItem('k');
  assert.equal(store.size, 0);
  assert.equal(await storage.getItem('k'), null);
});

test('a missing chunk reads as no session rather than a corrupt one', async () => {
  const { store, backend } = memoryBackend();
  const storage = createChunkedStorage(backend);
  await storage.setItem('k', 'z'.repeat(4000));
  store.delete('k.__1');
  assert.equal(await storage.getItem('k'), null);
});
