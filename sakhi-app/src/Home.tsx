import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';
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
import { logOut, me as loadMe, setFeeling, type Face, type Me } from './api';
import { c, cardBox, f } from './theme';
import { addToday, buzz, capital, Celebrate, CSS_EASE_OUT, FaceIcon, Icon, LangPill, monthOfLife, PressScale, Rise, TileArt, Tick, useLang, useTabScroll, useTabSpace, useToday } from './ui';

// Everything about her comes from the server (/api/me): her name and day, the next vaccine visit, whether a mood check
// is due. (Today's food plan is its own tab, Nutrition.) Iron and feeds are ticked on the phone only, until Tier 2 stores them.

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
    feelQ: 'How are you feeling today?',
    feelThanks: 'Thank you for telling Sakhi',
    faces: ['Very low', 'Low', 'Okay', 'Good', 'Very good'],
    feelLow: 'Feeling low? Do the check-in',
    done: (n: number) => `${n} of 3 done today`,
    allDone: 'All done today. Well done!',
    iron: 'Iron tablet',
    ironYes: 'Taken',
    ironNo: 'Not yet taken',
    feed: 'Feeds today',
    feedHint: '8–12 recommended',
    ago: (min: number) => (min < 60 ? `${Math.max(1, min)} min ago` : `${Math.floor(min / 60)}h ago`),
    care: "Today's care",
    monthDone: (d: number) => `${d} of 30 days completed`,
    feedAdd: 'Fed once more',
    forYou: 'For you',
    lang: 'हिं',
    langLabel: 'हिंदी में देखो',
    sos: 'Help, emergency',
    out: 'Log out',
    outQ: 'Log out of this phone? Sakhi keeps your conversations; enter your number to come back.',
    outYes: 'Yes, log out',
    outNo: 'No',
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
    feelQ: 'आज आप कैसा महसूस कर रही हो?',
    feelThanks: 'सखी को बताने के लिए शुक्रिया',
    faces: ['बहुत उदास', 'उदास', 'ठीक-ठाक', 'अच्छा', 'बहुत अच्छा'],
    feelLow: 'मन भारी है? हाल-चेक करो',
    done: (n: number) => `आज 3 में से ${n} हो गए`,
    allDone: 'आज सब हो गया। शाबाश!',
    iron: 'आयरन की गोली',
    ironYes: 'ले ली',
    ironNo: 'अभी नहीं ली',
    feed: 'आज दूध पिलाया',
    feedHint: 'दिन में 8–12 बार',
    ago: (min: number) => (min < 60 ? `${Math.max(1, min)} मिनट पहले` : `${Math.floor(min / 60)} घंटे पहले`),
    care: 'आज की देखभाल',
    monthDone: (d: number) => `30 में से ${d} दिन पूरे`,
    feedAdd: 'एक बार और पिलाया',
    forYou: 'आपके लिए',
    lang: 'En',
    langLabel: 'See in English',
    sos: 'मदद, इमरजेंसी',
    out: 'लॉग आउट करो',
    outQ: 'इस फ़ोन से लॉग आउट करें? आपकी बातें सखी के पास रहेंगी, नंबर डाल कर वापस आ सकती हो।',
    outYes: 'हाँ, लॉग आउट',
    outNo: 'नहीं',
  },
};

// Her initial on Ghar logs this phone out, after asking (a stray tap must not). Nothing on the server is deleted:
// her number brings her straight back. React Native's Alert does nothing on the web, so the browser's own confirm.
function askLogOut(t: (typeof T)['hi']) {
  if (Platform.OS === 'web') {
    if (window.confirm(t.outQ)) logOut();
    return;
  }
  Alert.alert(t.out, t.outQ, [
    { text: t.outNo, style: 'cancel' },
    { text: t.outYes, style: 'destructive', onPress: () => logOut() },
  ]);
}

// Motion: each block arrives with Rise (ui.tsx) every time Ghar comes into view, one after another.

export type Go = 'talk' | 'sos' | 'mood' | 'baby' | 'safar';

