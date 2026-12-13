// Shared by every screen: press feedback, the icon set, haptics, motion constants, and the language.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, useColorScheme, View, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  css, cubicBezier, Easing, makeMutable, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { c, f, scheme, themed, type Scheme } from './theme';

// ---- One tiny shared store (no state library; plan/02): a value, its setter, and the hook that re-renders ----
export function store<T>(init: T) {
  let value = init;
  const subs = new Set<() => void>();
  const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      subs.forEach((f) => f());
    },
    useValue: () => useSyncExternalStore(subscribe, () => value),
  };
}

// ---- Light or dark (9 Dec): the app follows the phone's own light/dark setting; the moon in the header switches it by
// hand, and her choice is kept on the phone. The root layout swaps the palette (theme.ts) and draws the app again. ----
type ThemeMode = 'auto' | 'light' | 'dark';
const THEME_KEY = 'sakhi.theme';
const themeStore = store<ThemeMode>('auto');
const themeLoaded = store(false);
AsyncStorage.getItem(THEME_KEY)
  .then((v) => (v === 'light' || v === 'dark') && themeStore.set(v))
  .catch(() => {})
  .finally(() => themeLoaded.set(true));
export const useThemeLoaded = () => themeLoaded.useValue();

// The scheme to draw now: her choice, else the phone's. The phone's is read only while the app is in front (13 Dec:
// iOS flips light/dark for a moment in the background, for its app-switcher pictures, and the whole app was drawn
// again: Talk closed in the middle of an answer).
export function useScheme(): Scheme {
  const mode = themeStore.useValue();
  const now = useColorScheme();
  const [front, setFront] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setFront(st === 'active'));
    return () => sub.remove();
  }, []);
  const [phone, setPhone] = useState(now);
  if (front && now !== phone) setPhone(now);
  return mode === 'auto' ? (phone === 'dark' ? 'dark' : 'light') : mode;
}

// The moon in the header: dark now, or light again.
export function NightToggle() {
  const dark = useScheme() === 'dark';
  const hi = useLang() === 'hi';
  const flip = () => {
    const next: ThemeMode = dark ? 'light' : 'dark';
    AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
    themeStore.set(next);
  };
  return (
    <PressScale onPress={flip} role="switch" checked={dark}
      label={hi ? (dark ? 'हल्की स्क्रीन करो' : 'गहरी स्क्रीन करो (रात के लिए)') : (dark ? 'Switch to light' : 'Switch to dark (for the night)')}
      style={[hero.moon, dark && hero.moonOn]}>
      <Icon name="moon" size={18} color={dark ? c.roseD : c.muted} fill={dark ? c.roseD : undefined} />
    </PressScale>
  );
}

// ---- Language: Hindi (Devanagari) or English, one switch for the whole app; never Hinglish ----
// The screens follow this switch; Sakhi's voice follows the language she speaks (the server detects it each turn).
export type Lang = 'en' | 'hi';
const langStore = store<Lang>('en'); // a new user starts in English (9 Dec); the हिं pill on every screen switches
export const setLang = langStore.set;
// A name as she typed it, shown with a capital first letter ("sakshi" → "Sakshi"); Devanagari has no case.
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const getLang = langStore.get; // for calls made outside a screen (api.ts)
export const useLang = langStore.useValue;

// ---- Today's counts: Ghar and Baby show the same feeds, wees and poos ----
// Kept on this phone for her and for today (13 Dec: in memory only, an app restart wiped her ticks and counts).
// shortcut: on the phone, not the server, and a new day starts at the next app start; POST /api/log (plan/05) later.
export type Today = { feeds: number; wees: number; poos: number; lastFeed: number | null };
const NO_DAY: Today = { feeds: 0, wees: 0, poos: 0, lastFeed: null };
const todayStore = store<Today>(NO_DAY);
const DAY_KEY = 'sakhi.today';
let dayOf = ''; // whose day this is (her sid)
const dayNow = () => new Date().toDateString();
const keepDay = () =>
  AsyncStorage.setItem(DAY_KEY, JSON.stringify({ who: dayOf, day: dayNow(), counts: todayStore.get(), taken: takenStore.get() }))
    .catch(() => {});
