import {
  computeTickWindowSize,
  createTickWindowCache,
  resolveCachedTickWindow,
} from '../tickWindowCache';
import { LIGHT_THEME } from '../defaults';
import type { TickRule } from '../types';

const TEST_RULES: TickRule[] = [
  { condition: 'weekly', height: 24, label: true },
  { condition: 'daily', height: 12 },
];

describe('tickWindowCache', () => {
  const todayTime = new Date(2026, 11, 10, 0, 0, 0, 0).getTime();

  it('floors viewport width to 320px in computeTickWindowSize', () => {
    expect(computeTickWindowSize(0, 24, 36)).toBe(Math.ceil(320 / 2 / 24) + 36);
    expect(computeTickWindowSize(720, 24, 36)).toBe(Math.ceil(720 / 2 / 24) + 36);
  });

  it('reuses unchanged ResolvedTick references when selection and window advance', () => {
    const cache = createTickWindowCache();

    const first = resolveCachedTickWindow({
      cache,
      windowCenter: 0,
      windowSize: 10,
      minOffset: -100,
      maxOffset: 100,
      todayTime,
      rules: TEST_RULES,
      theme: LIGHT_THEME,
      tickWidth: 3,
      isOffsetSelected: (offset) => offset === 0,
    });

    const second = resolveCachedTickWindow({
      cache,
      windowCenter: 5,
      windowSize: 10,
      minOffset: -100,
      maxOffset: 100,
      todayTime,
      rules: TEST_RULES,
      theme: LIGHT_THEME,
      tickWidth: 3,
      isOffsetSelected: (offset) => offset === 5,
    });

    const firstByOffset = new Map(first.map((t) => [t.offset, t]));
    const secondByOffset = new Map(second.map((t) => [t.offset, t]));

    // Overlapping offsets whose isSelected flag did not change stay reference-identical
    for (let i = -5; i <= 10; i++) {
      if (i === 0 || i === 5) continue;
      expect(secondByOffset.get(i)).toBe(firstByOffset.get(i));
    }

    // Old & new selected ticks update cleanly
    expect(secondByOffset.get(0)).not.toBe(firstByOffset.get(0));
    expect(secondByOffset.get(0)?.isSelected).toBe(false);
    expect(secondByOffset.get(5)).not.toBe(firstByOffset.get(5));
    expect(secondByOffset.get(5)?.isSelected).toBe(true);
  });

  it('updates range membership flags without invalidating unaffected ticks', () => {
    const cache = createTickWindowCache();

    const first = resolveCachedTickWindow({
      cache,
      windowCenter: 0,
      windowSize: 10,
      minOffset: -100,
      maxOffset: 100,
      todayTime,
      rules: TEST_RULES,
      theme: LIGHT_THEME,
      tickWidth: 3,
      isOffsetSelected: (offset) => offset === 0 || offset === 3,
      isOffsetInRange: (offset) => offset >= 0 && offset <= 3,
    });

    const second = resolveCachedTickWindow({
      cache,
      windowCenter: 0,
      windowSize: 10,
      minOffset: -100,
      maxOffset: 100,
      todayTime,
      rules: TEST_RULES,
      theme: LIGHT_THEME,
      tickWidth: 3,
      isOffsetSelected: (offset) => offset === 0 || offset === 4,
      isOffsetInRange: (offset) => offset >= 0 && offset <= 4,
    });

    const firstByOffset = new Map(first.map((t) => [t.offset, t]));
    const secondByOffset = new Map(second.map((t) => [t.offset, t]));

    expect(secondByOffset.get(1)).toBe(firstByOffset.get(1));
    expect(secondByOffset.get(-3)).toBe(firstByOffset.get(-3));
    expect(secondByOffset.get(3)?.isSelected).toBe(false);
    expect(secondByOffset.get(3)?.isInRange).toBe(true);
    expect(secondByOffset.get(4)?.isSelected).toBe(true);
    expect(secondByOffset.get(4)?.isInRange).toBe(true);
  });

  it('invalidates cache when theme or rules change and prunes distant offsets', () => {
    const cache = createTickWindowCache();

    const initial = resolveCachedTickWindow({
      cache,
      windowCenter: 0,
      windowSize: 10,
      minOffset: -500,
      maxOffset: 500,
      todayTime,
      rules: TEST_RULES,
      theme: LIGHT_THEME,
      tickWidth: 3,
      isOffsetSelected: (offset) => offset === 0,
    });

    const modifiedRules: TickRule[] = [{ condition: 'daily', height: 16 }];
    const afterRuleChange = resolveCachedTickWindow({
      cache,
      windowCenter: 0,
      windowSize: 10,
      minOffset: -500,
      maxOffset: 500,
      todayTime,
      rules: modifiedRules,
      theme: LIGHT_THEME,
      tickWidth: 3,
      isOffsetSelected: (offset) => offset === 0,
    });

    expect(afterRuleChange[0]).not.toBe(initial[0]);
    expect(afterRuleChange[0].height).toBe(16);

    // Populate > 400 cached ticks to exercise pruning
    for (let center = 0; center <= 450; center += 20) {
      resolveCachedTickWindow({
        cache,
        windowCenter: center,
        windowSize: 10,
        minOffset: -500,
        maxOffset: 500,
        todayTime,
        rules: modifiedRules,
        theme: LIGHT_THEME,
        tickWidth: 3,
        isOffsetSelected: () => false,
      });
    }

    expect(cache.ticks.size).toBeLessThanOrEqual(400);
    expect(cache.ticks.has(0)).toBe(false);
  });
});
