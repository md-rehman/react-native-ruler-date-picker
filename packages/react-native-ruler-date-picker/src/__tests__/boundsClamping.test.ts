// Hook tests verifying mount & reactive minDate/maxDate clamping for single and range pickers

const states: unknown[] = [];
const refs: Array<{ current: unknown }> = [];
const effects: Array<{ fn: () => void | (() => void); deps?: unknown[] }> = [];
let stateCursor = 0;
let refCursor = 0;
let effectCursor = 0;

function resetHookCursors() {
  stateCursor = 0;
  refCursor = 0;
  effectCursor = 0;
}

function clearHookState() {
  states.length = 0;
  refs.length = 0;
  effects.length = 0;
  resetHookCursors();
}

function flushEffects() {
  for (const eff of effects) {
    eff.fn();
  }
}

jest.mock('react', () => ({
  useState: (initial: unknown) => {
    const idx = stateCursor++;
    if (!(idx in states)) {
      states[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    }
    const setter = (valOrUpdater: unknown) => {
      states[idx] =
        typeof valOrUpdater === 'function'
          ? (valOrUpdater as (prev: unknown) => unknown)(states[idx])
          : valOrUpdater;
    };
    return [states[idx], setter];
  },
  useRef: (initial: unknown) => {
    const idx = refCursor++;
    if (!(idx in refs)) {
      refs[idx] = { current: initial };
    }
    return refs[idx];
  },
  useMemo: (factory: () => unknown) => factory(),
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
    const idx = effectCursor++;
    const prev = effects[idx];
    const changed =
      !prev ||
      !deps ||
      !prev.deps ||
      deps.length !== prev.deps.length ||
      deps.some((d, i) => !Object.is(d, prev.deps![i]));
    if (changed) {
      effects[idx] = { fn, deps };
    } else {
      effects[idx] = { fn: () => {}, deps };
    }
  },
}));

jest.mock('react-native', () => ({
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  Platform: { OS: 'ios' },
  StyleSheet: {
    create: <T>(styles: T) => styles,
  },
  View: 'View',
  Text: 'Text',
}));

jest.mock('react-native-reanimated', () => ({
  useSharedValue: (initial: number) => {
    const idx = refCursor++;
    if (!(idx in refs)) {
      refs[idx] = { current: { value: initial } };
    }
    return refs[idx].current;
  },
  useAnimatedReaction: () => {},
  withTiming: (toValue: number, _config?: unknown, cb?: (done: boolean) => void) => {
    cb?.(true);
    return toValue;
  },
  withDecay: (cfg: unknown) => cfg,
  runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
}));

jest.mock('react-native-gesture-handler', () => {
  const chain = () => {
    const obj = {
      onStart: () => obj,
      onUpdate: () => obj,
      onEnd: () => obj,
    };
    return obj;
  };
  return {
    Gesture: {
      Pan: chain,
    },
  };
});

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));

import { useRulerDatePicker } from '../useRulerDatePicker';
import { useRulerDateRangePicker } from '../useRulerDateRangePicker';
import { dayOffsetToDate, formatDateString, normalizeDate } from '../utils';

function getTodayAtMidnight() {
  return normalizeDate(new Date());
}

