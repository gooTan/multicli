import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  clearLiveCodexCache,
  fetchLiveCodexModelIds,
  getLiveCodexCatalog,
} from '../../src/utils/liveCodexCatalog.js';

function okFetch(payload: unknown) {
  return async () => ({ ok: true, json: async () => payload });
}

function failFetch() {
  return async () => ({ ok: false, status: 404, json: async () => ({}) });
}

const SUCCESS_PAYLOAD = {
  models: [
    { slug: 'gpt-5.4-mini' },
    { slug: 'gpt-5.2' },
    { slug: 'gpt-5.3-codex' },
    { slug: 'gpt-5.4' },
    { slug: 'gpt-5.6' },
    { slug: 'gpt-6-mini' },
    { slug: 'gpt-oss-120b' },
  ],
};

describe('liveCodexCatalog', () => {
  beforeEach(() => {
    clearLiveCodexCache();
  });

  describe('fetchLiveCodexModelIds', () => {
    it('collects gpt-* slugs, excludes oss, preserves order', async () => {
      const result = await fetchLiveCodexModelIds(okFetch(SUCCESS_PAYLOAD));
      expect(result).not.toBeNull();
      expect(result!.ids).toEqual([
        'gpt-5.4-mini',
        'gpt-5.2',
        'gpt-5.3-codex',
        'gpt-5.4',
        'gpt-5.6',
        'gpt-6-mini',
      ]);
      expect(result!.ids.some((id) => id.toLowerCase().includes('oss'))).toBe(false);
    });

    it('deduplicates slugs preserving order', async () => {
      const result = await fetchLiveCodexModelIds(
        okFetch({ models: [{ slug: 'gpt-5.2' }, { slug: 'gpt-5.2' }] }),
      );
      expect(result!.ids).toEqual(['gpt-5.2']);
    });

    it('falls back to the second URL when the first rejects', async () => {
      const calls: string[] = [];
      const fetchImpl = async (url: string) => {
        calls.push(url);
        if (calls.length === 1) throw new Error('network down');
        return { ok: true, json: async () => ({ models: [{ slug: 'gpt-5.2' }] }) };
      };
      const result = await fetchLiveCodexModelIds(fetchImpl);
      expect(result).not.toBeNull();
      expect(calls).toHaveLength(2);
    });

    it('returns null when both URLs fail', async () => {
      expect(await fetchLiveCodexModelIds(failFetch())).toBeNull();
    });

    it('returns null for an empty models array', async () => {
      expect(await fetchLiveCodexModelIds(okFetch({ models: [] }))).toBeNull();
    });

    it('returns null for a garbage payload', async () => {
      expect(await fetchLiveCodexModelIds(okFetch({}))).toBeNull();
    });

    it('caches successful results and resets via clearLiveCodexCache', async () => {
      const spy = vi.fn(okFetch({ models: [{ slug: 'gpt-5.2' }] }));
      const first = await fetchLiveCodexModelIds(spy);
      const second = await fetchLiveCodexModelIds(spy);
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      expect(spy).toHaveBeenCalledTimes(1);

      clearLiveCodexCache();
      await fetchLiveCodexModelIds(spy);
      expect(spy).toHaveBeenCalledTimes(2);
    });
  });

  describe('getLiveCodexCatalog', () => {
    it('keeps static tiers, applies name heuristics, excludes oss', async () => {
      const result = await getLiveCodexCatalog(okFetch(SUCCESS_PAYLOAD));
      expect(result).not.toBeNull();
      const { catalog, fetchedAt } = result!;
      expect(fetchedAt).toBeTruthy();
      expect(catalog.cli).toBe('codex');

      const fast = catalog.tiers.find((t) => t.tier === 'fast')!;
      const balanced = catalog.tiers.find((t) => t.tier === 'balanced')!;
      const powerful = catalog.tiers.find((t) => t.tier === 'powerful')!;

      expect(fast.models).toContain('gpt-6-mini');
      expect(balanced.models).toContain('gpt-5.6');
      expect(powerful.models).toContain('gpt-5.4');

      const allIds = catalog.tiers.flatMap((t) => t.models);
      expect(allIds).not.toContain('gpt-oss-120b');
      expect(allIds.some((id) => id.toLowerCase().includes('oss'))).toBe(false);
    });

    it('returns null when the live fetch fails', async () => {
      expect(await getLiveCodexCatalog(failFetch())).toBeNull();
    });
  });
});
