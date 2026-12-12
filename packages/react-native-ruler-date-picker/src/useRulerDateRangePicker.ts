import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  useSharedValue,
  withDecay,
  withTiming,
  runOnJS,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, type PanGesture } from 'react-native-gesture-handler';

import type {
  RulerDateRangePickerProps,
  ResolvedTick,
  ResolvedRulerTheme,
  DateRangeChangePayload,
} from './types';
import { DEFAULTS, MS_PER_DAY } from './defaults';
import { resolveTickRules } from './presets';
import {
  computeTickWindowSize,
  createTickWindowCache,
  resolveCachedTickWindow,
  type TickWindowCache,
} from './tickWindowCache';
import {
  formatDateString,
  normalizeDate,
  dateToDayOffset,
  dayOffsetToDate,
  computeDayRange,
  clampOffset,
  clampDateRangeOffsets,
  useResolvedTheme,
} from './utils';
import { useHaptics } from './useHaptics';
import { useRulerTickReaction } from './useRulerTickReaction';

/**
 * Return interface for the `useRulerDateRangePicker` headless hook.
 *
 * @experimental
 */
export interface UseRulerDateRangePickerReturn {
  translateX: SharedValue<number>;
  panGesture: PanGesture;

  // Range State
  startDate: Date;
  endDate: Date;
  startDateStr: string;
  endDateStr: string;
  startOffset: number;
  endOffset: number;
  spanDays: number;
  activeHandle: 'start' | 'end';
  setActiveHandle: (handle: 'start' | 'end') => void;

  // Resolved ticks & layout
  visibleTicks: ResolvedTick[];
  theme: ResolvedRulerTheme;
  tickSpacing: number;
  rulerHeight: number;
  height: number;
  width: number;
  minOffset: number;
  maxOffset: number;

  // Actions
  scrollToHandle: (handle: 'start' | 'end', animated?: boolean) => void;
  setRange: (start: Date | string, end: Date | string) => void;
}

/**
 * Headless Hook for managing Date Range selection with dual pins,
 * range highlight calculations, and Reanimated 3 physics.
 *
 * @experimental This hook is experimental and subject to breaking changes
 * in future minor versions.
 */
