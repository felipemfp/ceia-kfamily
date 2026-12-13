import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const store = new Map();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) });
});
afterEach(() => vi.unstubAllGlobals());
const tab = async () => { vi.resetModules(); return import('../public/lib.js'); };

it('uma aba antiga não apaga o link de organizador salvo por outra', async () => {
  const [a, b] = [await tab(), await tab()];
  b.device();
  a.remember('ABCDEF', { admin: 'SEGREDO' });
  b.remember('ABCDEF', { title: 'Ceia' });
  expect((await tab()).device().polls.ABCDEF).toEqual({ admin: 'SEGREDO', title: 'Ceia' });
});

it('funciona nesta visita mesmo com o armazenamento bloqueado ou corrompido', async () => {
  store.set('ceia', '{quebrado');
  const a = await tab();
  expect(a.device().polls).toEqual({});
  vi.stubGlobal('localStorage', { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } });
  const b = await tab();
  b.remember('ABCDEF', { admin: 'S' });
  expect(b.device().polls.ABCDEF.admin).toBe('S');
});
