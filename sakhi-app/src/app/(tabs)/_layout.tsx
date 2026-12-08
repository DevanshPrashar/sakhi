import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, f } from '../../theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, TAB_BAR_H, useLang, type IconName } from '../../ui';

// The docked bar (Direction D, 8 Dec), the same on every phone and on the web: full width, white, a hairline on top,
// four tabs with the Sakhi mic raised in the middle (talking to Sakhi is one tap from every tab). The screens
// themselves never slide (tabs are peers, tapped all day); the chosen tab's icon pops once.
const TABS: { name: string; icon: IconName; label: { en: string; hi: string } }[] = [
  { name: 'index', icon: 'home', label: { en: 'Home', hi: 'घर' } },
  { name: 'baby', icon: 'baby', label: { en: 'Baby', hi: 'बच्चा' } },
  { name: 'safar', icon: 'calendar', label: { en: 'Journey', hi: 'सफ़र' } },
  { name: 'food', icon: 'bowl', label: { en: 'Nutrition', hi: 'पोषण' } },
];
const MIC = 56;

function Dock({ state, navigateToTab }: BottomTabBarProps) {
  const lang = useLang();
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name;

  const tab = (t: (typeof TABS)[number]) => {
    const on = t.name === current;
    return (
      <Pressable
        key={t.name}
        style={s.tab}
        onPress={() => {
          const route = state.routes.find((r) => r.name === t.name);
          if (!route || on) return;
          buzz('step');
          navigateToTab(route.key);
        }}
        accessibilityRole="tab"
        accessibilityLabel={t.label[lang]}
        accessibilityState={{ selected: on }}
      >
        <Animated.View style={on && !still ? mo.pop : null}>
          <Icon name={t.icon} size={24} color={on ? c.rose : c.muted} />
        </Animated.View>
        <Text style={[s.text, on && s.textOn]} numberOfLines={1}>{t.label[lang]}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[s.dock, { height: TAB_BAR_H + insets.bottom, paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {tab(TABS[0])}
      {tab(TABS[1])}
      <View style={s.tab}>
        <View style={s.micRing}>
          <PressScale onPress={() => router.navigate('/talk')} label={lang === 'hi' ? 'सखी से बात करो' : 'Talk to Sakhi'} style={s.mic}>
            <Icon name="mic" size={26} color={c.card} />
          </PressScale>
        </View>
      </View>
      {tab(TABS[2])}
      {tab(TABS[3])}
    </View>
  );
}

export default function TabsLayout() {
  return (
    // Expo Router 58 shows only the screens declared here.
    <Tabs tabBar={(props) => <Dock {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="baby" />
      <Tabs.Screen name="safar" />
      <Tabs.Screen name="food" />
    </Tabs>
  );
}

const s = StyleSheet.create({
  dock: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-start',
    backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.border,
  },
  tab: { flex: 1, height: TAB_BAR_H, alignItems: 'center', justifyContent: 'center', gap: 3 },
  text: { fontFamily: f.medium, fontSize: 12, color: c.muted },
  textOn: { fontFamily: f.semi, color: c.rose },
  // The mic sits 14 px above the bar in a ring of the page's own colour, so it reads as cut out of the bar.
  micRing: {
    position: 'absolute', top: -14 - 4, width: MIC + 8, height: MIC + 8, borderRadius: (MIC + 8) / 2, backgroundColor: c.bg,
    alignItems: 'center', justifyContent: 'center',
  },
  mic: {
    width: MIC, height: MIC, borderRadius: MIC / 2, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#C95D63', shadowOpacity: 0.32, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
});

// The chosen tab's icon pops once (0.85 → 1.05 → 1).
const mo = css.create({
  pop: {
    animationName: { '0%': { transform: [{ scale: 0.85 }] }, '60%': { transform: [{ scale: 1.05 }] }, '100%': { transform: [{ scale: 1 }] } },
    animationDuration: '320ms', animationTimingFunction: CSS_EASE_OUT,
  },
});
