import { useAudioPlayer } from 'expo-audio';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { history, voiceUrl, type Answer } from './api';
import { c, f } from './theme';
import { CSS_EASE_OUT, Icon, NO_RING, PressScale, useLang, useTabSpace, useTabScroll, Hero, useLightStatusBar } from './ui';

// Topics for the filter chips, by card id (app/cards.json). General answers (no card) sit under "Sab" only.
const TOPICS = [
  { id: 'doodh', label: { en: 'Milk', hi: 'दूध' }, cards: ['colostrum', 'ghutti', 'less_milk'] },
  { id: 'khaana', label: { en: 'Food', hi: 'खाना' },
    cards: ['food', 'papaya', 'cold_foods', 'greens_gas', 'less_water', 'ghee', 'iron_tablet'] },
  { id: 'aaram', label: { en: 'Rest', hi: 'आराम' }, cards: ['bath', 'bed_rest', 'kajal'] },
  { id: 'mann', label: { en: 'Feelings', hi: 'मन' }, cards: ['crying_nazar'] },
];

// ponytail: about 3 lines on a phone; a measured line count (onTextLayout) if this ever clips oddly.
const LONG = 140;

const T = {
  en: {
    title: 'My questions',
    all: 'All',
    find: 'Search, like milk',
    day: (d: number) => `Day ${d}`,
    general: 'General information · please check with your doctor',
    play: 'Listen to the answer',
    stop: 'Stop',
    more: 'Read all',
    less: 'Show less',
    empty: 'No questions yet.',
    emptyHint: "Whatever you ask Sakhi, the answer will be kept here.",
    ask: 'Ask Sakhi',
    none: 'No questions found here.',
    offline: "Can't reach Sakhi's server.",
    retry: 'Try again',
    loading: 'One moment…',
  },
  hi: {
    title: 'मेरे सवाल',
    all: 'सब',
    find: 'ढूँढो, जैसे दूध',
    day: (d: number) => `दिन ${d}`,
    general: 'आम जानकारी · अपने डॉक्टर से ज़रूर पूछो',
    play: 'जवाब सुनो',
    stop: 'रोक दो',
    more: 'पूरा पढ़ो',
    less: 'कम दिखाओ',
    empty: 'अभी तक कोई सवाल नहीं।',
    emptyHint: 'सखी से जो भी पूछोगी, उसका जवाब यहाँ रहेगा।',
    ask: 'सखी से पूछो',
    none: 'इसमें कोई सवाल नहीं मिला।',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
    loading: 'एक पल…',
  },
};