export function useRulerDateRangePicker(
  props: RulerDateRangePickerProps = {}
): UseRulerDateRangePickerReturn {
  const {
    value,
    defaultValue,
    onChange,
    minDate,
    maxDate,
    ticks = 'calendar',
    tickSpacing = DEFAULTS.tickSpacing,
    tickWidth = DEFAULTS.tickWidth,
    rulerHeight = DEFAULTS.rulerHeight,
    theme: propTheme,
    debounceMs = DEFAULTS.debounceMs,
    haptics = true,
    minSpanDays = 1,
    maxSpanDays,
    style,
  } = props;

  const bufferTicks = DEFAULTS.bufferTicks;
  const isHapticsEnabled = typeof haptics === 'boolean' ? haptics : (haptics?.enabled ?? true);
  const resolvedHapticTrigger = typeof haptics === 'object' ? haptics.onTrigger : undefined;
  const fastSwipeTickThreshold = (typeof haptics === 'object' ? haptics.fastSwipeTickThreshold : undefined) ?? DEFAULTS.fastSwipeTickThreshold;
  const continuousHapticIntervalMs = (typeof haptics === 'object' ? haptics.continuousHapticIntervalMs : undefined) ?? DEFAULTS.continuousHapticIntervalMs;
  const height = (style as any)?.height ?? DEFAULTS.height;

  const theme = useResolvedTheme(propTheme);
  const rules = useMemo(() => resolveTickRules(ticks), [ticks]);

  const { fireDiscreteHaptic, startContinuousHaptic, stopContinuousHaptic } =
    useHaptics({
      enableHaptics: isHapticsEnabled,
      onHapticTrigger: resolvedHapticTrigger,
      continuousHapticIntervalMs,
    });

  const todayTime = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  const { minOffset, maxOffset } = useMemo(
    () => computeDayRange(todayTime, minDate, maxDate),
    [todayTime, minDate, maxDate]
  );

  // ── Initial Dates (clamped to [minOffset, maxOffset]) ─────────────────────
  const {
    initialStartDate,
    initialEndDate,
    initialActiveOffset,
    wasClampedOnMount,
  } = useMemo(() => {
    const rawStart = value?.start
      ? normalizeDate(value.start)
      : defaultValue?.start
        ? normalizeDate(defaultValue.start)
        : new Date(todayTime);
    const rawEnd = value?.end
      ? normalizeDate(value.end)
      : defaultValue?.end
        ? normalizeDate(defaultValue.end)
        : dayOffsetToDate(7, todayTime);

    const rawStartOffset = dateToDayOffset(rawStart, todayTime);
    const rawEndOffset = dateToDayOffset(rawEnd, todayTime);
    const clamped = clampDateRangeOffsets(
      rawStartOffset,
      rawEndOffset,
      minOffset,
      maxOffset,
      minSpanDays
    );

    return {
      initialStartDate:
        clamped.startOffset === rawStartOffset
          ? rawStart
          : dayOffsetToDate(clamped.startOffset, todayTime),
      initialEndDate:
        clamped.endOffset === rawEndOffset
          ? rawEnd
          : dayOffsetToDate(clamped.endOffset, todayTime),
      initialActiveOffset: clamped.startOffset,
      wasClampedOnMount:
        clamped.startOffset !== rawStartOffset || clamped.endOffset !== rawEndOffset,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skipInitialMountTickRef = useRef(wasClampedOnMount);

  const [activeHandle, setActiveHandle] = useState<'start' | 'end'>('start');
  const [startDate, setStartDate] = useState<Date>(initialStartDate);
  const [endDate, setEndDate] = useState<Date>(initialEndDate);

  const startOffset = useMemo(
    () => dateToDayOffset(startDate, todayTime),
    [startDate, todayTime]
  );
  const endOffset = useMemo(
    () => dateToDayOffset(endDate, todayTime),
    [endDate, todayTime]
  );

  // ── Shared Values ─────────────────────────────────────────────────────────
  const translateX = useSharedValue(-initialActiveOffset * tickSpacing);
  const contextX = useSharedValue(0);
  const previousIndex = useSharedValue(initialActiveOffset);
  const isFastMode = useSharedValue(false);

  const [windowCenter, setWindowCenter] = useState<number>(initialActiveOffset);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingEchoRangesRef = useRef<Array<{ key: string; ts: number }>>([]);

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearDebounceTimer, [clearDebounceTimer]);

  const windowDimensions = useWindowDimensions();
  const width = props.width ?? windowDimensions.width;

  const windowSize = computeTickWindowSize(width, tickSpacing, bufferTicks);

  // ── Visible Ticks Resolution ──────────────────────────────────────────────
  const tickCacheRef = useRef<TickWindowCache | null>(null);
  if (!tickCacheRef.current) {
    tickCacheRef.current = createTickWindowCache();
  }

  const visibleTicks = useMemo(
    () =>
      resolveCachedTickWindow({
        cache: tickCacheRef.current!,
        windowCenter,
        windowSize,
        minOffset,
        maxOffset,
        todayTime,
        rules,
        theme,
        tickWidth,
        isOffsetSelected: (offset) => offset === startOffset || offset === endOffset,
        isOffsetInRange: (offset) => offset >= startOffset && offset <= endOffset,
      }),
    [
      windowCenter,
      windowSize,
      minOffset,
      maxOffset,
      todayTime,
      startOffset,
      endOffset,
      rules,
      theme,
      tickWidth,
    ]
  );

  // ── Notify Change ─────────────────────────────────────────────────────────
  const emitChange = useCallback(
    (newStart: Date, newEnd: Date) => {
      const startString = formatDateString(newStart);
      const endString = formatDateString(newEnd);
      const now = Date.now();
      const queue = pendingEchoRangesRef.current.filter(
        (entry) => now - entry.ts <= 1000
      );
      queue.push({ key: `${startString}:${endString}`, ts: now });
      if (queue.length > 8) {
        queue.shift();
      }
      pendingEchoRangesRef.current = queue;

      const spanDays = Math.round(
        (newEnd.getTime() - newStart.getTime()) / (1000 * 60 * 60 * 24)
      );
      const payload: DateRangeChangePayload = {
        start: newStart,
        end: newEnd,
        startDate: newStart,
        endDate: newEnd,
        startString,
        endString,
        spanDays,
      };
      onChange?.(payload);
    },
    [onChange]
  );

  // ── Tick Changed Callback ─────────────────────────────────────────────────
  const onTickChanged = useCallback(
    (index: number, enteringFastMode: boolean) => {
      if (skipInitialMountTickRef.current) {
        skipInitialMountTickRef.current = false;
        if (index === initialActiveOffset) {
          return;
        }
      }

      if (enteringFastMode) {
        startContinuousHaptic();
      } else {
        stopContinuousHaptic();
        fireDiscreteHaptic();
      }

      setWindowCenter((prev) => {
        if (Math.abs(index - prev) >= 5) {
          return index;
        }
        return prev;
      });

      const effectiveMinSpan = Math.min(
        Math.max(0, minSpanDays),
        Math.max(0, maxOffset - minOffset)
      );

      if (activeHandle === 'start') {
        const clampedIndex = clampOffset(
          Math.min(index, endOffset - effectiveMinSpan),
          minOffset,
          maxOffset
        );
        const validStart = dayOffsetToDate(clampedIndex, todayTime);
        setStartDate(validStart);

        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
          emitChange(validStart, endDate);
        }, debounceMs);
      } else {
        const clampedIndex = clampOffset(
          Math.max(index, startOffset + effectiveMinSpan),
          minOffset,
          maxOffset
        );
        const validEnd = dayOffsetToDate(clampedIndex, todayTime);
        setEndDate(validEnd);

        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
          emitChange(startDate, validEnd);
        }, debounceMs);
      }
    },
    [
      activeHandle,
      endOffset,
      startOffset,
      minOffset,
      maxOffset,
      minSpanDays,
      initialActiveOffset,
      todayTime,
      endDate,
      startDate,
      emitChange,
      debounceMs,
      startContinuousHaptic,
      stopContinuousHaptic,
      fireDiscreteHaptic,
    ]
  );

  // ── Animation Settled Callback ────────────────────────────────────────────
  const onAnimationSettled = useCallback(
    (index: number) => {
      clearDebounceTimer();
      stopContinuousHaptic();
      fireDiscreteHaptic();

      const effectiveMinSpan = Math.min(
        Math.max(0, minSpanDays),
        Math.max(0, maxOffset - minOffset)
      );

      if (activeHandle === 'start') {
        const clampedIndex = clampOffset(
          Math.min(index, endOffset - effectiveMinSpan),
          minOffset,
          maxOffset
        );
        setWindowCenter(clampedIndex);
        const validStart = dayOffsetToDate(clampedIndex, todayTime);
        setStartDate(validStart);
        emitChange(validStart, endDate);
      } else {
        const clampedIndex = clampOffset(
          Math.max(index, startOffset + effectiveMinSpan),
          minOffset,
          maxOffset
        );
        setWindowCenter(clampedIndex);
        const validEnd = dayOffsetToDate(clampedIndex, todayTime);
        setEndDate(validEnd);
        emitChange(startDate, validEnd);
      }
    },
    [
      clearDebounceTimer,
      activeHandle,
      endOffset,
      startOffset,
      minOffset,
      maxOffset,
      minSpanDays,
      todayTime,
      endDate,
      startDate,
      emitChange,
      stopContinuousHaptic,
      fireDiscreteHaptic,
    ]
  );

  // ── Animated Reaction ─────────────────────────────────────────────────────
  useRulerTickReaction({
    translateX,
    tickSpacing,
    minOffset,
    maxOffset,
    fastSwipeTickThreshold,
    previousIndex,
    isFastMode,
    onTickChanged,
  });

  const onAnimationSettledRef = useRef(onAnimationSettled);
  onAnimationSettledRef.current = onAnimationSettled;

  const notifyAnimationSettled = useCallback((index: number) => {
    onAnimationSettledRef.current(index);
  }, []);

  // ── Pan Gesture ───────────────────────────────────────────────────────────
  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .onStart(() => {
        contextX.value = translateX.value;
      })
      .onUpdate((event) => {
        translateX.value = contextX.value + event.translationX;
      })
      .onEnd((event) => {
        translateX.value = withDecay(
          {
            velocity: event.velocityX,
            deceleration: 0.99,
          },
          (finished) => {
            if (finished) {
              const maxTranslateX = -minOffset * tickSpacing;
              const minTranslateX = -maxOffset * tickSpacing;
              const clampedX = Math.min(
                Math.max(translateX.value, minTranslateX),
                maxTranslateX
              );
              const snappedIndex = Math.round(clampedX / tickSpacing);
              const snappedX = snappedIndex * tickSpacing;

              translateX.value = withTiming(
                snappedX,
                { duration: 150 },
                (done) => {
                  if (done) {
                    isFastMode.value = false;
                    const index = Math.round(-snappedX / tickSpacing);
                    runOnJS(notifyAnimationSettled)(index);
                  }
                }
              );
            }
          }
        );
      });
  }, [
    contextX,
    translateX,
    minOffset,
    maxOffset,
    tickSpacing,
    notifyAnimationSettled,
    isFastMode,
  ]);

  // ── Switch Active Handle & Clamped Range Application ─────────────────────
  const scrollToHandle = useCallback(
    (handle: 'start' | 'end', animated: boolean = true) => {
      setActiveHandle(handle);
      const rawTargetOffset = handle === 'start' ? startOffset : endOffset;
      const targetOffset = clampOffset(rawTargetOffset, minOffset, maxOffset);
      const targetX = -targetOffset * tickSpacing;

      stopContinuousHaptic();
      clearDebounceTimer();
      previousIndex.value = targetOffset;
      if (animated) {
        translateX.value = withTiming(targetX, { duration: 250 }, (done) => {
          if (done) {
            runOnJS(setWindowCenter)(targetOffset);
          }
        });
      } else {
        translateX.value = targetX;
        setWindowCenter(targetOffset);
      }
    },
    [
      startOffset,
      endOffset,
      minOffset,
      maxOffset,
      tickSpacing,
      translateX,
      previousIndex,
      stopContinuousHaptic,
      clearDebounceTimer,
    ]
  );

  const applyClampedRange = useCallback(
    (
      rawStartOffset: number,
      rawEndOffset: number,
      options: { animated?: boolean; forceNotify?: boolean } = {}
    ) => {
      const { animated = true, forceNotify = false } = options;
      const clamped = clampDateRangeOffsets(
        rawStartOffset,
        rawEndOffset,
        minOffset,
        maxOffset,
        minSpanDays
      );
      const nextStart = dayOffsetToDate(clamped.startOffset, todayTime);
      const nextEnd = dayOffsetToDate(clamped.endOffset, todayTime);
      const wasClamped =
        clamped.startOffset !== rawStartOffset || clamped.endOffset !== rawEndOffset;

      setStartDate(nextStart);
      setEndDate(nextEnd);

      const nextActiveOffset =
        activeHandle === 'start' ? clamped.startOffset : clamped.endOffset;
      const targetX = -nextActiveOffset * tickSpacing;

      stopContinuousHaptic();
      clearDebounceTimer();
      previousIndex.value = nextActiveOffset;
      if (animated) {
        translateX.value = withTiming(targetX, { duration: 250 }, (done) => {
          if (done) {
            runOnJS(setWindowCenter)(nextActiveOffset);
          }
        });
      } else {
        translateX.value = targetX;
        setWindowCenter(nextActiveOffset);
      }

      if (forceNotify || wasClamped) {
        emitChange(nextStart, nextEnd);
      }
    },
    [
      minOffset,
      maxOffset,
      minSpanDays,
      todayTime,
      activeHandle,
      tickSpacing,
      stopContinuousHaptic,
      clearDebounceTimer,
      previousIndex,
      translateX,
      emitChange,
    ]
  );

  const setRange = useCallback(
    (startInput: Date | string, endInput: Date | string) => {
      const sOffset = dateToDayOffset(normalizeDate(startInput), todayTime);
      const eOffset = dateToDayOffset(normalizeDate(endInput), todayTime);
      applyClampedRange(sOffset, eOffset, { animated: true, forceNotify: true });
    },
    [todayTime, applyClampedRange]
  );

  // Notify parent on mount if initial range had to be clamped to [minDate, maxDate]
  useEffect(() => {
    if (wasClampedOnMount) {
      emitChange(initialStartDate, initialEndDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-clamp range and active scroll position if minDate/maxDate bounds change after mount
  const prevBoundsRef = useRef({ minOffset, maxOffset });
  useEffect(() => {
    const prev = prevBoundsRef.current;
    if (prev.minOffset === minOffset && prev.maxOffset === maxOffset) {
      return;
    }
    prevBoundsRef.current = { minOffset, maxOffset };

    const clamped = clampDateRangeOffsets(
      startOffset,
      endOffset,
      minOffset,
      maxOffset,
      minSpanDays
    );
    if (clamped.startOffset !== startOffset || clamped.endOffset !== endOffset) {
      applyClampedRange(startOffset, endOffset, { animated: true, forceNotify: true });
    }
  }, [minOffset, maxOffset, startOffset, endOffset, minSpanDays, applyClampedRange]);

  // Sync external controlled range
  const prevRangePropRef = useRef(value);
  useEffect(() => {
    if (
      value?.start &&
      value?.end &&
      (value.start !== prevRangePropRef.current?.start ||
        value.end !== prevRangePropRef.current?.end)
    ) {
      prevRangePropRef.current = value;
      const s = normalizeDate(value.start);
      const e = normalizeDate(value.end);
      const key = `${formatDateString(s)}:${formatDateString(e)}`;

      const now = Date.now();
      const queue = pendingEchoRangesRef.current;
      let echoIdx = -1;
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i].key === key && now - queue[i].ts <= 1000) {
          echoIdx = i;
          break;
        }
      }
      if (echoIdx !== -1) {
        queue.splice(0, echoIdx + 1);
        return;
      }

      const sOffset = dateToDayOffset(s, todayTime);
      const eOffset = dateToDayOffset(e, todayTime);
      const clamped = clampDateRangeOffsets(
        sOffset,
        eOffset,
        minOffset,
        maxOffset,
        minSpanDays
      );
      const wasClamped =
        clamped.startOffset !== sOffset || clamped.endOffset !== eOffset;

      if (
        clamped.startOffset !== startOffset ||
        clamped.endOffset !== endOffset ||
        wasClamped
      ) {
        applyClampedRange(sOffset, eOffset, { animated: true, forceNotify: wasClamped });
      }
    }
  }, [
    value,
    todayTime,
    minOffset,
    maxOffset,
    minSpanDays,
    startOffset,
    endOffset,
    applyClampedRange,
  ]);

  const spanDays = Math.max(0, endOffset - startOffset);

  return {
    translateX,
    panGesture,
    startDate,
    endDate,
    startDateStr: formatDateString(startDate),
    endDateStr: formatDateString(endDate),
    startOffset,
    endOffset,
    spanDays,
    activeHandle,
    setActiveHandle,
    visibleTicks,
    theme,
    tickSpacing,
    rulerHeight,
    height,
    width,
    minOffset,
    maxOffset,
    scrollToHandle,
    setRange,
  };
}
