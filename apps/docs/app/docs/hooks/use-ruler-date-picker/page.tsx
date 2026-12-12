import React from 'react';
import type { Metadata } from 'next';
import {
  DocHeader,
  Callout,
  CodeBlock,
  PropsTable,
  DocPagination,
} from '../../../components/DocElements/DocElements';

import InlinePlayground from '../../../components/InlinePlayground/InlinePlayground';

export const metadata: Metadata = {
  title: 'useRulerDatePicker Hook | react-native-ruler-date-picker',
  description: 'Headless hook managing Reanimated 3 decay physics, snapping, and tick windowing.',
};

export default function UseRulerDatePickerPage() {
  const currentHref = '/docs/hooks/use-ruler-date-picker';

  const headlessJsx = `import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useRulerDatePicker, Tick } from 'react-native-ruler-date-picker';

export function CustomRuler() {
  const [selectedDate, setSelectedDate] = useState(new Date());

  const {
    panGesture,
    translateX,
    selectedDateStr,
    visibleTicks,
    tickSpacing,
    rulerHeight,
    width,
    resetToToday,
    theme,
  } = useRulerDatePicker({
    value: selectedDate,
    tickSpacing: 28,
    onChange: (date) => setSelectedDate(date),
  });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Selected: {selectedDateStr}</Text>

      <GestureDetector gesture={panGesture}>
        <View style={[styles.viewport, { height: rulerHeight }]}>
          <View style={styles.centerPin} />
          <Animated.View style={[{ left: width / 2 }, styles.ticksTrack, animatedStyle]}>
            {visibleTicks.map((tick) => (
              <Tick
                key={tick.offset}
                tick={tick}
                tickSpacing={tickSpacing}
                rulerHeight={rulerHeight}
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>

      <TouchableOpacity onPress={() => resetToToday(true)} style={styles.button}>
        <Text style={styles.buttonText}>Today</Text>
      </TouchableOpacity>
    </View>
  );
}`;

  return (
    <div>
      <DocHeader
        category="Hooks"
        badge="#headless"
        title="useRulerDatePicker"
        description="The headless engine powering RulerDatePicker. Provides low-level Reanimated 3 shared values, gesture physics, and programmatic scroll methods."
      />

      <section style={{ marginBottom: 40 }}>
        <h2>1. Why Headless?</h2>
        <p>
          If our pre-packaged compound components do not match your exact creative vision (e.g. a vertical timeline, a circular dial, or a carousel overlay), <code>useRulerDatePicker</code> gives you raw physics and windowing math with zero layout assumptions.
        </p>

        <InlinePlayground
          title="Headless Hook Preview (useRulerDatePicker)"
          type="headless"
          jsxCode={headlessJsx}
          props={{
            tickSpacing: 28,
            rulerHeight: 64,
          }}
        />
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2>2. Hook Parameters</h2>

        <PropsTable
          data={[
            {
              name: 'value / defaultValue',
              type: 'Date | string',
              description: 'Controlled or initial selected date.',
            },
            {
              name: 'onChange',
              type: '(date: Date, dateString: string) => void',
              description: 'Callback executed whenever snap alignment settles on a new day offset.',
            },
            {
              name: 'minDate / maxDate',
              type: 'Date | string',
              description: 'Optional date boundary clamps.',
            },
            {
              name: 'ticks',
              type: "'calendar' | 'metric' | 'minimal' | TickRule[]",
              default: "'calendar'",
              description: 'Graduation rule preset or custom TickRule array.',
            },
            {
              name: 'tickSpacing',
              type: 'number',
              default: '24',
              description: 'Pixel distance between adjacent day graduations.',
            },
            {
              name: 'tickWidth',
              type: 'number',
              default: '3',
              description: 'Base width of tick bars in pixels.',
            },
            {
              name: 'width / rulerHeight',
              type: 'number',
              default: 'Window width / 60',
              description: 'Viewport width and track height in pixels.',
            },
            {
              name: 'theme',
              type: 'RulerTheme',
              default: 'auto (system)',
              description: 'Theme token overrides.',
            },
            {
              name: 'haptics',
              type: 'boolean | HapticConfig',
              default: 'true',
              description: 'Haptic feedback configuration.',
            },
            {
              name: 'debounceMs',
              type: 'number',
              default: '100',
              description: 'Debounce duration in ms for onChange during continuous scrolling.',
            },
          ]}
        />
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2>3. Return Signature</h2>

        <PropsTable
          data={[
            {
              name: 'translateX',
              type: 'SharedValue<number>',
              description: 'Continuous Reanimated 3 horizontal pixel translation value.',
            },
            {
              name: 'panGesture',
              type: 'PanGesture',
              description: 'Configured Gesture Handler with decay velocity physics and snap interpolation.',
            },
            {
              name: 'selectedDate',
              type: 'Date',
              description: 'Currently selected Date object.',
            },
            {
              name: 'selectedDateStr',
              type: 'string',
              description: 'Formatted local YYYY-MM-DD string of currently centered date.',
            },
            {
              name: 'isTodaySelected',
              type: 'boolean',
              description: 'True when the currently centered date is today.',
            },
            {
              name: 'visibleTicks',
              type: 'ResolvedTick[]',
              description: 'Array of resolved ticks currently visible in the calculated viewport window.',
            },
            {
              name: 'theme',
              type: 'ResolvedRulerTheme',
              description: 'Resolved Light/Dark theme palette merged with overrides.',
            },
            {
              name: 'tickSpacing / rulerHeight / height / width',
              type: 'number',
              description: 'Resolved layout dimensions used by the track and ticks.',
            },
            {
              name: 'minOffset / maxOffset',
              type: 'number',
              description: 'Resolved day-offset scroll bounds.',
            },
            {
              name: 'scrollToDate',
              type: '(targetDate: Date | string, animated?: boolean) => void',
              description: 'Imperatively scroll and snap the ruler to any arbitrary date.',
            },
            {
              name: 'resetToToday',
              type: '(animated?: boolean) => void',
              description: 'Smoothly spring the ruler back to today.',
            },
          ]}
        />
      </section>

      <DocPagination currentHref={currentHref} />
    </div>
  );
}