// Signed in (api.ts): her day back if it is today's and hers; else a fresh one. Signed out: '' clears it.
export async function loadDay(sid: string) {
  dayOf = sid;
  const raw = sid ? await AsyncStorage.getItem(DAY_KEY).catch(() => null) : null;
  let d: { who?: string; day?: string; counts?: Today; taken?: string[] } | null = null;
  try {
    d = raw ? JSON.parse(raw) : null;
  } catch {}
  const mine = d && d.who === sid && d.day === dayNow();
  todayStore.set(mine ? { ...NO_DAY, ...d!.counts } : NO_DAY);
  takenStore.set(mine ? (d!.taken ?? []) : []);
}
export const addToday = (k: 'feeds' | 'wees' | 'poos') => {
  const now = todayStore.get();
  todayStore.set({ ...now, [k]: now[k] + 1, ...(k === 'feeds' ? { lastFeed: Date.now() } : {}) });
  keepDay();
};
export const useToday = todayStore.useValue;
// Her tablets ticked today (Ghar's Today's care, or "calcium le li" in Talk), on this phone.
const takenStore = store<string[]>([]);
export const useTaken = takenStore.useValue;
export const setTaken = (ids: string[]) => {
  takenStore.set(ids);
  keepDay();
};
export const addTaken = (ids: string[]) => setTaken([...new Set([...takenStore.get(), ...ids])]);

// Which choice she ate, per meal time, today: the plan on Ghar and a meal's own page share it.
// ponytail: on this phone for today only, until a meals log (plan/05 `logs`) keeps them.
const eatenStore = store<Record<string, string>>({});
export const useEaten = eatenStore.useValue;
export const getEaten = eatenStore.get;
export const setEaten = (slot: string, meal: string | null) => {
  const next = { ...eatenStore.get() };
  if (meal) next[slot] = meal;
  else delete next[slot];
  eatenStore.set(next);
};

// Numbers a call button may dial directly (the server's danger replies name them).
export const TEL = new Set(['108', '102', '112', '14416', '181', '1800116117']); // the last: AIIMS poisons centre

// ---- Time words: the same steps as the server's since() (days to 6 weeks, then weeks, months, years) ----
// Postpartum does not end at day 42: recovery runs for months, so the app keeps counting.
export function age(day: number, l: Lang) {
  const [n, en, hi] =
    day <= 42 ? [day, 'day', 'दिन'] : day < 91 ? [Math.floor(day / 7), 'week', 'हफ़्ते']
    : day < 730 ? [Math.floor(day / 30), 'month', 'महीने'] : [Math.floor(day / 365), 'year', 'साल'];
  return { n, unit: l === 'hi' ? hi : n === 1 ? en : `${en}s` };
}

// The baby's month of life, in 30-day blocks with no last one: days 1-30 are month 1, 31-60 month 2, and on.
// Ghar's ring and Safar's calendar both show this month, so neither has an end point.
export function monthOfLife(day: number, l: Lang) {
  const i = day <= 0 ? 0 : Math.floor((day - 1) / 30);
  const n = i + 1;
  const name = l === 'hi' ? `${['पहला', 'दूसरा', 'तीसरा', 'चौथा'][i] ?? `${n}वाँ`} महीना` : `Month ${n}`;
  return { first: i * 30 + 1, last: i * 30 + 30, name };
}

// "In 32 days" up to two months away, then "in about N months".
export function later(days: number, l: Lang) {
  if (days <= 0) return l === 'hi' ? 'आज' : 'today';
  if (days < 60) return l === 'hi' ? `${days} दिन बाद` : days === 1 ? 'tomorrow' : `in ${days} days`;
  const m = Math.round(days / 30);
  return l === 'hi' ? `${m} महीने बाद` : `in ${m} months`;
}

// ---- Text boxes: no browser focus ring ----
// On the web the browser rings a focused <input>, which boxed the number inside the +91 field; a phone draws none.
// Web only ('none' is not a React Native outline style, so its types refuse it).
export const NO_RING = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as unknown as TextStyle;

// ---- Motion (animate-expo): one curve everywhere ----
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const CSS_EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