describe('Out-of-bounds clamping in picker hooks', () => {
  beforeEach(() => {
    clearHookState();
  });

  describe('useRulerDatePicker', () => {
    it('clamps initial value > maxDate on mount, aligns translateX, renders ticks, and notifies onChange', () => {
      const todayTime = getTodayAtMidnight().getTime();
      const minDate = dayOffsetToDate(-10, todayTime);
      const maxDate = dayOffsetToDate(-4, todayTime);
      const outOfRangeValue = dayOffsetToDate(0, todayTime);
      const onChange = jest.fn();

      resetHookCursors();
      const result = useRulerDatePicker({
        value: outOfRangeValue,
        minDate,
        maxDate,
        tickSpacing: 26,
        width: 360,
        onChange,
      });
      flushEffects();

      expect(result.selectedDateStr).toBe(formatDateString(maxDate));
      expect(result.translateX.value).toBe(-(-4) * 26);
      expect(result.visibleTicks.length).toBeGreaterThan(0);
      expect(result.visibleTicks.some((t) => t.dateStr === formatDateString(maxDate))).toBe(true);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(expect.any(Date), formatDateString(maxDate));
    });

    it('clamps initial value < minDate on mount and aligns translateX to minOffset', () => {
      const todayTime = getTodayAtMidnight().getTime();
      const minDate = dayOffsetToDate(5, todayTime);
      const maxDate = dayOffsetToDate(15, todayTime);
      const outOfRangeValue = dayOffsetToDate(0, todayTime);
      const onChange = jest.fn();

      resetHookCursors();
      const result = useRulerDatePicker({
        value: outOfRangeValue,
        minDate,
        maxDate,
        tickSpacing: 24,
        width: 360,
        onChange,
      });
      flushEffects();

      expect(result.selectedDateStr).toBe(formatDateString(minDate));
      expect(result.translateX.value).toBe(-5 * 24);
      expect(onChange).toHaveBeenCalledWith(expect.any(Date), formatDateString(minDate));
    });

    it('re-clamps selection and scroll position when maxDate tightens after mount', () => {
      const todayTime = getTodayAtMidnight().getTime();
      const minDate = dayOffsetToDate(-10, todayTime);
      const initialMax = dayOffsetToDate(10, todayTime);
      const tighterMax = dayOffsetToDate(-2, todayTime);
      const onChange = jest.fn();

      // Mount with today (offset 0) inside [-10, 10]
      resetHookCursors();
      useRulerDatePicker({
        value: dayOffsetToDate(0, todayTime),
        minDate,
        maxDate: initialMax,
        tickSpacing: 24,
        width: 360,
        onChange,
      });
      flushEffects();
      expect(onChange).not.toHaveBeenCalled();

      // Tighten maxDate to today - 2
      resetHookCursors();
      useRulerDatePicker({
        value: dayOffsetToDate(0, todayTime),
        minDate,
        maxDate: tighterMax,
        tickSpacing: 24,
        width: 360,
        onChange,
      });
      flushEffects();

      // Re-read state after effect updated selectedDate & translateX
      resetHookCursors();
      const updated = useRulerDatePicker({
        value: dayOffsetToDate(0, todayTime),
        minDate,
        maxDate: tighterMax,
        tickSpacing: 24,
        width: 360,
        onChange,
      });

      expect(updated.selectedDateStr).toBe(formatDateString(tighterMax));
      expect(updated.translateX.value).toBe(-(-2) * 24);
      expect(onChange).toHaveBeenCalledWith(expect.any(Date), formatDateString(tighterMax));
    });
  });

  describe('useRulerDateRangePicker', () => {
    it('clamps out-of-bounds initial range on mount, keeps ticks visible, and notifies onChange', () => {
      const todayTime = getTodayAtMidnight().getTime();
      const minDate = dayOffsetToDate(-10, todayTime);
      const maxDate = dayOffsetToDate(-3, todayTime);
      const onChange = jest.fn();

      resetHookCursors();
      const result = useRulerDateRangePicker({
        value: {
          start: dayOffsetToDate(0, todayTime),
          end: dayOffsetToDate(5, todayTime),
        },
        minDate,
        maxDate,
        minSpanDays: 2,
        tickSpacing: 24,
        width: 360,
        onChange,
      });
      flushEffects();

      expect(result.startDateStr).toBe(formatDateString(dayOffsetToDate(-5, todayTime)));
      expect(result.endDateStr).toBe(formatDateString(maxDate));
      expect(result.translateX.value).toBe(-(-5) * 24);
      expect(result.visibleTicks.length).toBeGreaterThan(0);
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('clamps setRange() calls and dynamic bound tightening', () => {
      const todayTime = getTodayAtMidnight().getTime();
      const minDate = dayOffsetToDate(-5, todayTime);
      const maxDate = dayOffsetToDate(5, todayTime);
      const onChange = jest.fn();

      resetHookCursors();
      const hook = useRulerDateRangePicker({
        value: {
          start: dayOffsetToDate(-1, todayTime),
          end: dayOffsetToDate(2, todayTime),
        },
        minDate,
        maxDate,
        minSpanDays: 2,
        tickSpacing: 24,
        width: 360,
        onChange,
      });
      flushEffects();

      // Imperative setRange outside [minDate, maxDate]
      hook.setRange(dayOffsetToDate(8, todayTime), dayOffsetToDate(12, todayTime));

      resetHookCursors();
      const afterSetRange = useRulerDateRangePicker({
        value: {
          start: dayOffsetToDate(-1, todayTime),
          end: dayOffsetToDate(2, todayTime),
        },
        minDate,
        maxDate,
        minSpanDays: 2,
        tickSpacing: 24,
        width: 360,
        onChange,
      });

      expect(afterSetRange.startDateStr).toBe(formatDateString(dayOffsetToDate(3, todayTime)));
      expect(afterSetRange.endDateStr).toBe(formatDateString(maxDate));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startString: formatDateString(dayOffsetToDate(3, todayTime)),
          endString: formatDateString(maxDate),
          spanDays: 2,
        })
      );

      // Tighten maxDate to +1
      const tighterMax = dayOffsetToDate(1, todayTime);
      resetHookCursors();
      useRulerDateRangePicker({
        value: {
          start: dayOffsetToDate(-1, todayTime),
          end: dayOffsetToDate(2, todayTime),
        },
        minDate,
        maxDate: tighterMax,
        minSpanDays: 2,
        tickSpacing: 24,
        width: 360,
        onChange,
      });
      flushEffects();

      resetHookCursors();
      const afterTighten = useRulerDateRangePicker({
        value: {
          start: dayOffsetToDate(-1, todayTime),
          end: dayOffsetToDate(2, todayTime),
        },
        minDate,
        maxDate: tighterMax,
        minSpanDays: 2,
        tickSpacing: 24,
        width: 360,
        onChange,
      });

      expect(afterTighten.startDateStr).toBe(formatDateString(dayOffsetToDate(-1, todayTime)));
      expect(afterTighten.endDateStr).toBe(formatDateString(tighterMax));
    });
  });
});
