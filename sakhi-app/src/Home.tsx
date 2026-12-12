import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  css,
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { me as loadMe, setSupplements, supplementOrder, SUPPLEMENTS, type Me } from './api';
import { c, cardBox, f, themed } from './theme';
import { addToday, buzz, capital, Celebrate, CSS_EASE_OUT, NightToggle, Icon, LangPill, monthOfLife, PressScale, Rise, TileArt, Tick, useLang, useTabScroll, useTabSpace, useTaken, useToday, setTaken } from './ui';

// Everything about her comes from the server (/api/me): her name and day, the next vaccine visit, whether a mood check
// is due. (Today's food plan is its own tab, Nutrition.) Her tablets (only the ones she added here or on her profile) and feeds are ticked on the phone only, until Tier 2 stores them.

const T = {
  en: {
    hello: (n?: string) => (n ? `Namaste ${n}` : 'Namaste'),
    sub: 'Sakhi is with you',
    dayWith: (d: number, baby?: string | null) => (baby ? `Day ${d} with ${baby}` : `Day ${d}`),
    welcome: 'Tell Sakhi your name and your days',
    welcomeSub: 'Tell her once, and Sakhi will remember every time.',
    offline: "Can't reach Sakhi's server.",
    retry: 'Try again',
    vaccine: 'Next vaccines',
    vaccineWhen: (when: string, inN: number) => (inN === 0 ? `${when} · today` : `${when} · in ${inN} ${inN === 1 ? 'day' : 'days'}`),
    vaccineIn: (inN: number) => (inN === 0 ? 'Today' : `In ${inN} ${inN === 1 ? 'day' : 'days'}`),
    vaccinesDone: 'All marked so far',
    mood: 'Check-in',
    moodDue: 'Due today',
    moodDone: 'Done',
    talk: 'Talk to Sakhi',
    done: (n: number) => `${n} of 3 done today`,
    allDone: 'All done today. Well done!',
    tablets: { iron: 'Iron tablet', calcium: 'Calcium tablet', vitamin_d: 'Vitamin D', multi: 'Multivitamin' },
    takenYes: 'Taken',
    takenNo: 'Not yet taken',
    addTablets: 'Add your supplements',
    addTabletsSub: 'Iron, calcium, vitamin D: tick them here each day',
    editTablets: 'Change supplements',
    whichTablets: 'Which do you take?',
    pickDone: 'Done',
    own: 'Something else? Like folic acid',
    ownAdd: 'Add',
    feed: 'Feeds today',
    ago: (min: number) => (min < 60 ? `${Math.max(1, min)} min ago` : `${Math.floor(min / 60)}h ago`),
    care: "Today's care",
    monthDone: (d: number) => `${d} of 30 days completed`,
    feedAdd: 'Fed once more',
    forYou: 'For you',
    lang: 'हिं',
    langLabel: 'हिंदी में देखो',
    sos: 'Help, emergency',
    profile: 'Your profile',
  },
  hi: {
    hello: (n?: string) => (n ? `नमस्ते ${n}` : 'नमस्ते'),
    sub: 'सखी आपके साथ है',
    dayWith: (d: number, baby?: string | null) => (baby ? `${baby} के साथ दिन ${d}` : `दिन ${d}`),
    welcome: 'सखी को अपना नाम और दिन बताओ',
    welcomeSub: 'एक बार बताओ, फिर सखी हर बार याद रखेगी।',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से',
    vaccine: 'अगले टीके',
    vaccineWhen: (when: string, inN: number) => (inN === 0 ? `${when} · आज` : `${when} · ${inN} दिन बाद`),
    vaccineIn: (inN: number) => (inN === 0 ? 'आज' : `${inN} दिन बाद`),
    vaccinesDone: 'अब तक सब दर्ज',
    mood: 'हाल-चेक',
    moodDue: 'आज करना है',
    moodDone: 'हो गया',
    talk: 'सखी से बात करो',
    done: (n: number) => `आज 3 में से ${n} हो गए`,
    allDone: 'आज सब हो गया। शाबाश!',
    tablets: { iron: 'आयरन की गोली', calcium: 'कैल्शियम की गोली', vitamin_d: 'विटामिन डी', multi: 'मल्टीविटामिन' },
    takenYes: 'ले ली',
    takenNo: 'अभी नहीं ली',
    addTablets: 'अपने सप्लीमेंट जोड़ो',
    addTabletsSub: 'आयरन, कैल्शियम, विटामिन डी: रोज़ यहाँ टिक करो',
    editTablets: 'सप्लीमेंट बदलो',
    whichTablets: 'आप कौन-से लेती हो?',
    pickDone: 'हो गया',
    own: 'कुछ और? जैसे फ़ोलिक एसिड',
    ownAdd: 'जोड़ो',
    feed: 'आज दूध पिलाया',
    ago: (min: number) => (min < 60 ? `${Math.max(1, min)} मिनट पहले` : `${Math.floor(min / 60)} घंटे पहले`),
    care: 'आज की देखभाल',
    monthDone: (d: number) => `30 में से ${d} दिन पूरे`,
    feedAdd: 'एक बार और पिलाया',
    forYou: 'आपके लिए',
    lang: 'En',
    langLabel: 'See in English',
    sos: 'मदद, इमरजेंसी',
    profile: 'आपकी प्रोफ़ाइल',
  },
};