// Arrival: a block rises 24 px into place on a soft spring (a touch of overshoot), 70 ms after the one above it.
// It plays every time the screen comes into view, not only the first time, so coming back to a tab feels alive.
// `from="right"` deals a card in from the side with a small turn (the food plan's sticky notes).
// Reduced motion: a plain fade, no travel, no overshoot.
const ARRIVE = { duration: 620, dampingRatio: 0.72 };
export function Rise({ i = 0, from = 'up', style, children }: {
  i?: number; from?: 'up' | 'right'; style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  const p = useSharedValue(0);
  const still = useReducedMotion();
  useFocusEffect(
    useCallback(() => {
      p.set(0);
      p.set(withDelay(i * 70, withSpring(1, still ? { duration: 200, dampingRatio: 1 } : ARRIVE)));
    }, [i, p, still]),
  );
  const look = useAnimatedStyle(() => {
    const v = p.get();
    const away = 1 - v;
    if (still) return { opacity: Math.min(1, v) };
    return {
      opacity: Math.min(1, v * 2),
      transform: from === 'up'
        ? [{ translateY: away * 24 }, { scale: 0.97 + 0.03 * v }]
        : [{ translateX: away * 56 }, { rotate: `${away * 6}deg` }],
    };
  });
  return <Animated.View style={[style, look]}>{children}</Animated.View>;
}

// Haptics are a bonus, never the only feedback; the web has none.
export const buzz = (kind: 'tick' | 'step') => {
  if (Platform.OS === 'web') return;
  (kind === 'tick' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light) : Haptics.selectionAsync()).catch(() => {});
};

// ---- Glass, for controls only (never under body text: it lowers contrast in sunlight) ----
// iOS 26: Apple's own Liquid Glass. Older iPhones and the web: a real blur. Android: a frosted look-alike
// (translucent white and a light edge), because its blur is still experimental and needs the whole screen wrapped.
const LIQUID = Platform.OS === 'ios' && isLiquidGlassAvailable();
export function Glass({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  if (LIQUID) return <GlassView glassEffectStyle="regular" style={[style, glass.clip]}>{children}</GlassView>;
  if (Platform.OS === 'android') return <View style={[style, glass.frost]}>{children}</View>;
  return (
    <BlurView intensity={50} tint={scheme() === 'dark' ? (Platform.OS === 'ios' ? 'systemThinMaterialDark' : 'dark') : (Platform.OS === 'ios' ? 'systemThinMaterialLight' : 'light')}
      style={[style, glass.clip, glass.edge]}>
      {children}
    </BlurView>
  );
}
const glass = themed(() => StyleSheet.create({
  clip: { overflow: 'hidden' },
  edge: { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: c.glassEdge, backgroundColor: c.glassFill },
  frost: {
    overflow: 'hidden', backgroundColor: c.frost, borderWidth: 1, borderColor: c.frostEdge,
    elevation: 3,
  },
}));

// The floating glass tab bar (68 high on the web; the platform's own on a phone) and the Sakhi orb cover the bottom
// of each tab: scroll content ends this far up, so nothing hides under them.
export const TAB_BAR_H = 68;
export function useTabSpace() {
  return useSafeAreaInsets().bottom + TAB_BAR_H + 36;
}

// The tab bar steps aside while she reads: scrolling down slides it away, scrolling up (or reaching the top) brings
// it back. 0 = shown, 1 = hidden; the bar reads `tabBarHidden` on the UI thread, so no React render per scroll frame.
export const tabBarHidden = makeMutable(0);
const tabBarGoal = makeMutable(0);
// The same decision for React: the phone's native tab bar is hidden with a prop (`hidden` on NativeTabs, which iOS
// and Android slide away themselves), so it needs a value React re-renders on. Changes only when the goal flips.
const barStore = store(false);
export const useTabBarHidden = barStore.useValue;
const setBar = (hidden: boolean) => barStore.set(hidden);
function goal(hidden: boolean) {
  'worklet';
  if (tabBarGoal.get() === Number(hidden)) return;
  tabBarGoal.set(Number(hidden));
  tabBarHidden.set(withTiming(Number(hidden), { duration: hidden ? 220 : 240, easing: EASE_OUT }));
  scheduleOnRN(setBar, hidden);
}
// From React (a tab coming into view): show it.
export const showTabBar = () => {
  tabBarGoal.set(0);
  tabBarHidden.set(withTiming(0, { duration: 240, easing: EASE_OUT }));
  setBar(false);
};
// From React: a sheet drawn inside the screen (the web's phone frame) has it step aside while it is open.
export const hideTabBar = () => {
  tabBarGoal.set(1);
  tabBarHidden.set(withTiming(1, { duration: 220, easing: EASE_OUT }));
  setBar(true);
};
// Every tab screen: its main scroll hides the bar on the way down and shows it on the way up or at the top; coming
// back to the tab shows it. `scrollY`: also keep how far she has scrolled (Ghar's top bar shrinks with it).
export function useTabScroll(scrollY?: SharedValue<number>) {
  const last = useSharedValue(0);
  useFocusEffect(useCallback(() => showTabBar(), []));
  return useAnimatedScrollHandler((e) => {
    const y = e.contentOffset.y;
    const dy = y - last.get();
    last.set(y);
    scrollY?.set(y);
    if (y < 40 || dy < -6) goal(false);
    else if (dy > 6) goal(true);
  });
}

// Press feedback: 3% smaller in 120 ms on press-in, back on release. Same on Android and iOS (no ripple).
// `glass`: a glass layer behind the content (header buttons), in place of the style's own background.
export function PressScale({
  onPress, children, style, outer, label, role = 'button', checked, disabled, glass: isGlass,
}: {
  onPress: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  outer?: StyleProp<ViewStyle>;
  label?: string;
  role?: 'button' | 'checkbox' | 'switch' | 'link';
  checked?: boolean;
  disabled?: boolean;
  glass?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
  const radius = isGlass ? StyleSheet.flatten(style)?.borderRadius : undefined;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'checkbox' || role === 'switch' ? { checked, disabled } : { disabled }}
      pressRetentionOffset={16}
      hitSlop={6}
      style={outer}
    >
      <Animated.View style={[style, isGlass && press.clear, press.base, pressed && press.on]}>
        {/* zIndex -1: behind the icon on the web too, where an absolute layer otherwise paints over its siblings */}
        {isGlass && <Glass style={[StyleSheet.absoluteFill, { borderRadius: radius, zIndex: -1 }]} />}
        {children}
      </Animated.View>
    </Pressable>
  );
}

