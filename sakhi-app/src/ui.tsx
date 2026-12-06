// Shared by every screen: press feedback, the icon set, haptics, motion constants, and the language.
import * as Haptics from 'expo-haptics';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, Pressable, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import Animated, { css, cubicBezier, Easing } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { c } from './theme';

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

// ---- Language: Hindi (Devanagari) or English, one switch for the whole app; never Hinglish ----
// The screens follow this switch; Sakhi's voice follows the language she speaks (the server detects it each turn).
export type Lang = 'en' | 'hi';
const langStore = store<Lang>('hi');
export const setLang = langStore.set;
export const getLang = langStore.get; // for calls made outside a screen (api.ts)
export const useLang = langStore.useValue;

// ---- Today's counts: Ghar and Baby show the same feeds and wet nappies ----
// ponytail: in memory until POST /api/log (plan/05, T2) keeps them on the server.
export type Today = { feeds: number; nappies: number };
const todayStore = store<Today>({ feeds: 0, nappies: 0 });
export const addToday = (k: keyof Today) => todayStore.set({ ...todayStore.get(), [k]: todayStore.get()[k] + 1 });
export const useToday = todayStore.useValue;

// Numbers a call button may dial directly (the server's danger replies name them).
export const TEL = new Set(['108', '14416', '112']);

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

// Haptics are a bonus, never the only feedback; the web has none.
export const buzz = (kind: 'tick' | 'step') => {
  if (Platform.OS === 'web') return;
  (kind === 'tick' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light) : Haptics.selectionAsync()).catch(() => {});
};

// Press feedback: 3% smaller in 120 ms on press-in, back on release. Same on Android and iOS (no ripple).
export function PressScale({
  onPress, children, style, outer, label, role = 'button', checked, disabled,
}: {
  onPress: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  outer?: StyleProp<ViewStyle>;
  label?: string;
  role?: 'button' | 'checkbox' | 'switch' | 'link';
  checked?: boolean;
  disabled?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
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
      <Animated.View style={[style, press.base, pressed && press.on]}>{children}</Animated.View>
    </Pressable>
  );
}

// A tick fills with colour and the check grows in from 60%, 180 ms: it confirms a state, so it is quick and quiet.
// Teal for a task done (Ghar), rose for an answer chosen (first run).
export function Tick({ on, color = c.teal, size = 14 }: { on: boolean; color?: string; size?: number }) {
  return (
    <Animated.View style={[press.tick, on && { backgroundColor: color, borderColor: color }]}>
      <Animated.View style={[press.check, on && press.checkOn]}>
        <Icon name="check" size={size} color="#FFFFFF" />
      </Animated.View>
    </Animated.View>
  );
}

const press = css.create({
  tick: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: c.pink3, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'transparent',
    transitionProperty: ['backgroundColor', 'borderColor'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  check: {
    opacity: 0, transform: [{ scale: 0.6 }],
    transitionProperty: ['opacity', 'transform'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  checkOn: { opacity: 1, transform: [{ scale: 1 }] },
  base: {
    transform: [{ scale: 1 }],
    transitionProperty: 'transform',
    transitionDuration: '120ms',
    transitionTimingFunction: CSS_EASE_OUT,
  },
  on: { transform: [{ scale: 0.97 }] },
});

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
  back: 'M15 18l-6-6 6-6',
  shield: 'M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6zM8.5 12l2.5 2.5 4.5-5',
  bookmark: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  baby: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0',
  calendar: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  heart: 'M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z',
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size, color, fill }: { name: IconName; size: number; color: string; fill?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? 'none'} stroke={color}
      strokeWidth={name === 'check' ? 3.2 : name === 'pause' ? 3 : 2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <Path d={PATHS[name]} />
    </Svg>
  );
}
