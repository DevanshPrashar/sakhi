// The Nutrition tab (8 Dec, in place of Questions): today's food plan as a timeline (Planner.tsx), and the form for
// what she eats and has in her kitchen.
import Animated from 'react-native-reanimated';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Planner from './Planner';
import { c, themed } from './theme';
import { useTabScroll, useTabSpace } from './ui';

export default function Nutrition() {
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();
  const tabScroll = useTabScroll();
  return (
    <Animated.ScrollView onScroll={tabScroll} scrollEventThrottle={16} style={s.safe}
      contentContainerStyle={[s.scroll, { paddingTop: insets.top + 12, paddingBottom: tabSpace }]} keyboardShouldPersistTaps="handled">
      <Planner />
    </Animated.ScrollView>
  );
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  scroll: { paddingHorizontal: 16 },
}));