export default function Sawaal() {
  const lang = useLang();
  const t = T[lang];
  const tabSpace = useTabSpace();
  useLightStatusBar();
  const tabScroll = useTabScroll(); // the tab bar steps aside as she scrolls down
  const [items, setItems] = useState<Answer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [topic, setTopic] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [playing, setPlaying] = useState<number | null>(null);
  const player = useAudioPlayer();

  const load = useCallback(() => {
    history()
      .then((all) => {
        setItems(all);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  // Every time the tab opens, so a question asked a minute ago is already here.
  useFocusEffect(load);

  // When an answer finishes playing, its button goes back to "play".
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (st) => {
      if (st.didJustFinish) setPlaying(null);
    });
    return () => sub.remove();
  }, [player]);

  const play = (a: Answer) => {
    if (playing === a.id) {
      player.pause();
      setPlaying(null);
      return;
    }
    const url = voiceUrl(a.audio);
    if (!url) return;
    player.replace({ uri: url });
    player.play();
    setPlaying(a.id);
  };

  const q = query.trim().toLowerCase();
  const inTopic = (a: Answer) => !topic || TOPICS.find((x) => x.id === topic)!.cards.includes(a.card ?? '');
  const shown = (items ?? []).filter((a) => inTopic(a) && (!q || `${a.said} ${a.say}`.toLowerCase().includes(q)));
  const counts = TOPICS.map((x) => ({ ...x, n: (items ?? []).filter((a) => x.cards.includes(a.card ?? '')).length }))
    .filter((x) => x.n > 0);

  return (
    <View style={s.safe}>
      {/* The rose hero stays at the top while the list scrolls under it: the title, the search, the topics */}
      <Hero title={t.title} overlap={false}>
        <View style={s.search}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t.find}
            placeholderTextColor={c.muted}
            accessibilityLabel={t.find}
            selectionColor={c.pink3}
            cursorColor={c.rose}
            returnKeyType="search"
            style={[s.searchInput, !query && { fontFamily: f.regular }]}
          />
        </View>

        {counts.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            <Chip on={!topic} label={`${t.all} · ${items?.length ?? 0}`} onPress={() => setTopic(null)} />
            {counts.map((x) => (
              <Chip key={x.id} on={topic === x.id} label={`${x.label[lang]} · ${x.n}`}
                onPress={() => setTopic(topic === x.id ? null : x.id)} />
            ))}
          </ScrollView>
        )}
      </Hero>

      <Animated.ScrollView onScroll={tabScroll} scrollEventThrottle={16} contentContainerStyle={[s.list, { paddingBottom: tabSpace }]} keyboardShouldPersistTaps="handled">
        {items === null && !failed && <Text style={s.quiet}>{t.loading}</Text>}

        {failed && (
          <View style={s.state}>
            <Text style={s.stateText}>{t.offline}</Text>
            <PressScale onPress={load} style={s.secondary}>
              <Text style={s.secondaryText}>{t.retry}</Text>
            </PressScale>
          </View>
        )}

        {items?.length === 0 && (
          <View style={s.state}>
            <View style={s.emptyIcon}><Icon name="chat" size={30} color={c.rose} /></View>
            <Text style={s.stateTitle}>{t.empty}</Text>
            <Text style={s.stateText}>{t.emptyHint}</Text>
            <PressScale onPress={() => router.navigate('/talk')} style={s.primary}>
              <Icon name="mic" size={20} color="#FFFFFF" />
              <Text style={s.primaryText}>{t.ask}</Text>
            </PressScale>
          </View>
        )}

        {items && items.length > 0 && shown.length === 0 && <Text style={s.quiet}>{t.none}</Text>}

        {shown.map((a, i) => {
          const expanded = open.has(a.id);
          return (
            <Animated.View key={a.id} style={[s.card, mo.rise, { animationDelay: `${Math.min(i, 6) * 40}ms` as const }]}>
              <Text style={s.said}>“{a.said}”</Text>
              <Text style={s.say} numberOfLines={expanded || a.say.length <= LONG ? undefined : 3}>{a.say}</Text>
              {a.say.length > LONG && <PressScale
                onPress={() => {
                  const n = new Set(open);
                  if (expanded) n.delete(a.id);
                  else n.add(a.id);
                  setOpen(n);
                }}
                role="button"
                style={s.more}
              >
                <Text style={s.moreText}>{expanded ? t.less : t.more}</Text>
              </PressScale>}

              <View style={s.foot}>
                <View style={s.meta}>
                  {a.day !== null && <Text style={s.metaText}>{t.day(a.day)}</Text>}
                  {a.source ? (
                    <PressScale onPress={() => Linking.openURL(a.source!.url)} role="link" style={s.source}>
                      <Icon name="shield" size={15} color={c.teal} />
                      <Text style={s.sourceText} numberOfLines={1}>{a.source.name}</Text>
                    </PressScale>
                  ) : (
                    <Text style={s.metaText}>{t.general}</Text>
                  )}
                </View>
                {a.audio && (
                  <PressScale onPress={() => play(a)} label={playing === a.id ? t.stop : t.play}
                    style={[s.play, playing === a.id && { backgroundColor: c.rose }]}>
                    <Icon name={playing === a.id ? 'pause' : 'play'} size={18}
                      color={playing === a.id ? '#FFFFFF' : c.rose} fill={playing === a.id ? undefined : c.rose} />
                  </PressScale>
                )}
              </View>
            </Animated.View>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

// On the hero: a chosen topic is white with rose text, the others a soft white glass.
function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <PressScale onPress={onPress} role="checkbox" checked={on} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </PressScale>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },

  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderRadius: 16, paddingHorizontal: 14,
    minHeight: 52, shadowColor: c.roseD, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  searchInput: { flex: 1, fontFamily: f.medium, fontSize: 17, color: c.ink, paddingVertical: 10, ...NO_RING },

  chips: { gap: 8, paddingBottom: 4 },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: c.heroChip },
  chipOn: { backgroundColor: '#FFFFFF' },
  chipText: { fontFamily: f.semi, fontSize: 14, color: '#FFFFFF' },
  chipTextOn: { color: c.roseD, fontFamily: f.bold },

  list: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 24, gap: 12 },
  card: {
    backgroundColor: c.card, borderRadius: 16, padding: 16, gap: 6,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  said: { fontFamily: f.bold, fontSize: 17, lineHeight: 23, color: c.ink },
  say: { fontFamily: f.regular, fontSize: 16, lineHeight: 23, color: '#4A3A40' },
  more: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  moreText: { fontFamily: f.semi, fontSize: 14, color: c.rose },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 },
  meta: { flex: 1, gap: 2 },
  metaText: { fontFamily: f.regular, fontSize: 13, color: c.muted },
  source: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32 },
  sourceText: { flexShrink: 1, fontFamily: f.bold, fontSize: 13, color: c.tealInk },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },

  quiet: { fontFamily: f.regular, fontSize: 15, color: c.muted, textAlign: 'center', marginTop: 24 },
  state: { alignItems: 'center', gap: 10, marginTop: 40, paddingHorizontal: 12 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  stateTitle: { fontFamily: f.bold, fontSize: 19, color: c.ink, textAlign: 'center' },
  stateText: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.muted, textAlign: 'center' },
  primary: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingHorizontal: 22, borderRadius: 16,
    backgroundColor: c.rose, marginTop: 6,
  },
  primaryText: { fontFamily: f.bold, fontSize: 17, color: '#FFFFFF' },
  secondary: { minHeight: 48, paddingHorizontal: 20, borderRadius: 14, borderWidth: 1.5, borderColor: c.border, justifyContent: 'center' },
  secondaryText: { fontFamily: f.semi, fontSize: 15, color: c.rose },
});

const mo = css.create({
  // Each answer rises 10 px and fades in, 40 ms apart (capped), when the list loads.
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 10 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '220ms',
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'backwards',
  },
});
