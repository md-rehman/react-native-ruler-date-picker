// Regression tests for useRulerTickReaction (Web without Reanimated Babel plugin)

const mockUseAnimatedReaction = jest.fn();
const mockRunOnJS = jest.fn((fn: (...args: unknown[]) => unknown) => fn);
const mockUseRef = jest.fn((initialValue: unknown) => ({ current: initialValue }));

jest.mock('react', () => ({
  useRef: (initialValue: unknown) => mockUseRef(initialValue),
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));

jest.mock('react-native-reanimated', () => ({
  useAnimatedReaction: (
    prepare: () => number,
    react: (current: number, prev: number | null) => void,
    deps?: unknown[]
  ) => mockUseAnimatedReaction(prepare, react, deps),
  runOnJS: (fn: (...args: unknown[]) => unknown) => mockRunOnJS(fn),
}));

import { useRulerTickReaction } from '../useRulerTickReaction';
import type { SharedValue } from 'react-native-reanimated';

interface MockSharedValue<T> {
  value: T;
  __isSharedValue: true;
}

function createSharedValue<T>(initial: T): MockSharedValue<T> {
  return { value: initial, __isSharedValue: true };
}

function isSharedValue(val: unknown): val is MockSharedValue<unknown> {
  return (
    typeof val === 'object' &&
    val !== null &&
    '__isSharedValue' in val &&
    (val as MockSharedValue<unknown>).__isSharedValue === true
  );
}

describe('useRulerTickReaction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('includes translateX in useAnimatedReaction dependencies for web no-Babel fallback', () => {
    const translateX = createSharedValue(0);
    const previousIndex = createSharedValue(0);
    const isFastMode = createSharedValue(false);
    const onTickChanged = jest.fn();

    useRulerTickReaction({
      translateX: translateX as unknown as SharedValue<number>,
      tickSpacing: 24,
      minOffset: -365,
      maxOffset: 365,
      fastSwipeTickThreshold: 1,
      previousIndex: previousIndex as unknown as SharedValue<number>,
      isFastMode: isFastMode as unknown as SharedValue<boolean>,
      onTickChanged,
    });

    expect(mockUseAnimatedReaction).toHaveBeenCalledTimes(1);
    const [, , deps] = mockUseAnimatedReaction.mock.calls[0];
    expect(Array.isArray(deps)).toBe(true);
    expect(deps).toContain(translateX);
    // Simulate Reanimated Web fallback when prepare.__closure is absent
    const sharedValueInputs = (deps as unknown[]).filter(isSharedValue);
    expect(sharedValueInputs).toEqual([translateX]);
  });

  it('fires onTickChanged continuously across fast scrolls and clamps out-of-bounds jumps', () => {
    const translateX = createSharedValue(0);
    const previousIndex = createSharedValue(0);
    const isFastMode = createSharedValue(false);
    const onTickChanged = jest.fn();

    useRulerTickReaction({
      translateX: translateX as unknown as SharedValue<number>,
      tickSpacing: 24,
      minOffset: -30,
      maxOffset: 30,
      fastSwipeTickThreshold: 1,
      previousIndex: previousIndex as unknown as SharedValue<number>,
      isFastMode: isFastMode as unknown as SharedValue<boolean>,
      onTickChanged,
    });

    const [prepare, react] = mockUseAnimatedReaction.mock.calls[0] as [
      () => number,
      (curr: number, prev: number | null) => void,
    ];

    let prev: number | null = null;
    const stepTo = (nextTranslateX: number) => {
      translateX.value = nextTranslateX;
      const curr = prepare();
      react(curr, prev);
      prev = curr;
    };

    // Initial mount at 0
    stepTo(0);
    expect(onTickChanged).toHaveBeenLastCalledWith(0, false);

    // Fast jump by 12 ticks (288px) enters fast mode
    stepTo(-12 * 24);
    expect(isFastMode.value).toBe(true);
    expect(onTickChanged).toHaveBeenLastCalledWith(12, true);

    // Slow down by 1 tick exits fast mode
    stepTo(-13 * 24);
    expect(isFastMode.value).toBe(false);
    expect(onTickChanged).toHaveBeenLastCalledWith(13, false);

    // Overshoot straight past maxOffset (13 -> 40) clamps to edge (30) and advances state
    stepTo(-40 * 24);
    expect(previousIndex.value).toBe(30);
    expect(onTickChanged).toHaveBeenLastCalledWith(30, true);

    // Moving further past edge (40 -> 45) should not emit duplicate edge events
    const callsAtEdge = onTickChanged.mock.calls.length;
    stepTo(-45 * 24);
    expect(onTickChanged).toHaveBeenCalledTimes(callsAtEdge);
  });

  it('always invokes the latest onTickChanged without changing dependency identities', () => {
    const translateX = createSharedValue(0);
    const previousIndex = createSharedValue(0);
    const isFastMode = createSharedValue(false);
    const firstHandler = jest.fn();
    const secondHandler = jest.fn();

    const sharedRef: { current: typeof firstHandler } = { current: firstHandler };
    mockUseRef.mockReturnValueOnce(sharedRef);

    useRulerTickReaction({
      translateX: translateX as unknown as SharedValue<number>,
      tickSpacing: 24,
      minOffset: -30,
      maxOffset: 30,
      fastSwipeTickThreshold: 1,
      previousIndex: previousIndex as unknown as SharedValue<number>,
      isFastMode: isFastMode as unknown as SharedValue<boolean>,
      onTickChanged: firstHandler,
    });

    const [, react] = mockUseAnimatedReaction.mock.calls[0] as [
      () => number,
      (curr: number, prev: number | null) => void,
    ];

    // Simulate re-render updating handler ref
    sharedRef.current = secondHandler;
    react(5, 0);

    expect(firstHandler).not.toHaveBeenCalled();
    expect(secondHandler).toHaveBeenCalledWith(5, true);
  });
});
