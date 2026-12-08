import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  css,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle } from 'react-native-svg';
import { logOut, me as loadMe, setFeeling, type Face, type Me } from './api';
import Planner from './Planner';
import { c, f } from './theme';
import { addToday, age, buzz, Celebrate, CSS_EASE_OUT, EASE_OUT, FaceIcon, HeroGradient, Icon, monthOfLife, PressScale, Rise, setLang, TileArt, Tick, useLang, useTabScroll, useTabSpace, useToday, type Lang } from './ui';

// Everything about her comes from the server (/api/me): her name and day, the next vaccine visit, whether a mood check
// is due, and today's food plan (Planner.tsx). Iron and feeds are ticked on the phone only, until Tier 2 stores them.

const T = {
  en: {
    hello: (n?: string) => (n ? `Namaste ${n}` : 'Namaste'),
    sub: 'Sakhi is with you',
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
    ironNo: 'Not yet',
    feed: 'Feeds today',
    feedHint: '8–12 a day',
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
    ironNo: 'अभी नहीं',
    feed: 'आज दूध पिलाया',
    feedHint: 'दिन में 8–12 बार',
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

export type Go = 'talk' | 'sos' | 'mood' | 'baby' | 'safar' | 'sawaal';

export default function Home({ onGo }: { onGo: (to: Go) => void }) {
  const lang = useLang();
  const [iron, setIron] = useState(false);
  const { feeds } = useToday(); // shared with Baby's counter
  const t = T[lang];
  const hi = lang === 'hi';
  const tabSpace = useTabSpace();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(0);
  const tabScroll = useTabScroll(y); // the tab bar steps aside as she scrolls down; `y` shrinks the top
  // Past the hero, a slim gradient bar with her name and SOS fades in (and only then takes taps).
  const [compact, setCompact] = useState(false);
  useAnimatedReaction(() => y.get() > 130, (now, before) => {
    if (now !== before) scheduleOnRN(setCompact, now);
  });
  const topBar = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [110, 160], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(y.get(), [110, 160], [-14, 0], Extrapolation.CLAMP) }],
  }));
  // White status-bar text over the gradient, only while Ghar is open.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('dark');
    }, []),
  );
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
  // A card floats over the hero's bottom edge (the mood question, the nudge, or the welcome); with none, the hero
  // ends just below her name and everything else sits on the page, never on the gradient.
  const overlap = feelCard !== null || (!known && m !== null);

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
  };

  return (
    <View style={s.safe}>
      <Animated.ScrollView onScroll={tabScroll} scrollEventThrottle={16} contentContainerStyle={[s.scroll, { paddingBottom: tabSpace }]}>
        {/* The hero: a rose gradient up under the status bar, her name big. The status card floats over its edge. */}
        <View style={[s.heroTop, { paddingTop: insets.top + 14, paddingBottom: overlap ? 76 : 30 }]}>
          <HeroGradient />
          <Rise i={0} style={s.header}>
            <PressScale onPress={() => askLogOut(t)} label={t.out} style={s.avatar}>
              {known ? <Text style={s.avatarText}>{m!.name!.slice(0, 1)}</Text> : <Icon name="baby" size={24} color="#FFFFFF" />}
            </PressScale>
            <View style={s.fill} />
            <PressScale onPress={() => setLang(hi ? 'en' : 'hi')} label={t.langLabel} style={s.langBtn} glass>
              <Text style={s.langText}>{t.lang}</Text>
            </PressScale>
            <PressScale onPress={() => onGo('sos')} label={t.sos} style={s.sos}>
              <Text style={s.sosText}>SOS</Text>
            </PressScale>
          </Rise>
          <Rise i={0}>
            <Text style={s.hello} accessibilityRole="header">{t.hello(m?.name)}</Text>
            <Text style={s.sub}>{t.sub}</Text>
          </Rise>
        </View>

        {/* How she feels today: one tap, floating over the hero's edge. Until she has told Sakhi: a welcome. */}
        {feelCard === 'ask' || feelCard === 'thanks' ? (
          <Rise i={1} style={s.lift}>
            <Animated.View style={[s.card, s.feelCard, feelCard === 'thanks' && mo.leave]}>
              <Text style={s.feelQ}>{feelCard === 'thanks' ? t.feelThanks : t.feelQ}</Text>
              <View style={s.faces} accessibilityRole="radiogroup">
                {([1, 2, 3, 4, 5] as const).map((n) => (
                  <PressScale key={n} onPress={() => pickFeeling(n)} role="checkbox" checked={feel === n} label={t.faces[n - 1]}
                    disabled={feelCard === 'thanks'}
                    style={[s.face, feel === n && s.faceOn, feel !== null && feel !== n && s.faceDim]}>
                    <FaceIcon face={n} size={feel === n ? 48 : 40} />
                  </PressScale>
                ))}
              </View>
            </Animated.View>
          </Rise>
        ) : feelCard === 'nudge' ? (
          <Rise i={1} style={s.lift}>
            <PressScale onPress={() => onGo('mood')} role="link" style={[s.card, s.nudge]}>
              <FaceIcon face={feel as Face} size={36} />
              <Text style={[s.feelLinkText, s.fill]}>{t.feelLow}</Text>
              <Icon name="chevron" size={20} color={c.roseD} />
            </PressScale>
          </Rise>
        ) : known ? null : m !== null ? (
          <Rise i={1} style={s.lift}>
            <PressScale onPress={() => onGo('talk')} style={[s.card, s.welcome]}>
              <View style={s.welcomeIcon}><Icon name="chat" size={26} color={c.rose} /></View>
              <View style={s.fill}>
                <Text style={s.welcomeTitle}>{t.welcome}</Text>
                <Text style={s.metaLabel}>{t.welcomeSub}</Text>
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

        {/* The one main action */}
        <Rise i={2}>
          <PressScale onPress={() => onGo('talk')} style={s.talk}>
            <Icon name="mic" size={24} color="#FFFFFF" />
            <Text style={s.talkText}>{t.talk}</Text>
          </PressScale>
        </Rise>

        {/* Today at a glance: a bento of tiles, each one tap from where it is done */}
        {known && (
          <Rise i={3} style={s.bento}>
            <View style={s.bentoRow}>
              <PressScale onPress={() => onGo('safar')} outer={s.fill} style={[s.tile, s.tileTall]}
                label={`${age(m!.day!, lang).n} ${age(m!.day!, lang).unit}, ${monthOfLife(m!.day!, lang).name}`}>
                <DayRing day={m!.day!} lang={lang} />
                <Text style={s.tileSmall}>{monthOfLife(m!.day!, lang).name}</Text>
              </PressScale>
              <View style={[s.fill, s.gap12]}>
                <PressScale onPress={() => onGo('baby')} style={s.tile}
                  label={`${t.vaccine}: ${jab ? `${hi ? jab.when_hi : jab.when}, ${t.vaccineIn(jab.in)}` : t.vaccinesDone}`}>
                  <View style={s.tileHead}>
                    <TileArt name="shield" size={36} tone="teal" />
                    <Text style={s.tileLabel} numberOfLines={1}>{t.vaccine}</Text>
                  </View>
                  <Text style={s.tileValue}>{jab ? (hi ? jab.when_hi : jab.when) : t.vaccinesDone}</Text>
                  {jab && <Text style={s.tileSmall}>{t.vaccineIn(jab.in)}</Text>}
                </PressScale>
                <PressScale onPress={() => onGo('mood')} style={s.tile} label={`${t.mood}: ${moodDone ? t.moodDone : t.moodDue}`}>
                  <View style={s.tileHead}>
                    <TileArt name="heart" size={36} />
                    <Text style={s.tileLabel} numberOfLines={1}>{t.mood}</Text>
                  </View>
                  <Text style={[s.tileValue, !moodDone && { color: c.rose }]}>{moodDone ? t.moodDone : t.moodDue}</Text>
                </PressScale>
              </View>
            </View>

            <View style={s.bentoRow}>
              <View style={[s.tile, s.fill]}>
                <View style={s.tileHead}>
                  <TileArt name="baby" size={36} />
                  <Text style={s.tileLabel} numberOfLines={1}>{t.feed}</Text>
                </View>
                <View style={s.feedRow}>
                  <Animated.View key={feeds} style={mo.countIn}>
                    <Text style={s.bigNum}>{feeds}<Text style={s.bigOf}> / 8</Text></Text>
                  </Animated.View>
                  <PressScale onPress={addFeed} label={`${t.feedAdd}, ${feeds}`} style={s.plus}>
                    <Icon name="plus" size={22} color="#FFFFFF" />
                  </PressScale>
                </View>
                <View style={s.bar} accessibilityElementsHidden importantForAccessibility="no">
                  <Animated.View style={[mo.barFill, { width: `${Math.min(feeds / 8, 1) * 100}%` as `${number}%` }]} />
                </View>
                <Text style={s.tileSmall}>{t.feedHint}</Text>
              </View>
              <PressScale onPress={toggleIron} role="checkbox" checked={iron} label={t.iron} outer={s.fill}
                style={[s.tile, iron && s.tileDone]}>
                <View style={s.tileHead}>
                  <TileArt name={iron ? 'check' : 'plus'} size={36} tone={iron ? 'teal' : 'rose'} />
                  <Text style={s.tileLabel} numberOfLines={1}>{t.iron}</Text>
                </View>
                <View style={s.ironRow}>
                  <Tick on={iron} size={16} />
                  <Text style={[s.tileValue, iron && { color: c.tealInk }]}>{iron ? t.ironYes : t.ironNo}</Text>
                </View>
              </PressScale>
            </View>

            {/* Today's three: iron, 8 feeds, the check-in. All three: petals. */}
            <View style={[s.tile, s.doneRow]} accessibilityLiveRegion="polite">
              <View style={s.dots}>
                {[0, 1, 2].map((k) => <View key={k} style={[s.dot, k < doneCount && s.dotOn]} />)}
              </View>
              <Text style={[s.doneText, doneCount === 3 && { color: c.tealInk }]}>{doneCount === 3 ? t.allDone : t.done(doneCount)}</Text>
              <Celebrate play={burst} />
            </View>
          </Rise>
        )}

        {/* For her: tips chosen in code from her own first-run answers and her day (app/personal.json, each with
            its source), her baby's name in them. Never a screen's own words. */}
        {!!m?.for_you?.length && (
          <Rise i={4} style={s.forYou}>
            <Text style={s.sectionTitle} accessibilityRole="header">{t.forYou}</Text>
            {m.for_you.map((tip) => (
              <View key={tip.id} style={[s.card, s.tipCard]}>
                <Text style={s.tipTitle}>{hi ? tip.title_hi : tip.title}</Text>
                <Text style={s.tipText}>{hi ? tip.say_hi : tip.say}</Text>
                <PressScale onPress={() => Linking.openURL(tip.url)} role="link" style={s.tipSource}>
                  <Icon name="shield" size={16} color={c.teal} />
                  <Text style={s.tipSourceText} numberOfLines={1}>{tip.source}</Text>
                </PressScale>
              </View>
            ))}
          </Rise>
        )}

        {/* Today's food plan, made for her (Planner.tsx): weakness and sugar dips after birth come from long gaps
            between meals. */}
        <Rise i={5}>
          <Planner />
        </Rise>

      </Animated.ScrollView>

      {/* The hero, shrunk: once she scrolls past it */}
      <Animated.View pointerEvents={compact ? 'auto' : 'none'} style={[s.topBar, { paddingTop: insets.top + 8 }, topBar]}
        accessibilityElementsHidden={!compact} importantForAccessibility={compact ? 'auto' : 'no-hide-descendants'}>
        <HeroGradient glow={false} />
        <Text style={s.topName} numberOfLines={1}>{t.hello(m?.name)}</Text>
        <PressScale onPress={() => onGo('sos')} label={t.sos} style={[s.sos, s.sosSmall]}>
          <Text style={s.sosText}>SOS</Text>
        </PressScale>
      </Animated.View>
    </View>
  );
}

// The ring shows her age (days, then weeks, then months) and fills through this month of the baby's life, fresh
// each month: no end point, because recovery goes on for months (no "/ 42"). It draws itself again each time
// Ghar comes into view, after the card has arrived.
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function DayRing({ day, lang }: { day: number; lang: Lang }) {
  const a = age(day, lang);
  const month = monthOfLife(day, lang);
  const r = 38;
  const len = 2 * Math.PI * r;
  const target = ((day - month.first + 1) / 30) * len;
  const drawn = useSharedValue(0);

  useFocusEffect(
    useCallback(() => {
      drawn.set(0);
      drawn.set(withDelay(200, withTiming(target, { duration: 900, easing: EASE_OUT, reduceMotion: ReduceMotion.System })));
    }, [drawn, target]),
  );

  const arc = useAnimatedProps(() => ({ strokeDashoffset: len - drawn.get() }));

  return (
    <View style={s.ring} accessible accessibilityLabel={`${a.n} ${a.unit}, ${month.name}`}>
      <Svg width={92} height={92} viewBox="0 0 92 92">
        <Circle cx={46} cy={46} r={r} fill="none" stroke={c.blush} strokeWidth={10} />
        <AnimatedCircle cx={46} cy={46} r={r} fill="none" stroke={c.rose} strokeWidth={10} strokeLinecap="round"
          strokeDasharray={`${len} ${len}`} animatedProps={arc} transform="rotate(-90 46 46)" />
      </Svg>
      <View style={s.ringCenter}>
        <Text style={s.ringNum}>{a.n}</Text>
        <Text style={s.ringLabel}>{a.unit}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 14 },
  // Full width (out past the scroll's side padding), rounded at the bottom, with room for the card to overlap.
  heroTop: {
    marginHorizontal: -18, paddingHorizontal: 20, gap: 18, overflow: 'hidden', zIndex: 0,
    borderBottomLeftRadius: 32, borderBottomRightRadius: 32,
  },
  lift: { marginTop: -62 },
  topBar: {
    position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 18, paddingBottom: 10, overflow: 'hidden', zIndex: 0,
    flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomLeftRadius: 20, borderBottomRightRadius: 20,
    shadowColor: c.roseD, shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  topName: { flex: 1, fontFamily: f.bold, fontSize: 18, color: '#FFFFFF' },
  sosSmall: { width: 40, height: 40, borderRadius: 20 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },


  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.heroChip, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: f.bold, fontSize: 21, color: '#FFFFFF' },
  hello: { fontFamily: f.bold, fontSize: 32, lineHeight: 38, color: '#FFFFFF', letterSpacing: -0.4 },
  sub: { fontFamily: f.medium, fontSize: 16, color: c.onHero, marginTop: 2 },
  langBtn: {
    minWidth: 48, height: 48, paddingHorizontal: 10, borderRadius: 24, borderWidth: 1.5, borderColor: c.border,
    backgroundColor: c.card, alignItems: 'center', justifyContent: 'center',
  },
  langText: { fontFamily: f.bold, fontSize: 16, color: c.ink },
  // Red on the rose gradient needs a white ring to stand apart.
  sos: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: c.red, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFFFFF',
  },
  sosText: { fontFamily: f.bold, fontSize: 14, color: '#FFFFFF', letterSpacing: 0.3 },

  card: {
    backgroundColor: c.card, borderRadius: 16, padding: 16,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  welcomeIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  welcomeTitle: { fontFamily: f.bold, fontSize: 17, lineHeight: 23, color: c.ink },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.line, borderRadius: 12, padding: 12 },
  offlineText: { flex: 1, fontFamily: f.medium, fontSize: 14, color: c.ink },
  retry: { minHeight: 40, paddingHorizontal: 14, borderRadius: 10, backgroundColor: c.card, justifyContent: 'center' },
  retryText: { fontFamily: f.bold, fontSize: 14, color: c.rose },
  tasks: { gap: 14 },
  ring: { width: 92, height: 92 },
  ringCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  ringNum: { fontFamily: f.bold, fontSize: 28, lineHeight: 30, color: c.ink },
  ringLabel: { fontFamily: f.regular, fontSize: 12, color: c.muted },
  metaLabel: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  metaValue: { fontFamily: f.bold, fontSize: 17, color: c.ink },

  feelCard: { gap: 12, alignItems: 'center' },
  feelQ: { fontFamily: f.bold, fontSize: 18, color: c.ink, textAlign: 'center' },
  faces: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
  face: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  faceOn: { backgroundColor: c.blush },
  faceDim: { opacity: 0.45 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  feelLinkText: { fontFamily: f.bold, fontSize: 15, color: c.roseD },

  bento: { gap: 12 },
  bentoRow: { flexDirection: 'row', gap: 12 },
  gap12: { gap: 12 },
  forYou: { gap: 12 },
  sectionTitle: { fontFamily: f.bold, fontSize: 20, lineHeight: 26, color: c.ink, marginTop: 6 },
  tipCard: { gap: 8 },
  tipTitle: { fontFamily: f.bold, fontSize: 17, lineHeight: 23, color: c.roseD },
  tipText: { fontFamily: f.regular, fontSize: 16, lineHeight: 24, color: c.ink },
  tipSource: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, alignSelf: 'flex-start' },
  tipSourceText: { fontFamily: f.semi, fontSize: 14, color: c.tealInk, flexShrink: 1 },
  tile: {
    backgroundColor: c.card, borderRadius: 20, padding: 14, gap: 6,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  tileTall: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  tileDone: { backgroundColor: c.tealL },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tileLabel: { flex: 1, fontFamily: f.semi, fontSize: 14, color: c.muted },
  tileValue: { fontFamily: f.bold, fontSize: 18, lineHeight: 23, color: c.ink },
  tileSmall: { fontFamily: f.medium, fontSize: 13, color: c.muted },
  feedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bigNum: { fontFamily: f.bold, fontSize: 30, lineHeight: 34, color: c.ink },
  bigOf: { fontFamily: f.semi, fontSize: 16, color: c.muted },
  plus: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center' },
  ironRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 12, overflow: 'visible' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.blush },
  dotOn: { backgroundColor: c.teal },
  doneText: { flex: 1, fontFamily: f.bold, fontSize: 16, color: c.ink },
  talk: {
    minHeight: 64, borderRadius: 18, backgroundColor: c.rose, flexDirection: 'row', gap: 10,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: c.rose, shadowOpacity: 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4,
  },
  talkText: { fontFamily: f.bold, fontSize: 19, color: '#FFFFFF' },
  callBtn: {
    width: 64, height: 64, borderRadius: 18, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.card,
    alignItems: 'center', justifyContent: 'center',
  },

  h2: { fontFamily: f.bold, fontSize: 18, color: c.ink },
  task: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  taskText: { fontFamily: f.medium, fontSize: 17, color: c.ink },
  taskDone: { color: c.muted }, // no strike-through: it sits on the Devanagari headline and reads as a letter
  bar: { height: 6, borderRadius: 3, backgroundColor: c.blush, overflow: 'hidden' },
  hint: { fontFamily: f.regular, fontSize: 13, color: c.muted },
  counter: {
    minWidth: 64, height: 48, borderRadius: 24, backgroundColor: c.blush, flexDirection: 'row', gap: 4,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, overflow: 'hidden',
  },
  counterNum: { fontFamily: f.bold, fontSize: 17, color: c.roseD },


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
    position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3, backgroundColor: c.pink3,
    transitionProperty: 'width', transitionDuration: '450ms', transitionTimingFunction: CSS_EASE_OUT,
  },
});
