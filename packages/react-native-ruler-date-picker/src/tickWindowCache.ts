import { resolveTick } from './tickResolver';
import type { ResolvedRulerTheme, ResolvedTick, TickRule } from './types';
import { dayOffsetToDate } from './utils';

const MIN_VIEWPORT_WIDTH = 320;
const CACHE_PRUNE_MARGIN = 100;
const MAX_CACHE_SIZE = 400;

export interface TickCacheMeta {
  todayTime: number;
  rules: TickRule[];
  theme: ResolvedRulerTheme;
  tickWidth: number;
}

export interface TickWindowCache {
  meta: TickCacheMeta | null;
  ticks: Map<number, ResolvedTick>;
}

/**
 * Creates a mutable cache instance owned by a picker hook.
 */
export function createTickWindowCache(): TickWindowCache {
  return {
    meta: null,
    ticks: new Map<number, ResolvedTick>(),
  };
}

/**
 * Computes half-visible tick count + buffer margin with a safe minimum width so
 * SSR / initial zero-width renders never starve the tick window.
 */
export function computeTickWindowSize(
  width: number,
  tickSpacing: number,
  bufferTicks: number
): number {
  const safeSpacing = tickSpacing > 0 ? tickSpacing : 1;
  const effectiveWidth = Math.max(width, MIN_VIEWPORT_WIDTH);
  const halfVisible = Math.ceil(effectiveWidth / 2 / safeSpacing);
  return halfVisible + bufferTicks;
}

export interface ResolveTickWindowOptions {
  cache: TickWindowCache;
  windowCenter: number;
  windowSize: number;
  minOffset: number;
  maxOffset: number;
  todayTime: number;
  rules: TickRule[];
  theme: ResolvedRulerTheme;
  tickWidth: number;
  isOffsetSelected: (offset: number) => boolean;
  isOffsetInRange?: (offset: number) => boolean;
}

/**
 * Resolves visible ticks around `windowCenter` clamped to `[minOffset, maxOffset]`,
 * reusing cached `ResolvedTick` instances whenever styling/selection inputs match
 * so `React.memo(Tick)` skips re-rendering unchanged ticks during fast scrolls.
 */
export function resolveCachedTickWindow({
  cache,
  windowCenter,
  windowSize,
  minOffset,
  maxOffset,
  todayTime,
  rules,
  theme,
  tickWidth,
  isOffsetSelected,
  isOffsetInRange,
}: ResolveTickWindowOptions): ResolvedTick[] {
  const meta = cache.meta;
  if (
    !meta ||
    meta.todayTime !== todayTime ||
    meta.rules !== rules ||
    meta.theme !== theme ||
    meta.tickWidth !== tickWidth
  ) {
    cache.ticks.clear();
    cache.meta = { todayTime, rules, theme, tickWidth };
  }

  const start = Math.max(windowCenter - windowSize, minOffset);
  const end = Math.min(windowCenter + windowSize, maxOffset);
  const resolved: ResolvedTick[] = [];

  for (let i = start; i <= end; i++) {
    const isToday = i === 0;
    const isSelected = isOffsetSelected(i);
    const isInRange = isOffsetInRange ? isOffsetInRange(i) : false;

    const cached = cache.ticks.get(i);
    if (
      cached &&
      cached.isToday === isToday &&
      cached.isSelected === isSelected &&
      cached.isInRange === isInRange
    ) {
      resolved.push(cached);
      continue;
    }

    const nextTick = resolveTick(
      {
        date: dayOffsetToDate(i, todayTime),
        offset: i,
        isToday,
        isSelected,
        isInRange,
      },
      rules,
      theme,
      tickWidth
    );
    cache.ticks.set(i, nextTick);
    resolved.push(nextTick);
  }

  if (cache.ticks.size > MAX_CACHE_SIZE) {
    const keepStart = start - CACHE_PRUNE_MARGIN;
    const keepEnd = end + CACHE_PRUNE_MARGIN;
    for (const key of cache.ticks.keys()) {
      if (key < keepStart || key > keepEnd) {
        cache.ticks.delete(key);
      }
    }
  }

  return resolved;
}