export default function Home({ onGo }: { onGo: (to: Go) => void }) {
  const lang = useLang();
  const [iron, setIron] = useState(false);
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
  const [picked, setPicked] = useState<Face | null>(null); // the face she tapped, until the server's next answer

  // Every time Ghar opens, so what she just told Sakhi shows here at once.
  const load = useCallback(() => {
    loadMe()
      .then((d) => {
        setMe(d);
        setPicked(null); // the server's answer is the truth again
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useFocusEffect(load);

  const known = !!m?.name;
  const jab = m?.next_vaccine;
  const moodDone = known && !m?.mood_due;
  const count = (ironNow: boolean, feedsNow: number) => Number(ironNow) + Number(feedsNow >= 8) + Number(moodDone);
  const doneCount = count(iron, feeds);

  // Her face today: what she tapped (shown at once), else what the server remembers from earlier today.
  const feel = picked ?? m?.feeling_today ?? null;
  // Once she answers, the question goes: a short thank-you, then the card fades away (and stays away until tomorrow).
  // A low face while today's check-in is still due leaves one line instead: the way to the check-in stays in reach.
  const [thanking, setThanking] = useState(false);
  const thanksTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(thanksTimer.current), []);
  const pickFeeling = (face: Face) => {
    buzz('tick');
    setPicked(face);
    setThanking(true);
    clearTimeout(thanksTimer.current);
    thanksTimer.current = setTimeout(() => setThanking(false), THANKS_MS);
    setFeeling(face).catch(() => {}); // offline: it shows today on this phone, and she can tap again later
  };
  const lowNudge = feel !== null && feel <= 2 && !moodDone;
  const feelCard = !known ? null : feel === null ? 'ask' : thanking ? 'thanks' : lowNudge ? 'nudge' : null;

  // Petals when the third of today's three things gets done (her own tap, so never on a plain load).
  const [burst, setBurst] = useState(0);
  const celebrateIf = (before: number, after: number) => {
    if (before < 3 && after === 3) {
      setBurst((b) => b + 1);
      buzz('tick');
    }
  };
  const toggleIron = () => {
    if (!iron) buzz('tick');
    celebrateIf(doneCount, count(!iron, feeds));
    setIron(!iron);
  };
  const addFeed = () => {
    buzz(feeds + 1 === 8 ? 'tick' : 'step'); // the feed that completes the task feels like a tick
    celebrateIf(doneCount, count(iron, feeds + 1));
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
            <PressScale onPress={() => askLogOut(t)} label={t.out} style={s.avatar}>
              {known ? <Text style={s.avatarText}>{name!.slice(0, 1)}</Text> : <Icon name="baby" size={20} color={c.roseD} />}
            </PressScale>
            <View style={s.fill} />
            <LangPill />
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

            {/* Today's care: feeds and the iron tablet in one card; all three of today's things done: petals */}
            <Rise i={4} style={s.card}>
              <Text style={s.careTitle}>{t.care}</Text>
              <View style={s.careRow}>
                <View style={s.fill}>
                  <Text style={s.label}>{t.feed}</Text>
                  <Animated.View key={feeds} style={mo.countIn}>
                    <Text style={s.bigNum}>{feeds}<Text style={s.bigOf}> / 8</Text></Text>
                  </Animated.View>
                  <Text style={s.pill}>
                    {t.feedHint}
                    {lastFeed ? `  •  ${t.ago(Math.round((Math.max(now, lastFeed) - lastFeed) / 60000))}` : ''}
                  </Text>
                </View>
                <PressScale onPress={addFeed} label={`${t.feedAdd}, ${feeds}`} style={s.plus}>
                  <Icon name="plus" size={24} color={c.card} />
                </PressScale>
              </View>
              <View style={s.divider} />
              <PressScale onPress={toggleIron} role="checkbox" checked={iron} label={t.iron} style={s.careRow}>
                <View style={s.fill}>
                  <Text style={s.label}>{t.iron}</Text>
                  <Text style={[s.caption, iron && { color: c.tealInk }]}>{iron ? t.ironYes : t.ironNo}</Text>
                </View>
                <Tick on={iron} size={16} color={c.sage} />
              </PressScale>
              {doneCount === 3 && <Text style={s.allDone} accessibilityLiveRegion="polite">{t.allDone}</Text>}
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

        {/* How she feels today: one tap. Until she has told Sakhi: a welcome. */}
        {feelCard === 'ask' || feelCard === 'thanks' ? (
          <Rise i={6}>
            <Animated.View style={[s.card, s.feelCard, feelCard === 'thanks' && mo.leave]}>
              <Text style={s.feelQ}>{feelCard === 'thanks' ? t.feelThanks : t.feelQ}</Text>
              <View style={s.faces} accessibilityRole="radiogroup">
                {([1, 2, 3, 4, 5] as const).map((n) => (
                  <PressScale key={n} onPress={() => pickFeeling(n)} role="checkbox" checked={feel === n} label={t.faces[n - 1]}
                    disabled={feelCard === 'thanks'}
                    style={[s.face, feel === n && s.faceOn, feel !== null && feel !== n && s.faceDim]}>
                    <FaceIcon face={n} size={feel === n ? 44 : 38} />
                  </PressScale>
                ))}
              </View>
            </Animated.View>
          </Rise>
        ) : feelCard === 'nudge' ? (
          <Rise i={6}>
            <PressScale onPress={() => onGo('mood')} role="link" style={[s.card, s.nudge]}>
              <FaceIcon face={feel as Face} size={32} />
              <Text style={[s.feelLinkText, s.fill]}>{t.feelLow}</Text>
              <Icon name="chevron" size={20} color={c.roseD} />
            </PressScale>
          </Rise>
        ) : null}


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

const s = StyleSheet.create({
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

  feelCard: { gap: 12, alignItems: 'center' },
  feelQ: { fontFamily: f.semi, fontSize: 15, lineHeight: 20, color: c.ink, textAlign: 'center' },
  faces: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
  face: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  faceOn: { backgroundColor: c.blush },
  faceDim: { opacity: 0.45 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  feelLinkText: { fontFamily: f.semi, fontSize: 15, color: c.roseD },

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
});

// Styles that carry Reanimated CSS transitions (RN's own StyleSheet types don't know them).
const THANKS_MS = 1700;

const mo = css.create({
  // The answered question: holds a moment for the thank-you, then fades and lifts away.
  leave: {
    animationName: {
      '0%': { opacity: 1, transform: [{ translateY: 0 }] },
      '70%': { opacity: 1, transform: [{ translateY: 0 }] },
      '100%': { opacity: 0, transform: [{ translateY: -10 }] },
    },
    animationDuration: `${THANKS_MS}ms`,
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'forwards',
  },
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
});