// A tick fills with colour, the check grows in from 60% and the circle pops (1.2x and back, 320 ms): a small reward.
// Teal for a task done (Ghar), rose for an answer chosen (first run).
export function Tick({ on, color = c.teal, size = 14 }: { on: boolean; color?: string; size?: number }) {
  return (
    <Animated.View style={[press.tick, on && { backgroundColor: color, borderColor: color }, on && press.pop]}>
      <Animated.View style={[press.check, on && press.checkOn]}>
        <Icon name="check" size={size} color="#FFFFFF" />
      </Animated.View>
    </Animated.View>
  );
}

const press = themed(() => css.create({
  tick: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: c.rose, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'transparent',
    transitionProperty: ['backgroundColor', 'borderColor'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  check: {
    opacity: 0, transform: [{ scale: 0.6 }],
    transitionProperty: ['opacity', 'transform'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  checkOn: { opacity: 1, transform: [{ scale: 1 }] },
  pop: {
    animationName: { '0%': { transform: [{ scale: 1 }] }, '45%': { transform: [{ scale: 1.2 }] }, '100%': { transform: [{ scale: 1 }] } },
    animationDuration: '320ms', animationTimingFunction: CSS_EASE_OUT,
  },
  base: {
    transform: [{ scale: 1 }],
    transitionProperty: 'transform',
    transitionDuration: '120ms',
    transitionTimingFunction: CSS_EASE_OUT,
  },
  on: { transform: [{ scale: 0.97 }] },
  clear: { backgroundColor: 'transparent', borderWidth: 0, overflow: 'hidden' },
}));

// ---- The rose gradient: Ghar's hero, its shrunk top bar, and the Sakhi orb. Drawn in SVG (no extra package). ----
// Fills its parent (absolute), behind the parent's content (zIndex -1: on the web an absolute layer otherwise paints
// over its siblings; the parent needs `zIndex: 0` or a transform). `glow` adds two soft light blobs for depth.
export function HeroGradient({ glow = true, round }: { glow?: boolean; round?: boolean }) {
  return (
    // width/height 100%: without them the web draws it square (as tall as it is wide), short of a full screen.
    <Svg width="100%" height="100%" style={[StyleSheet.absoluteFill, { zIndex: -1 }]} viewBox="0 0 100 100"
      preserveAspectRatio={round ? undefined : 'none'} aria-hidden>
      <Defs>
        <LinearGradient id="sakhiHero" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={c.heroA} />
          <Stop offset="0.55" stopColor={c.heroB} />
          <Stop offset="1" stopColor={c.heroC} />
        </LinearGradient>
      </Defs>
      {round ? <Circle cx="50" cy="50" r="50" fill="url(#sakhiHero)" /> : <Rect width="100" height="100" fill="url(#sakhiHero)" />}
      {glow && (
        <>
          <Circle cx="86" cy="10" r="34" fill="#FFFFFF" opacity={0.09} />
          <Circle cx="6" cy="96" r="26" fill="#FFFFFF" opacity={0.07} />
        </>
      )}
    </Svg>
  );
}

// White status-bar text while a screen with a dark gradient is open (Login, the first run); dark again after.
// Tab screens use the plain cream header (Hero) and keep the dark status bar.
export function useLightStatusBar() {
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('dark');
    }, []),
  );
}

