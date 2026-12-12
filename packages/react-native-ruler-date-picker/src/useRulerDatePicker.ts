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
  RulerDatePickerProps,
  ResolvedTick,
  ResolvedRulerTheme,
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
  useResolvedTheme,
} from './utils';
import { useHaptics } from './useHaptics';
import { useRulerTickReaction } from './useRulerTickReaction';

export interface UseRulerDatePickerReturn {
  // Animated values
  translateX: SharedValue<number>;
  panGesture: PanGesture;

  // Selected State
  selectedDate: Date;
  selectedDateStr: string;
  isTodaySelected: boolean;

  // Resolved ticks
  visibleTicks: ResolvedTick[];

  // Resolved Theme & Layout
  theme: ResolvedRulerTheme;
  tickSpacing: number;
  rulerHeight: number;
  height: number;
  width: number;
  minOffset: number;
  maxOffset: number;

  // Actions
  scrollToDate: (targetDate: Date | string, animated?: boolean) => void;
  resetToToday: (animated?: boolean) => void;
}

/**
 * Headless Hook encapsulating gesture physics, Reanimated 3 decay/snapping,
 * windowed tick resolution, and haptics for the Ruler Date Picker.
 */
export function useRulerDatePicker(
  props: RulerDatePickerProps = {}
): UseRulerDatePickerReturn {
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
    style,
  } = props;

  const bufferTicks = DEFAULTS.bufferTicks;
  const isHapticsEnabled = typeof haptics === 'boolean' ? haptics : (haptics?.enabled ?? true);
  const resolvedHapticTrigger = typeof haptics === 'object' ? haptics.onTrigger : undefined;
  const fastSwipeTickThreshold = (typeof haptics === 'object' ? haptics.fastSwipeTickThreshold : undefined) ?? DEFAULTS.fastSwipeTickThreshold;
  const continuousHapticIntervalMs = (typeof haptics === 'object' ? haptics.continuousHapticIntervalMs : undefined) ?? DEFAULTS.continuousHapticIntervalMs;
  const height = (style as any)?.height ?? DEFAULTS.height;

  // ── Resolved Theme ────────────────────────────────────────────────────────
  const theme = useResolvedTheme(propTheme);

  // ── Resolved Rules ────────────────────────────────────────────────────────
  const rules = useMemo(() => resolveTickRules(ticks), [ticks]);

  // ── Haptics ───────────────────────────────────────────────────────────────
  const { fireDiscreteHaptic, startContinuousHaptic, stopContinuousHaptic } =
    useHaptics({
      enableHaptics: isHapticsEnabled,
      onHapticTrigger: resolvedHapticTrigger,
      continuousHapticIntervalMs,
    });

  // ── Reference Time (Midnight Today) ───────────────────────────────────────
  const todayTime = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  // ── Bounds ────────────────────────────────────────────────────────────────
  const { minOffset, maxOffset } = useMemo(
    () => computeDayRange(todayTime, minDate, maxDate),
    [todayTime, minDate, maxDate]
  );

  // ── Initial Date Calculation (clamped to [minOffset, maxOffset]) ──────────
  const { initialDate, initialOffsetDays, wasClampedOnMount } = useMemo(() => {
    const raw = normalizeDate(value ?? defaultValue ?? new Date());
    const rawOffset = dateToDayOffset(raw, todayTime);
    const clampedOffset = clampOffset(rawOffset, minOffset, maxOffset);
    return {
      initialDate:
        clampedOffset === rawOffset ? raw : dayOffsetToDate(clampedOffset, todayTime),
      initialOffsetDays: clampedOffset,
      wasClampedOnMount: clampedOffset !== rawOffset,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skipInitialMountTickRef = useRef(wasClampedOnMount);

  // ── Animated Values ───────────────────────────────────────────────────────
  const translateX = useSharedValue(-initialOffsetDays * tickSpacing);
  const contextX = useSharedValue(0);
  const previousIndex = useSharedValue(initialOffsetDays);
  const isFastMode = useSharedValue(false);

  // ── State ─────────────────────────────────────────────────────────────────
  const [selectedDate, setSelectedDate] = useState<Date>(initialDate);
  const [selectedDateStr, setSelectedDateStr] = useState<string>(
    formatDateString(initialDate)
  );
  const [windowCenter, setWindowCenter] = useState<number>(initialOffsetDays);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const windowDimensions = useWindowDimensions();
  const width = props.width ?? windowDimensions.width;

  const windowSize = computeTickWindowSize(width, tickSpacing, bufferTicks);
  const selectedOffset = useMemo(
    () => dateToDayOffset(selectedDate, todayTime),
    [selectedDate, todayTime]
  );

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
        isOffsetSelected: (offset) => offset === selectedOffset,
      }),
    [
      windowCenter,
      windowSize,
      minOffset,
      maxOffset,
      todayTime,
      selectedOffset,
      rules,
      theme,
      tickWidth,
    ]
  );

  const pendingEchoDatesRef = useRef<Array<{ dateStr: string; ts: number }>>([]);

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearDebounceTimer, [clearDebounceTimer]);

  const emitOnChange = useCallback(
    (d: Date, dateStr: string) => {
      if (!onChange) return;
      const now = Date.now();
      const queue = pendingEchoDatesRef.current.filter(
        (entry) => now - entry.ts <= 1000
      );
      queue.push({ dateStr, ts: now });
      if (queue.length > 8) {
        queue.shift();
      }
      pendingEchoDatesRef.current = queue;
      onChange(d, dateStr);
    },
    [onChange]
  );

  // ── Tick Changed Callback ─────────────────────────────────────────────────
  const onTickChanged = useCallback(
    (index: number, enteringFastMode: boolean) => {
      if (skipInitialMountTickRef.current) {
        skipInitialMountTickRef.current = false;
        if (index === initialOffsetDays) {
          return;
        }
      }

      if (enteringFastMode) {
        startContinuousHaptic();
      } else {
        stopContinuousHaptic();
        fireDiscreteHaptic();
      }

      const d = dayOffsetToDate(index, todayTime);
      const dateStr = formatDateString(d);

      setSelectedDate(d);
      setSelectedDateStr(dateStr);

      setWindowCenter((prev) => {
        if (Math.abs(index - prev) >= 5) {
          return index;
        }
        return prev;
      });

      clearDebounceTimer();
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        emitOnChange(d, dateStr);
      }, debounceMs);
    },
    [
      todayTime,
      emitOnChange,
      clearDebounceTimer,
      debounceMs,
      initialOffsetDays,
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

      const d = dayOffsetToDate(index, todayTime);
      const dateStr = formatDateString(d);

      setSelectedDate(d);
      setSelectedDateStr(dateStr);
      setWindowCenter(index);

      emitOnChange(d, dateStr);
    },
    [
      todayTime,
      emitOnChange,
      clearDebounceTimer,
      stopContinuousHaptic,
      fireDiscreteHaptic,
    ]
  );

  const onAnimationSettledRef = useRef(onAnimationSettled);
  onAnimationSettledRef.current = onAnimationSettled;

  const notifyAnimationSettled = useCallback((index: number) => {
    onAnimationSettledRef.current(index);
  }, []);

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

  // ── Pan Gesture ───────────────────────────────────────────────────────────
  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .onStart(() => {
        contextX.value = translateX.value;
        runOnJS(clearDebounceTimer)();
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
    clearDebounceTimer,
    notifyAnimationSettled,
    isFastMode,
  ]);

  // ── Programmatic Control ──────────────────────────────────────────────────
  const scrollToDate = useCallback(
    (targetDate: Date | string, animated: boolean = true) => {
      const d = normalizeDate(targetDate);
      const offset = dateToDayOffset(d, todayTime);
      const clampedOffset = clampOffset(offset, minOffset, maxOffset);
      const targetX = -clampedOffset * tickSpacing;

      stopContinuousHaptic();
      if (animated) {
        translateX.value = withTiming(targetX, { duration: 250 }, (done) => {
          if (done) {
            runOnJS(onAnimationSettled)(clampedOffset);
          }
        });
      } else {
        translateX.value = targetX;
        onAnimationSettled(clampedOffset);
      }
    },
    [todayTime, minOffset, maxOffset, tickSpacing, translateX, stopContinuousHaptic, onAnimationSettled]
  );

  const resetToToday = useCallback(
    (animated: boolean = true) => {
      scrollToDate(new Date(todayTime), animated);
    },
    [scrollToDate, todayTime]
  );

  // Notify parent on mount when initial value had to be clamped to [minDate, maxDate]
  useEffect(() => {
    if (wasClampedOnMount) {
      emitOnChange(initialDate, formatDateString(initialDate));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-clamp selection and track position if minDate/maxDate bounds change after mount
  const prevBoundsRef = useRef({ minOffset, maxOffset });
  useEffect(() => {
    const prev = prevBoundsRef.current;
    if (prev.minOffset === minOffset && prev.maxOffset === maxOffset) {
      return;
    }
    prevBoundsRef.current = { minOffset, maxOffset };

    const currentOffset = dateToDayOffset(selectedDate, todayTime);
    const clampedOffset = clampOffset(currentOffset, minOffset, maxOffset);
    if (clampedOffset !== currentOffset) {
      scrollToDate(dayOffsetToDate(clampedOffset, todayTime), true);
    }
  }, [minOffset, maxOffset, selectedDate, todayTime, scrollToDate]);

  // ── Sync with external controlled value ───────────────────────────────────
  const prevValuePropRef = useRef(value);
  useEffect(() => {
    if (value !== undefined && value !== prevValuePropRef.current) {
      prevValuePropRef.current = value;
      const target = normalizeDate(value);
      const targetStr = formatDateString(target);

      const now = Date.now();
      const queue = pendingEchoDatesRef.current;
      let echoIdx = -1;
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i].dateStr === targetStr && now - queue[i].ts <= 1000) {
          echoIdx = i;
          break;
        }
      }
      if (echoIdx !== -1) {
        queue.splice(0, echoIdx + 1);
        return;
      }

      if (targetStr !== formatDateString(selectedDate)) {
        scrollToDate(target, true);
      }
    }
  }, [value, selectedDate, scrollToDate]);

  const isTodaySelected = useMemo(() => {
    return selectedDateStr === formatDateString(new Date(todayTime));
  }, [selectedDateStr, todayTime]);

  return {
    translateX,
    panGesture,
    selectedDate,
    selectedDateStr,
    isTodaySelected,
    visibleTicks,
    theme,
    tickSpacing,
    rulerHeight,
    height,
    width,
    minOffset,
    maxOffset,
    scrollToDate,
    resetToToday,
  };
}
