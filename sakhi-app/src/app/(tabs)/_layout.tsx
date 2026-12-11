import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { css, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { c, f, themed } from '../../theme';
import { buzz, CSS_EASE_OUT, Glass, HeroGradient, Icon, PressScale, showTabBar, TAB_BAR_H, tabBarHidden, useLang, type IconName, useTabBarHidden } from '../../ui';

// On a phone: the platform's own tab bar (NativeTabs). On iOS 26 that is Apple's Liquid Glass bar, with its lens when
// she slides across it and shrinking as she scrolls down; on Android, Material 3's bar. Nothing hand-built can match
// that glass, so we don't try. The web (judges' browser) has no native bar: it gets the hand-built glass bar below.
//
// The four tabs of the mother's app, in Devansh's order (9 Dec): Home, Nutrition, Baby, Journey, then Sakhi in her
// own circle (the MakeMyTrip / iOS 26 layout). The screens themselves never slide (tabs are peers, tapped all day).
// The bar floats on glass. She can tap a tab, or press on the bar and slide: once her finger moves, the pill lifts
// and follows it, ticking at each tab, and letting go opens the tab under it (like iOS 26's tab bar). Scrolling down
// a tab slides the bar away; scrolling up brings it back (useTabScroll in ui.tsx). Beside it floats the Sakhi orb:
// talking to Sakhi is one tap from every tab.
const TABS: { name: string; icon: IconName; sf: [SFSymbol, SFSymbol]; md: AndroidSymbol; label: { en: string; hi: string } }[] = [
  { name: 'index', icon: 'home', sf: ['house', 'house.fill'], md: 'home', label: { en: 'Home', hi: 'घर' } },
  { name: 'food', icon: 'bowl', sf: ['fork.knife', 'fork.knife'], md: 'restaurant', label: { en: 'Nutrition', hi: 'पोषण' } },
  { name: 'baby', icon: 'baby', sf: ['face.smiling', 'face.smiling.inverse'], md: 'child_care', label: { en: 'Baby', hi: 'बच्चा' } },
  { name: 'safar', icon: 'calendar', sf: ['calendar', 'calendar'], md: 'calendar_month', label: { en: 'Journey', hi: 'सफ़र' } },
];
const N = TABS.length;
const PILL_W = 64;
const ORB = TAB_BAR_H;
const SETTLE = { duration: 380, dampingRatio: 0.78 };

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const lang = useLang();
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const barHidden = useTabBarHidden();
  const current = state.routes[state.index]?.name;
  const index = Math.max(0, TABS.findIndex((t) => t.name === current));
  const [width, setWidth] = useState(0); // the row's width, measured once
  const [hover, setHover] = useState<number | null>(null); // the tab under her finger while she slides
  const w = useSharedValue(0); // the same width, for the gesture on the UI thread
  const x = useSharedValue(0); // the pill's left edge
  const lift = useSharedValue(0); // 1 while her finger is on the bar
  const at = useSharedValue(-1); // the tab under her finger
  const placed = useRef(false);

  // The pill sits under the open tab: the first time it is simply there, after that it glides. A new tab also
  // brings the bar back into view.
  useEffect(() => {
    if (!width) return;
    const to = index * (width / N) + (width / N - PILL_W) / 2;
    x.set(placed.current && !still ? withSpring(to, SETTLE) : to);
    placed.current = true;
    showTabBar();
  }, [index, width, x, still]);

  // A slide ends on the tab under her finger. The tab she first pressed must not then take it as a tap: on the web
  // a slide doesn't cancel that press. So taps are ignored while sliding and just after.
  const sliding = useRef(false);
  const startSlide = () => {
    sliding.current = true;
  };
  const endSlide = (i: number) => {
    go(i);
    setTimeout(() => (sliding.current = false), 400);
  };
  const tap = (i: number) => {
    if (sliding.current) return;
    if (i !== index) buzz('step');
    go(i);
  };

  const go = (i: number) => {
    setHover(null);
    const route = state.routes.find((r) => r.name === TABS[i].name);
    if (route && TABS[i].name !== current) navigateToTab(route.key);
  };

  // A slide starts only once her finger moves sideways, so a plain tap stays a tap (the Pressable below).
  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    onActivate: (e) => {
      const i = Math.min(N - 1, Math.max(0, Math.floor((e.x / w.get()) * N)));
      at.set(i);
      lift.set(withSpring(1, { duration: 260, dampingRatio: 0.7 }));
      x.set(withSpring(Math.min(w.get() - PILL_W, Math.max(0, e.x - PILL_W / 2)), { duration: 200, dampingRatio: 1 }));
      scheduleOnRN(setHover, i);
      scheduleOnRN(startSlide);
    },
    onUpdate: (e) => {
      x.set(Math.min(w.get() - PILL_W, Math.max(0, e.x - PILL_W / 2))); // 1:1 with her finger
      const i = Math.min(N - 1, Math.max(0, Math.floor((e.x / w.get()) * N)));
      if (i !== at.get()) {
        at.set(i);
        scheduleOnRN(setHover, i);
        scheduleOnRN(buzz, 'step'); // one tick per tab crossed, never per frame
      }
    },
    onDeactivate: (e) => {
      const i = at.get();
      at.set(-1);
      lift.set(withSpring(0, SETTLE));
      x.set(withSpring(i * (w.get() / N) + (w.get() / N - PILL_W) / 2, { ...SETTLE, velocity: e.velocityX }));
      scheduleOnRN(endSlide, e.canceled ? index : i);
    },
  });

  // While she slides the pill swells a little, like a lens under her finger.
  const pill = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { scaleX: 1 + lift.get() * 0.18 }, { scaleY: 1 + lift.get() * 0.1 }],
  }));
  const away = useAnimatedStyle(() => ({
    transform: [{ translateY: tabBarHidden.get() * (TAB_BAR_H + insets.bottom + 28) }],
  }));
  const lit = hover ?? index;

  return (
    <Animated.View style={[s.float, { bottom: insets.bottom + 12 }, away]} accessibilityElementsHidden={barHidden}
      importantForAccessibility={barHidden ? 'no-hide-descendants' : 'auto'} testID={barHidden ? 'tabbar-hidden' : 'tabbar-shown'}>
      <Glass style={s.bar}>
        <GestureDetector gesture={pan}>
          <View
            style={s.row}
            accessibilityRole="tablist"
            onLayout={(e) => {
              setWidth(e.nativeEvent.layout.width);
              w.set(e.nativeEvent.layout.width);
            }}
          >
            {width > 0 && <Animated.View style={[s.pill, pill]} />}
            {TABS.map((tab, i) => {
              const on = i === lit;
              return (
                <Pressable
                  key={tab.name}
                  style={s.tab}
                  onPress={() => tap(i)}
                  accessibilityRole="tab"
                  accessibilityLabel={tab.label[lang]}
                  accessibilityState={{ selected: i === index }}
                >
                  <Animated.View style={i === index && hover === null && !still ? mo.pop : null}>
                    <Icon name={tab.icon} size={24} color={on ? c.rose : c.muted} />
                  </Animated.View>
                  <Text style={[s.text, on && s.textOn]}>{tab.label[lang]}</Text>
                </Pressable>
              );
            })}
          </View>
        </GestureDetector>
      </Glass>
    </Animated.View>
  );
}

