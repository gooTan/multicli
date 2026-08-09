import { getCatalog } from '../modelCatalog.js';
import type { CLICatalog, ModelTier } from '../modelCatalog.js';
import { TIER_CONFIG, CLI_NOTES } from '../tierConfig.js';

export interface LiveFetchResult {
  ids: string[];
  fetchedAt: string;
}

// The models file has moved before (codex-rs/core → codex-rs/models-manager),
// so older locations stay as fallbacks.
const MODEL_LIST_URLS = [
  'https://raw.githubusercontent.com/openai/codex/main/codex-rs/models-manager/models.json',
  'https://raw.githubusercontent.com/openai/codex/master/codex-rs/models-manager/models.json',
  'https://raw.githubusercontent.com/openai/codex/main/codex-rs/core/models.json',
];

const FETCH_TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 60 * 60 * 1000;

interface LiveCodexCacheEntry {
  ids: string[];
  fetchedAt: string;
  cachedAtMs: number;
}

let liveCodexCache: LiveCodexCacheEntry | null = null;

export function clearLiveCodexCache(): void {
  liveCodexCache = null;
}

async function attemptFetch(url: string, fetchImpl: typeof fetch): Promise<string[] | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) return null;

    const data = (await res.json()) as { models?: Array<{ slug?: unknown }> };
    if (!data || typeof data !== 'object' || !Array.isArray(data.models)) return null;

    const ids: string[] = [];
    for (const entry of data.models) {
      const slug = entry?.slug;
      if (
        typeof slug === 'string' &&
        slug.length > 0 &&
        slug.startsWith('gpt-') &&
        !slug.toLowerCase().includes('oss') &&
        !ids.includes(slug)
      ) {
        ids.push(slug);
      }
    }

    return ids.length > 0 ? ids : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchLiveCodexModelIds(
  fetchImpl?: typeof fetch,
): Promise<LiveFetchResult | null> {
  if (
    liveCodexCache &&
    Date.now() - liveCodexCache.cachedAtMs < CACHE_TTL_MS
  ) {
    return { ids: liveCodexCache.ids, fetchedAt: liveCodexCache.fetchedAt };
  }

  const fetcher = fetchImpl ?? globalThis.fetch;
  for (const url of MODEL_LIST_URLS) {
    const ids = await attemptFetch(url, fetcher);
    if (ids) {
      const fetchedAt = new Date().toISOString();
      liveCodexCache = { ids, fetchedAt, cachedAtMs: Date.now() };
      return { ids, fetchedAt };
    }
  }

  return null;
}

export async function getLiveCodexCatalog(
  fetchImpl?: typeof fetch,
): Promise<{ catalog: CLICatalog; fetchedAt: string } | null> {
  const live = await fetchLiveCodexModelIds(fetchImpl);
  if (!live) return null;

  const staticCatalog = getCatalog('codex');
  const staticTierById: Record<string, string> = {};
  for (const tier of staticCatalog.tiers) {
    for (const id of tier.models) {
      staticTierById[id] = tier.tier;
    }
  }

  const tierIds: Record<'fast' | 'balanced' | 'powerful', string[]> = {
    fast: [],
    balanced: [],
    powerful: [],
  };

  for (const id of live.ids) {
    const staticTier = staticTierById[id];
    let tier: 'fast' | 'balanced' | 'powerful';
    if (staticTier === 'fast' || staticTier === 'balanced' || staticTier === 'powerful') {
      tier = staticTier;
    } else if (/mini|nano/i.test(id)) {
      tier = 'fast';
    } else if (/max|pro/i.test(id)) {
      tier = 'powerful';
    } else {
      tier = 'balanced';
    }
    tierIds[tier].push(id);
  }

  const tierOrder: Array<'fast' | 'balanced' | 'powerful'> = ['fast', 'balanced', 'powerful'];
  const tiers: ModelTier[] = [];
  for (const tierName of tierOrder) {
    const ids = tierIds[tierName];
    if (ids.length === 0) continue;
    const config = TIER_CONFIG.codex[tierName];
    tiers.push({
      tier: tierName,
      label: config.label,
      models: ids,
      useWhen: config.useWhen,
    });
  }

  const catalog: CLICatalog = {
    cli: 'codex',
    tiers,
    note: CLI_NOTES.codex,
  };

  return { catalog, fetchedAt: live.fetchedAt };
}