// ---- A tab's header (Direction D): plain cream, no banner. Title 24 bold, one line under it, `right` (buttons),
// and whatever the screen puts below (a search box). ----
export function Hero({ title, sub, right = <HeaderActions />, children }: {
  title: string; sub?: string; right?: ReactNode; children?: ReactNode; overlap?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[hero.top, { paddingTop: insets.top + 12 }]}>
      <Rise i={0} style={hero.head}>
        <View style={hero.fill}>
          <Text style={hero.title} accessibilityRole="header">{title}</Text>
          {!!sub && <Text style={hero.sub}>{sub}</Text>}
        </View>
        {right}
      </Rise>
      {children}
    </View>
  );
}
// The language switch: one pill, हिं | EN, the language in use on white. A tap anywhere on it switches.
export function LangPill() {
  const hi = useLang() === 'hi';
  return (
    <PressScale onPress={() => setLang(hi ? 'en' : 'hi')} label={hi ? 'See in English' : 'हिंदी में देखो'} style={hero.lang}>
      <View style={[hero.seg, hi && hero.segOn]}>
        <Text style={[hero.langText, hi && hero.langOn]}>हिं</Text>
      </View>
      <View style={[hero.seg, !hi && hero.segOn]}>
        <Text style={[hero.langText, !hi && hero.langOn]}>EN</Text>
      </View>
    </PressScale>
  );
}

// The header's right side on every tab (Direction D): the language pill and a compact SOS (Madad).
export function HeaderActions() {
  const hi = useLang() === 'hi';
  return (
    <View style={hero.actions}>
      <LangPill />
      <NightToggle />
      <PressScale onPress={() => router.push('/madad')} label={hi ? 'मदद, इमरजेंसी' : 'Help, emergency'} style={hero.sos}>
        <Text style={hero.sosText}>SOS</Text>
      </PressScale>
    </View>
  );
}

const hero = themed(() => StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: 12, gap: 12, backgroundColor: c.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  fill: { flex: 1 },
  title: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink, letterSpacing: -0.48 },
  sub: { fontFamily: f.medium, fontSize: 13, lineHeight: 18, color: c.muted, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lang: {
    height: 36, padding: 3, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.sand,
    flexDirection: 'row', alignItems: 'center',
  },
  seg: { minWidth: 34, height: 28, borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
  langText: { fontFamily: f.semi, fontSize: 13, color: c.muted },
  langOn: { color: c.ink, fontFamily: f.bold },
  sos: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.red, alignItems: 'center', justifyContent: 'center' },
  moon: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.sand,
    alignItems: 'center', justifyContent: 'center',
  },
  moonOn: { backgroundColor: c.blush, borderColor: c.pink3 },
  sosText: { fontFamily: f.bold, fontSize: 12, color: '#FFFFFF', letterSpacing: 0.4 },
}));

