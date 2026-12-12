import { useRef, useCallback } from 'react';
import {
  useAnimatedReaction,
  runOnJS,
  type SharedValue,
} from 'react-native-reanimated';

export interface UseRulerTickReactionOptions {
  translateX: SharedValue<number>;
  tickSpacing: number;
  minOffset: number;
  maxOffset: number;
  fastSwipeTickThreshold: number;
  previousIndex: SharedValue<number>;
  isFastMode: SharedValue<boolean>;
  onTickChanged: (index: number, enteringFastMode: boolean) => void;
}

/**
 * Watches `translateX` across ticks and dispatches JS updates without relying on
 * Reanimated Babel plugin closure extraction (needed for web/Next.js builds).
 */
export function useRulerTickReaction({
  translateX,
  tickSpacing,
  minOffset,
  maxOffset,
  fastSwipeTickThreshold,
  previousIndex,
  isFastMode,
  onTickChanged,
}: UseRulerTickReactionOptions): void {
  const onTickChangedRef = useRef(onTickChanged);
  onTickChangedRef.current = onTickChanged;

  const notifyTickChanged = useCallback(
    (index: number, enteringFastMode: boolean) => {
      onTickChangedRef.current(index, enteringFastMode);
    },
    []
  );

  useAnimatedReaction(
    () => Math.round(-translateX.value / tickSpacing) || 0,
    (index, prev) => {
      // Clamp so fast flicks overshooting bounds still advance windowCenter to the edge
      const clampedIndex = Math.max(minOffset, Math.min(maxOffset, index)) || 0;
      const prevClamped =
        prev !== null
          ? Math.max(minOffset, Math.min(maxOffset, prev)) || 0
          : null;

      if (clampedIndex !== prevClamped) {
        previousIndex.value = clampedIndex;
        const ticksSkipped =
          prevClamped !== null ? Math.abs(clampedIndex - prevClamped) : 1;
        const shouldBeFast = ticksSkipped > fastSwipeTickThreshold;

        if (shouldBeFast && !isFastMode.value) {
          isFastMode.value = true;
          runOnJS(notifyTickChanged)(clampedIndex, true);
        } else if (!shouldBeFast && isFastMode.value) {
          isFastMode.value = false;
          runOnJS(notifyTickChanged)(clampedIndex, false);
        } else if (!shouldBeFast) {
          runOnJS(notifyTickChanged)(clampedIndex, false);
        } else {
          runOnJS(notifyTickChanged)(clampedIndex, true);
        }
      }
    },
    // Include translateX explicitly so Reanimated Web (without Babel plugin) attaches a listener
    [
      translateX,
      tickSpacing,
      minOffset,
      maxOffset,
      fastSwipeTickThreshold,
      notifyTickChanged,
    ]
  );
}
