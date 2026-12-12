import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { c, f, themed } from './theme';
import { capital, CSS_EASE_OUT, Tick, useLang } from './ui';

// The moment between the sign-in and Home (12 Dec, Devansh): a cover over the whole screen, "Making Sakhi yours",
// three lines ticking in turn and a bar filling, then it fades into Home. About 2 s; shorter and still with reduced
// motion. Shown once per sign-in, never on an ordinary app start.

const T = {
  en: {
    first: 'Making Sakhi yours',
    back: (n: string) => `Welcome back${n ? `, ${n}` : ''}`,
    sub: 'Getting your day ready',
    rows: ['Your food plan', "Your baby's vaccines", 'Your daily care'],
  },
  hi: {
    first: 'सखी को आपके लिए तैयार कर रहे हैं',
    back: (n: string) => `फिर से स्वागत है${n ? `, ${n}` : ''}`,
    sub: 'आपका दिन तैयार हो रहा है',
    rows: ['आपके खाने का प्लान', 'बच्चे के टीके', 'आपकी रोज़ की देखभाल'],
  },
};

const STEP = 380; // a line ticks every 380 ms, from 300 ms
const SHOW = 2000; // then the cover fades (300 ms) and is gone

export function Ready({ name, returning, onDone }: { name: string; returning: boolean; onDone: () => void }) {
  const t = T[useLang()];
  const still = useReducedMotion();
  const [ticked, setTicked] = useState(still ? 3 : 0);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const timers = [
      ...(still ? [] : [0, 1, 2].map((i) => setTimeout(() => setTicked(i + 1), 300 + i * STEP))),
      setTimeout(() => setLeaving(true), still ? 1200 : SHOW),
      setTimeout(onDone, (still ? 1200 : SHOW) + 320),
    ];
    return () => timers.forEach(clearTimeout);
  }, [still, onDone]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.cover, mo.fade, leaving && mo.gone]}
      accessibilityLiveRegion="polite" accessibilityLabel={returning ? t.back(capital(name)) : t.first}>
      <View style={s.body}>
        <Animated.View style={[s.head, !still && mo.rise]}>
          <Text style={s.title}>{returning ? t.back(capital(name)) : t.first}</Text>
          <Text style={s.sub}>{t.sub}</Text>
        </Animated.View>
        <View style={s.rows}>
          {t.rows.map((r, i) => (
            <View key={r} style={[s.row, i >= ticked && s.waiting]}>
              <Tick on={i < ticked} color={c.sage} size={14} />
              <Text style={s.rowText}>{r}</Text>
            </View>
          ))}
        </View>
        <View style={s.track}>
          <Animated.View style={[s.bar, still ? s.full : mo.fill]} />
        </View>
      </View>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  cover: { backgroundColor: c.bg, zIndex: 100, alignItems: 'center', justifyContent: 'center', padding: 32 },
  body: { width: '100%', maxWidth: 320, gap: 28 },
  head: { gap: 6 },
  title: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink, letterSpacing: -0.48 },
  sub: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.muted },
  rows: { gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  waiting: { opacity: 0.4 },
  rowText: { fontFamily: f.medium, fontSize: 16, lineHeight: 22, color: c.ink },
  track: { height: 6, borderRadius: 3, backgroundColor: c.sand, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: c.rose, width: '0%' },
  full: { width: '100%' },
}));

const mo = themed(() => css.create({
  fade: { transitionProperty: 'opacity', transitionDuration: '300ms', transitionTimingFunction: CSS_EASE_OUT, opacity: 1 },
  gone: { opacity: 0 },
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 12 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT,
  },
  fill: {
    animationName: { from: { width: '0%' }, to: { width: '100%' } },
    animationDuration: '1700ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'forwards', animationDelay: '150ms',
  },
}));