// Motion: each block arrives with Rise (ui.tsx) every time Ghar comes into view, one after another.

export type Go = 'talk' | 'sos' | 'mood' | 'baby' | 'safar';

export default function Home({ onGo }: { onGo: (to: Go) => void }) {
  const lang = useLang();
  const taken = useTaken(); // today's ticks, on this phone (Talk ticks them too)
  const { feeds, lastFeed } = useToday(); // shared with Baby's counter
  // The clock for "2h ago": read once a minute, and on each feed, never while drawing
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const t = T[lang];
  const hi = lang === 'hi';
  const tabSpace = useTabSpace();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(0);
  const tabScroll = useTabScroll(y); // the tab bar steps aside as she scrolls down; `y` shrinks the top
  // Past the header, a slim cream bar with her name and SOS fades in (and only then takes taps).
  const [compact, setCompact] = useState(false);
  useAnimatedReaction(() => y.get() > 70, (now, before) => {
    if (now !== before) scheduleOnRN(setCompact, now);
  });
  const topBar = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [50, 90], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(y.get(), [50, 90], [-8, 0], Extrapolation.CLAMP) }],
  }));
  const [m, setMe] = useState<Me | null>(null); // null: loading; {} (no name): she hasn't told Sakhi yet
  const [failed, setFailed] = useState(false);

  // Every time Ghar opens, so what she just told Sakhi shows here at once.
  const load = useCallback(() => {
    loadMe()
      .then((d) => {
        setMe(d);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useFocusEffect(load);

  const known = !!m?.name;
  const jab = m?.next_vaccine;
  const moodDone = known && !m?.mood_due;
  // Feeds: no number to reach (milk differs from mother to mother); any feed logged today counts as done
  const feedsDone = 1;
  // Today's things: a feed, the check-in, and her tablets when she takes any (none chosen: no tablet rows at all)
  const takes = m?.supplements ?? [];
  const things = takes.length ? 3 : 2;
  const count = (takenNow: string[], feedsNow: number) =>
    Number(takes.length > 0 && takes.filter((x) => !takenNow.includes(x)).length === 0) + Number(feedsNow >= feedsDone) + Number(moodDone);
  const doneCount = count(taken, feeds);


  // Petals when the third of today's three things gets done (her own tap, so never on a plain load).
  const [burst, setBurst] = useState(0);
  const celebrateIf = (before: number, after: number) => {
    if (before < things && after === things) {
      setBurst((b) => b + 1);
      buzz('tick');
    }
  };
  // She adds her supplements herself (12 Dec, Divya: never asked at sign-up); each tap saves at once.
  const [picking, setPicking] = useState(false);
  const [own, setOwn] = useState(''); // her own: folic acid, vitamin E… anything, as she writes it
  // Ours by name in her language; hers as she wrote it
  const tabletName = (x: string) => (t.tablets as Record<string, string>)[x] ?? capital(x);
  const pickTablet = (x: string) => {
    if (!m) return;
    const next = supplementOrder(takes.includes(x) ? takes.filter((y) => y !== x) : [...takes, x]);
    buzz('step');
    setMe({ ...m, supplements: next });
    setSupplements(next).catch(() => setMe(m)); // offline: back as it was, she can tap again
  };
  const addOwn = () => {
    const x = own.replace(/,/g, ' ').trim();
    if (x && !takes.some((y) => y.toLowerCase() === x.toLowerCase() || tabletName(y).toLowerCase() === x.toLowerCase())) pickTablet(x);
    setOwn('');
  };
  const toggleTablet = (x: string) => {
    const on = taken.includes(x);
    if (!on) buzz('tick');
    const next = on ? taken.filter((y) => y !== x) : [...taken, x];
    celebrateIf(doneCount, count(next, feeds));
    setTaken(next);
  };
  const addFeed = () => {
    buzz(feeds + 1 === feedsDone ? 'tick' : 'step'); // the feed that reaches the goal feels like a tick
    celebrateIf(doneCount, count(taken, feeds + 1));
    addToday('feeds');
    setNow(Date.now());
  };

  // Shown with a capital first letter ("sakshi" → "Sakshi"); Devanagari has no case and stays as it is.
  const name = m?.name ? capital(m.name) : undefined;
  const baby = m?.baby?.name ? capital(m.baby.name) : undefined;
  const daySub = known
    ? [t.dayWith(m!.day!, baby), monthOfLife(m!.day!, lang).name].join(' · ')
    : t.sub;

  return (
    <View style={s.safe}>
      <Animated.ScrollView onScroll={tabScroll} scrollEventThrottle={16}
        contentContainerStyle={[s.scroll, { paddingTop: insets.top + 8, paddingBottom: tabSpace }]}>
        {/* The header (Direction D): plain cream, her initial, her name and day, the language and SOS. */}
        {/* The controls on one row, her name and day on the full width under them: a name never gets cut (9 Dec) */}
        <Rise i={0} style={s.header}>
          <View style={s.headRow}>
            <PressScale onPress={() => router.push('/profile')} label={t.profile} style={s.avatar}>
              {known ? <Text style={s.avatarText}>{name!.slice(0, 1)}</Text> : <Icon name="baby" size={20} color={c.roseD} />}
            </PressScale>
            <View style={s.fill} />
            <LangPill />
            <NightToggle />
            <PressScale onPress={() => onGo('sos')} label={t.sos} style={s.sos}>
              <Text style={s.sosText}>SOS</Text>
            </PressScale>
          </View>
          <Text style={s.hello} accessibilityRole="header" numberOfLines={2}>{t.hello(name)}</Text>
          <Text style={s.sub} numberOfLines={2}>{daySub}</Text>
        </Rise>

        {!known && m !== null ? (
          <Rise i={1}>
            <PressScale onPress={() => onGo('talk')} style={[s.card, s.welcome]}>
              <TileArt name="chat" size={44} />
              <View style={s.fill}>
                <Text style={s.cardTitle}>{t.welcome}</Text>
                <Text style={s.caption}>{t.welcomeSub}</Text>
              </View>
              <Icon name="chevron" size={20} color={c.muted} />
            </PressScale>
          </Rise>
        ) : null}


        {failed && (
          <View style={s.offline} accessibilityLiveRegion="polite">
            <Text style={s.offlineText}>{t.offline}</Text>
            <PressScale onPress={load} style={s.retry}>
              <Text style={s.retryText}>{t.retry}</Text>
            </PressScale>
          </View>
        )}

        {/* The one main action, with a still waveform: Sakhi listens */}
        <Rise i={2}>
          <PressScale onPress={() => onGo('talk')} style={s.talk}>
            <Icon name="mic" size={22} color="#FFFFFF" />
            <Text style={s.talkText}>{t.talk}</Text>
            <View style={s.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {WAVE.map((h, k) => <View key={k} style={[s.waveBar, { height: h }]} />)}
            </View>
          </PressScale>
        </Rise>

        {known && (
          <>
            {/* This month of the baby's life: how far along it she is */}
            <Rise i={3} style={[s.card, s.month]}>
              <View style={s.rowBetween}>
                <Text style={s.cardTitle}>{monthOfLife(m!.day!, lang).name}</Text>
                <Text style={s.caption}>{t.monthDone(m!.day! - monthOfLife(m!.day!, lang).first + 1)}</Text>
              </View>
              <View style={s.track} accessibilityElementsHidden importantForAccessibility="no">
                <Animated.View style={[mo.barFill, { width: `${((m!.day! - monthOfLife(m!.day!, lang).first + 1) / 30) * 100}%` as `${number}%` }]} />
              </View>
            </Rise>

            {/* Today's care: feeds and the tablets she takes in one card; all of today's things done: petals */}
            <Rise i={4} style={s.card}>
              <Text style={s.careTitle}>{t.care}</Text>
              <View style={s.careRow}>
                <View style={s.fill}>
                  <Text style={s.label}>{t.feed}</Text>
                  <Animated.View key={feeds} style={mo.countIn}>
                    <Text style={s.bigNum}>{feeds}</Text>
                  </Animated.View>
                  {/* No target: "As often as your baby wants" (NHS, from the server); after a feed, the time since it */}
                  {(!!m?.feed_note || !!lastFeed) && (
                    <Text style={s.pill}>
                      {lastFeed ? t.ago(Math.round((Math.max(now, lastFeed) - lastFeed) / 60000)) : m?.feed_note?.[lang]}
                    </Text>
                  )}
                </View>
                <PressScale onPress={addFeed} label={`${t.feedAdd}, ${feeds}`} style={s.plus}>
                  <Icon name="plus" size={24} color={c.onRose} />
                </PressScale>
              </View>
              {takes.map((x) => (
                <TabletRow key={x} label={tabletName(x)} on={taken.includes(x)} status={taken.includes(x) ? t.takenYes : t.takenNo}
                  onToggle={toggleTablet} id={x} />
              ))}
              <View style={s.divider} />
              {picking ? (
                <View style={s.pick}>
                  <Text style={s.label}>{t.whichTablets}</Text>
                  <View style={s.chips}>
                    {supplementOrder([...SUPPLEMENTS, ...takes]).map((x) => (
                      <TabletChip key={x} id={x} label={tabletName(x)} on={takes.includes(x)} onToggle={pickTablet} />
                    ))}
                  </View>
                  <View style={s.ownRow}>
                    <TextInput value={own} onChangeText={setOwn} onSubmitEditing={addOwn} placeholder={t.own} maxLength={30}
                      placeholderTextColor={c.muted} selectionColor={c.pink3} cursorColor={c.rose} returnKeyType="done"
                      accessibilityLabel={t.own} style={s.ownInput} />
                    {!!own.trim() && (
                      <PressScale onPress={addOwn} label={t.ownAdd} style={s.ownAdd}>
                        <Text style={s.chipTextOn}>{t.ownAdd}</Text>
                      </PressScale>
                    )}
                  </View>
                  <PressScale onPress={() => setPicking(false)} label={t.pickDone} style={s.pickDone}>
                    <Text style={s.pickDoneText}>{t.pickDone}</Text>
                  </PressScale>
                </View>
              ) : (
                <PressScale onPress={() => setPicking(true)} label={takes.length ? t.editTablets : t.addTablets} style={s.careRow}>
                  <View style={s.fill}>
                    <Text style={takes.length ? s.caption : s.label}>{takes.length ? t.editTablets : t.addTablets}</Text>
                    {!takes.length && <Text style={s.caption}>{t.addTabletsSub}</Text>}
                  </View>
                  <Icon name={takes.length ? 'chevron' : 'plus'} size={takes.length ? 16 : 20} color={c.roseD} />
                </PressScale>
              )}
              {doneCount === things && <Text style={s.allDone} accessibilityLiveRegion="polite">{t.allDone}</Text>}
              <Celebrate play={burst} />
            </Rise>

            {/* Milestones: the next vaccine visit (Baby) and the check-in (Talk), equal height */}
            <Rise i={5} style={s.row}>
              <PressScale onPress={() => onGo('baby')} outer={s.fill} style={[s.card, s.mile, s.mileSage]}
                label={`${t.vaccine}: ${jab ? `${hi ? jab.when_hi : jab.when}, ${t.vaccineIn(jab.in)}` : t.vaccinesDone}`}>
                <View style={[s.mileIcon, { backgroundColor: c.card }]}>
                  <Icon name="shield" size={18} color={c.tealInk} />
                </View>
                <Text style={[s.mileLabel, { color: c.tealInk }]} numberOfLines={1}>{t.vaccine}</Text>
                <Text style={s.mileValue}>{jab ? (hi ? jab.when_hi : jab.when) : t.vaccinesDone}</Text>
                {jab && <Text style={s.caption}>{t.vaccineIn(jab.in)}</Text>}
              </PressScale>
              <PressScale onPress={() => onGo('mood')} outer={s.fill} style={[s.card, s.mile]}
                label={`${t.mood}: ${moodDone ? t.moodDone : t.moodDue}`}>
                <View style={[s.mileIcon, { backgroundColor: c.blush }]}>
                  <Icon name="heart" size={18} color={c.roseD} />
                </View>
                <Text style={s.mileLabel} numberOfLines={1}>{t.mood}</Text>
                <View style={s.mileFoot}>
                  <Text style={[s.mileValue, s.fill, !moodDone && { color: c.roseD }]}>{moodDone ? t.moodDone : t.moodDue}</Text>
                  <Icon name="chevron" size={18} color={c.muted} />
                </View>
              </PressScale>
            </Rise>
          </>
        )}



        {/* For her: tips chosen in code from her own first-run answers and her day (app/personal.json, each with
            its source), her baby's name in them. Never a screen's own words. */}
        {!!m?.for_you?.length && (
          <Rise i={7} style={s.forYou}>
            <Text style={s.sectionTitle} accessibilityRole="header">{t.forYou}</Text>
            {m.for_you.map((tip) => (
              <View key={tip.id} style={[s.card, s.tipCard]}>
                <Text style={s.tipTitle}>{hi ? tip.title_hi : tip.title}</Text>
                <Text style={s.tipText}>{hi ? tip.say_hi : tip.say}</Text>
                <PressScale onPress={() => Linking.openURL(tip.url)} role="link" outer={s.tipSourceOuter} style={s.tipSource}>
                  <Icon name="shield" size={16} color={c.teal} />
                  <Text style={s.tipSourceText}>{tip.source}</Text>
                </PressScale>
              </View>
            ))}
          </Rise>
        )}
      </Animated.ScrollView>

      {/* Once she scrolls: a slim cream bar with her name and SOS, a hairline under it */}
      <Animated.View pointerEvents={compact ? 'auto' : 'none'} style={[s.topBar, { paddingTop: insets.top + 6 }, topBar]}
        accessibilityElementsHidden={!compact} importantForAccessibility={compact ? 'auto' : 'no-hide-descendants'}>
        <Text style={s.topName} numberOfLines={1}>{t.hello(name)}</Text>
        <PressScale onPress={() => onGo('sos')} label={t.sos} style={s.sos}>
          <Text style={s.sosText}>SOS</Text>
        </PressScale>
      </Animated.View>
    </View>
  );
}

// A still waveform on the Talk button: Sakhi listens. Static (loops are for state only).
const WAVE = [6, 12, 18, 10, 22, 14, 8, 16, 6];

// One supplement to choose, while she adds or changes hers in Today's care.
function TabletChip({ id, label, on, onToggle }: { id: string; label: string; on: boolean; onToggle: (x: string) => void }) {
  return (
    <PressScale onPress={() => onToggle(id)} role="checkbox" checked={on} label={label} style={[s.chip, on && s.chipOn]}>
      {on && <Icon name="check" size={14} color={c.roseD} />}
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </PressScale>
  );
}

// One tablet she takes, in Today's care: a tap ticks it for today.
function TabletRow({ id, label, on, status, onToggle }: { id: string; label: string; on: boolean; status: string; onToggle: (x: string) => void }) {
  return (
    <>
      <View style={s.divider} />
      <PressScale onPress={() => onToggle(id)} role="checkbox" checked={on} label={label} style={s.careRow}>
        <View style={s.fill}>
          <Text style={s.label}>{label}</Text>
          <Text style={[s.caption, on && { color: c.tealInk }]}>{status}</Text>
        </View>
        <Tick on={on} size={16} color={c.sage} />
      </PressScale>
    </>
  );
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: 12 },
  scroll: { paddingHorizontal: 16, gap: 12 },
  topBar: {
    position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: c.bg,
    flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: c.border,
  },
  topName: { flex: 1, fontFamily: f.bold, fontSize: 18, lineHeight: 24, color: c.ink },

  header: { gap: 2, marginBottom: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, marginBottom: 10 },
  avatar: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: c.blush, borderWidth: 1.5, borderColor: c.pink2,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontFamily: f.bold, fontSize: 16, color: c.roseD },
  hello: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink, letterSpacing: -0.4 },
  sub: { fontFamily: f.medium, fontSize: 14, lineHeight: 20, color: c.muted },
  sos: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.red, alignItems: 'center', justifyContent: 'center' },
  sosText: { fontFamily: f.bold, fontSize: 12, color: '#FFFFFF', letterSpacing: 0.4 },

  card: { ...cardBox, padding: 16 },
  cardTitle: { fontFamily: f.semi, fontSize: 15, lineHeight: 20, color: c.ink },
  caption: { fontFamily: f.medium, fontSize: 12, lineHeight: 16, color: c.muted },
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.sand, borderRadius: 12, padding: 12 },
  offlineText: { flex: 1, fontFamily: f.medium, fontSize: 14, color: c.ink },
  retry: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: c.card, justifyContent: 'center' },
  retryText: { fontFamily: f.bold, fontSize: 14, color: c.roseD },


  talk: {
    height: 52, borderRadius: 14, backgroundColor: c.rose, flexDirection: 'row', gap: 10, paddingHorizontal: 18,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  talkText: { fontFamily: f.bold, fontSize: 17, color: '#FFFFFF' },
  wave: { position: 'absolute', right: 18, flexDirection: 'row', alignItems: 'center', gap: 3 },
  waveBar: { width: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.45)' },

  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  month: { gap: 12, paddingVertical: 14 },
  track: { height: 6, borderRadius: 3, backgroundColor: c.sand, overflow: 'hidden' },
  careTitle: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink, marginBottom: 12 },
  label: { fontFamily: f.medium, fontSize: 15, lineHeight: 20, color: c.ink },
  pill: {
    alignSelf: 'flex-start', marginTop: 6, fontFamily: f.medium, fontSize: 12, lineHeight: 16, color: c.roseD,
    backgroundColor: c.blush, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden',
  },
  allDone: { fontFamily: f.semi, fontSize: 13, color: c.tealInk, marginTop: 8 },
  careRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  bigNum: { fontFamily: f.bold, fontSize: 28, lineHeight: 32, color: c.ink, fontVariant: ['tabular-nums'], marginTop: 2 },
  bigOf: { fontFamily: f.semi, fontSize: 15, color: c.muted },
  plus: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, backgroundColor: c.border, marginVertical: 14 },
  pick: { gap: 10 },
  ownRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ownInput: {
    flex: 1, minHeight: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.border,
    backgroundColor: c.sand, fontFamily: f.regular, fontSize: 15, color: c.ink,
  },
  ownAdd: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: c.blush, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: 999,
    backgroundColor: c.sand, borderWidth: 1, borderColor: c.border,
  },
  chipOn: { backgroundColor: c.blush, borderColor: c.roseD },
  chipText: { fontFamily: f.medium, fontSize: 14, color: c.ink },
  chipTextOn: { color: c.roseD },
  pickDone: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 18, borderRadius: 999, backgroundColor: c.rose, justifyContent: 'center' },
  pickDoneText: { fontFamily: f.semi, fontSize: 14, color: c.onRose },

  mile: { flex: 1, gap: 6, minHeight: 148 },
  mileSage: { backgroundColor: c.tealL, borderColor: c.tealLine },
  mileIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  mileLabel: { fontFamily: f.medium, fontSize: 14, color: c.muted },
  mileFoot: { flexDirection: 'row', alignItems: 'center', marginTop: 'auto' },
  mileValue: { fontFamily: f.bold, fontSize: 18, lineHeight: 24, color: c.ink },

  forYou: { gap: 12, marginTop: 8 },
  sectionTitle: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink },
  tipCard: { gap: 8 },
  tipTitle: { fontFamily: f.semi, fontSize: 15, lineHeight: 20, color: c.roseD },
  tipText: { fontFamily: f.regular, fontSize: 14, lineHeight: 21, color: c.ink },
  tipSourceOuter: { alignSelf: 'stretch' },
  tipSource: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  tipSourceText: { flex: 1, fontFamily: f.semi, fontSize: 12, lineHeight: 16, color: c.tealInk },
}));

// Styles that carry Reanimated CSS transitions (RN's own StyleSheet types don't know them).
const mo = themed(() => css.create({
  // The feed count rolls up 6 px when it changes: under 150 ms, it is tapped many times a day.
  countIn: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 6 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '140ms',
    animationTimingFunction: CSS_EASE_OUT,
  },
  // Absolute and childless, so animating width re-lays-out nothing else (and keeps the round end).
  barFill: {
    position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 2, backgroundColor: c.rose,
    transitionProperty: 'width', transitionDuration: '450ms', transitionTimingFunction: CSS_EASE_OUT,
  },
}));
