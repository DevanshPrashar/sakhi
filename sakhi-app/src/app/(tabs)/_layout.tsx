import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { c, f } from '../../theme';
import { Icon, useLang, type IconName } from '../../ui';

// The four tabs of the mother's app (plan/03). Tabs never animate: they are peers, tapped all day.
const TABS: { name: string; icon: IconName; label: { hinglish: string; hi: string } }[] = [
  { name: 'index', icon: 'home', label: { hinglish: 'Ghar', hi: 'घर' } },
  { name: 'baby', icon: 'baby', label: { hinglish: 'Baby', hi: 'बच्चा' } },
  { name: 'safar', icon: 'calendar', label: { hinglish: 'Safar', hi: 'सफ़र' } },
  { name: 'sawaal', icon: 'chat', label: { hinglish: 'Sawaal', hi: 'सवाल' } },
];

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const lang = useLang();
  const current = state.routes[state.index]?.name;
  return (
    <SafeAreaView edges={['bottom']} style={s.bar} accessibilityRole="tablist">
      {TABS.map((tab) => {
        const on = tab.name === current;
        const route = state.routes.find((r) => r.name === tab.name); // ponytail: Baby and Safar are not built yet
        const exists = !!route;
        return (
          <Pressable
            key={tab.name}
            onPress={() => route && !on && navigateToTab(route.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: !exists }}
            style={s.tab}
          >
            <Icon name={tab.icon} size={24} color={on ? c.rose : c.muted} />
            <Text style={[s.text, on && s.textOn]}>{tab.label[lang]}</Text>
          </Pressable>
        );
      })}
    </SafeAreaView>
  );
}

export default function TabsLayout() {
  return (
    // Expo Router 58 shows only declared screens. Add Baby and Safar here when their files exist.
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="sawaal" />
    </Tabs>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 8, paddingTop: 4 },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
  text: { fontFamily: f.semi, fontSize: 13, color: c.muted },
  textOn: { fontFamily: f.bold, color: c.rose },
});