// ---- How she feels: five drawn faces, very low (1) to very good (5). Colour and mouth both change, so the face reads
// without colour too. Drawn in SVG like the icons: no emoji (plan/04). ----
// Read at render, so the faces follow the theme
const faceTint = (i: number) => [c.switchOff, c.pink2, c.sand, c.pink3, c.rose][i];
const faceInk = (i: number) => [c.muted, c.roseD, c.roseD, c.roseD, c.onRose][i];
export function FaceIcon({ face, size }: { face: 1 | 2 | 3 | 4 | 5; size: number }) {
  const k = (face - 3) / 2; // -1 sad ... +1 happy: the mouth's curve
  const mouth = `M8.2 ${15.6 - k * 0.8} Q12 ${15.6 + k * 3.2} 15.8 ${15.6 - k * 0.8}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Circle cx="12" cy="12" r="11" fill={faceTint(face - 1)} />
      <Circle cx="8.6" cy="10" r="1.3" fill={faceInk(face - 1)} />
      <Circle cx="15.4" cy="10" r="1.3" fill={faceInk(face - 1)} />
      <Path d={mouth} stroke={faceInk(face - 1)} strokeWidth={1.7} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

// ---- An icon in a soft round container (Direction D: plain, no decoration): clay tint or sage tint ----
export function TileArt({ name, size = 48, tone = 'rose' }: { name: IconName; size?: number; tone?: 'rose' | 'teal' }) {
  const [bg, ink] = tone === 'teal' ? [c.tealL, c.tealInk] : [c.blush, c.roseD];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={size * 0.5} color={ink} />
    </View>
  );
}

// ---- A small celebration: petals burst out and drift down (900 ms) when `play` changes to a new number.
// For a real achievement only (all of today's tasks, a vaccine visit done), never on a plain tap. Reduced motion:
// nothing (the text that says so is the celebration). ----
const PETALS = Array.from({ length: 16 }, (_, i) => ({
  angle: (i / 16) * Math.PI * 2 + (i % 2) * 0.2,
  dist: 70 + (i % 4) * 22,
  color: [c.rose, c.pink3, c.gold, c.sage][i % 4],
  spin: (i % 2 ? 1 : -1) * (120 + i * 12),
}));
export function Celebrate({ play }: { play: number }) {
  const still = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (play <= 0 || still) return;
    p.set(0);
    p.set(withTiming(1, { duration: 900, easing: EASE_OUT }));
  }, [play, p, still]);
  if (still || play <= 0) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      {PETALS.map((petal, i) => <Petal key={i} p={p} {...petal} />)}
    </View>
  );
}
function Petal({ p, angle, dist, color, spin }: { p: SharedValue<number>; angle: number; dist: number; color: string; spin: number }) {
  const look = useAnimatedStyle(() => {
    const t = p.get();
    return {
      opacity: t < 0.7 ? 1 : (1 - t) / 0.3,
      transform: [
        { translateX: Math.cos(angle) * dist * t },
        { translateY: Math.sin(angle) * dist * t + 40 * t * t }, // a little gravity
        { rotate: `${spin * t}deg` },
        { scale: 0.6 + 0.4 * t },
      ],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width: 10, height: 16, borderRadius: 6, backgroundColor: color }, look]} />;
}

// ---- One stroke icon set: 24 grid, 2 px, round caps (plan/04) ----
const PATHS = {
  mic: 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v4',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4.5v15l12-7.5z',
  close: 'M18 6 6 18M6 6l12 12',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.3-4.3',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  check: 'M20 6 9 17l-5-5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chevron: 'm9 18 6-6-6-6',
  swap: 'M4 8h15l-4-4M20 16H5l4 4',
  bowl: 'M3 11h18a9 9 0 0 1-18 0zM9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3',
  back: 'M15 18l-6-6 6-6',
  shield: 'M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6zM8.5 12l2.5 2.5 4.5-5',
  bookmark: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM20 17v4H6.5A2.5 2.5 0 0 1 4 19.5',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  baby: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2',
  calendar: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  heart: 'M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z',
  pin: 'M12 22s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  volume: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  volumeOff: 'M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6',
  replay: 'M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  keyboard: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M8 15.5h8',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  drop: 'M12 2.5s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
};
export type IconName = keyof typeof PATHS;

// A soft round glow: the colour in the middle, fading to nothing at the edge (a blur without a blur filter). It fills
// its parent: Login's opening, the welcome's halo, the wash behind Talk's orb.
export function Glow({ color, opacity }: { color: string; opacity: number }) {
  const id = `glow${color.replace(/[^a-zA-Z0-9]/g, '')}${Math.round(opacity * 100)}`;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" aria-hidden>
      <Defs>
        <RadialGradient id={id} cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx="50" cy="50" r="50" fill={`url(#${id})`} />
    </Svg>
  );
}

export function Icon({ name, size, color, fill }: { name: IconName; size: number; color: string; fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? 'none'} stroke={color}
      strokeWidth={name === 'check' ? 3.2 : name === 'pause' ? 3 : 2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <Path d={PATHS[name]} />
    </Svg>
  );
}