// The Sakhi orb: the rose gradient, a soft glow, and the mic. Beside the web bar; above the native bar on a phone.
// It steps aside with the bar as she scrolls down.
export const NATIVE_BAR = Platform.OS === 'ios' ? 56 : 80; // the platform bar's height above the safe area
function Orb() {
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const bottom = Platform.OS === 'web' ? insets.bottom + 12 : insets.bottom + NATIVE_BAR + 14;
  const away = useAnimatedStyle(() => ({
    transform: [{ translateY: tabBarHidden.get() * (bottom + ORB + 12) }],
  }));
  return (
    <Animated.View style={[s.orbWrap, { bottom }, away]}>
      <PressScale onPress={() => router.navigate('/talk')} label={lang === 'hi' ? 'सखी से बात करो' : 'Talk to Sakhi'} style={s.orb}>
        <HeroGradient round />
        <Icon name="mic" size={26} color="#FFFFFF" />
      </PressScale>
    </Animated.View>
  );
}

function PhoneTabs() {
  const lang = useLang();
  // Hidden while she scrolls down (useTabScroll on each tab), back when she scrolls up. The platform slides it.
  // Not iOS's own minimize: in Expo Go it can't find our scroll views, and she asked for it gone, not shrunk.
  const hidden = useTabBarHidden();
  return (
    <View style={s.fill}>
      <NativeTabs hidden={hidden} minimizeBehavior="never" tintColor={c.rose} iconColor={{ default: c.muted, selected: c.rose }}
        labelStyle={{ fontFamily: f.semi }}>
        {TABS.map((tab) => (
          <NativeTabs.Trigger key={tab.name} name={tab.name}>
            <NativeTabs.Trigger.Icon sf={{ default: tab.sf[0], selected: tab.sf[1] }} md={tab.md} />
            <NativeTabs.Trigger.Label>{tab.label[lang]}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
        {/* iOS: the search-role tab is drawn as its own glass circle beside the bar (like "Ask Myra"). It is
            `disabled`, so a tap never switches to it; the tap still arrives, and opens Talk. */}
        {Platform.OS === 'ios' && (
          <NativeTabs.Trigger name="sakhi" role="search" disabled
            listeners={{ tabPress: () => router.navigate('/talk') }}>
            {/* Our own rose mic, drawn in its own colour ('original'): an SF Symbol here comes out white */}
            <NativeTabs.Trigger.Icon src={require('../../../assets/sakhi-mic.png')} renderingMode="original" />
            <NativeTabs.Trigger.Label>{lang === 'hi' ? 'सखी' : 'Sakhi'}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        )}
      </NativeTabs>
      {/* Android has no such circle: the orb floats above the bar instead */}
      {Platform.OS === 'android' && <Orb />}
    </View>
  );
}

export default function TabsLayout() {
  if (Platform.OS !== 'web') return <PhoneTabs />;
  return (
    // Expo Router 58 shows only the screens declared here.
    <Tabs
      tabBar={(props) => (
        <>
          <TabBar {...props} />
          <Orb />
        </>
      )}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="food" />
      <Tabs.Screen name="baby" />
      <Tabs.Screen name="safar" />
    </Tabs>
  );
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1 },
  // A floating pill, inset from the edges: the glass shows the screen moving under it.
  float: {
    position: 'absolute', left: 16, right: 16 + ORB + 10, height: TAB_BAR_H, borderRadius: TAB_BAR_H / 2,
    shadowColor: c.roseD, shadowOpacity: 0.16, shadowRadius: 20, shadowOffset: { width: 0, height: 8 },
  },
  bar: { flex: 1, borderRadius: TAB_BAR_H / 2, paddingHorizontal: 6, justifyContent: 'center' },
  row: { flexDirection: 'row' },
  // Behind the active tab: absolute and childless, so moving it re-lays-out nothing.
  pill: {
    position: 'absolute', top: 2, left: 0, width: PILL_W, height: TAB_BAR_H - 12, borderRadius: (TAB_BAR_H - 12) / 2,
    backgroundColor: c.roseGlass,
  },
  tab: { flex: 1, height: TAB_BAR_H - 8, alignItems: 'center', justifyContent: 'center', gap: 2 },
  orbWrap: {
    position: 'absolute', right: 16, width: ORB, height: ORB, borderRadius: ORB / 2,
    shadowColor: c.rose, shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  orb: { width: ORB, height: ORB, borderRadius: ORB / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: f.semi, fontSize: 12, color: c.muted },
  textOn: { fontFamily: f.bold, color: c.rose },
}));

// The chosen tab's icon pops once (1.18x and back), as the pill arrives under it.
const mo = themed(() => css.create({
  pop: {
    animationName: { '0%': { transform: [{ scale: 1 }] }, '40%': { transform: [{ scale: 1.18 }] }, '100%': { transform: [{ scale: 1 }] } },
    animationDuration: '360ms', animationTimingFunction: CSS_EASE_OUT,
  },
}));
