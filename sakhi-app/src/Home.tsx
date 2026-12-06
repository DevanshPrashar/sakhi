import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  css,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { logOut, me as loadMe, type Me } from './api';
import { c, f } from './theme';
import { addToday, age, buzz, CSS_EASE_OUT, EASE_OUT, Icon, monthOfLife, PressScale, setLang, useLang, useToday, type Lang } from './ui';

// Everything about her comes from the server (/api/me): her name and day, the next ASHA visit, whether a mood check
// is due, and the tip (a sourced card). Iron and feeds are ticked on the phone only, until Tier 2 stores them.

const T = {
  hinglish: {
    hello: (n?: string) => (n ? `Namaste ${n}` : 'Namaste'),
    sub: 'Sakhi aapke saath hai',
    welcome: 'Sakhi ko apna naam aur din batao',
    welcomeSub: 'Ek baar batao, phir Sakhi har baar yaad rakhegi.',
    offline: 'Sakhi ke server se jud nahi pa rahe.',
    retry: 'Phir se',
    visit: 'Agli ASHA visit',
    hospital: 'Sabse paas sarkari aspataal',
    km: (n: number) => `lagbhag ${n} km`,
    visitWhen: (d: number, inN: number) => (inN === 0 ? `Aaj · din ${d}` : `Din ${d} · ${inN} din baad`),
    mood: 'Haal-check',
    moodDue: 'Aaj · 10 sawaal',
    moodDone: 'Ho gaya',
    talk: 'Sakhi se baat karo',
    callMe: 'Mujhe call karo',
    tasks: 'Aaj ke kaam',
    done: (n: number) => `${n} / 3 ho gaye`,
    iron: 'Iron ki goli li',
    feed: 'Baby ko doodh pilaya',
    feedHint: 'din-raat mein 8–12 baar',
    feedAdd: 'Ek baar aur pilaya',
    moodTask: 'Haal-check do · 2 minute',
    tip: 'Aaj ki seekh',
    lang: 'हिं',
    langLabel: 'Hindi mein dekho',
    sos: 'Madad, emergency',
    out: 'Log out karo',
    outQ: 'Is phone se log out karein? Aapki baatein Sakhi ke paas rahengi, number daal kar wapas aa sakti ho.',
    outYes: 'Haan, log out',
    outNo: 'Nahi',
  },
  hi: {
    hello: (n?: string) => (n ? `नमस्ते ${n}` : 'नमस्ते'),
    sub: 'सखी आपके साथ है',
    welcome: 'सखी को अपना नाम और दिन बताओ',
    welcomeSub: 'एक बार बताओ, फिर सखी हर बार याद रखेगी।',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से',
    visit: 'अगली आशा विज़िट',
    hospital: 'सबसे पास सरकारी अस्पताल',
    km: (n: number) => `लगभग ${n} किमी`,
    visitWhen: (d: number, inN: number) => (inN === 0 ? `आज · दिन ${d}` : `दिन ${d} · ${inN} दिन बाद`),
    mood: 'हाल-चेक',
    moodDue: 'आज · 10 सवाल',
    moodDone: 'हो गया',
    talk: 'सखी से बात करो',
    callMe: 'मुझे कॉल करो',
    tasks: 'आज के काम',
    done: (n: number) => `${n} / 3 हो गए`,
    iron: 'आयरन की गोली ली',
    feed: 'बच्चे को दूध पिलाया',
    feedHint: 'दिन-रात में 8–12 बार',
    feedAdd: 'एक बार और पिलाया',
    moodTask: 'हाल-चेक दो · 2 मिनट',
    tip: 'आज की सीख',
    lang: 'Hi',
    langLabel: 'Hinglish mein dekho',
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

// ---- Motion (animate-expo): short durations, reduced motion respected everywhere ----

// First open: each block rises 12 px and fades in, 40 ms apart (CSS animations: they keep layout intact on the web).
const delay = (i: number) => ({ animationDelay: `${i * 40}ms` as const });

export type Go = 'talk' | 'call' | 'sos' | 'mood' | 'baby' | 'safar' | 'sawaal';

export default function Home({ onGo }: { onGo: (to: Go) => void }) {
  const lang = useLang();
  const [iron, setIron] = useState(false);
  const { feeds } = useToday(); // shared with Baby's counter
  const t = T[lang];
  const hi = lang === 'hi';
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
  const noAsha = !!m?.asha && m.asha.has !== 'yes'; // she told the first run no ASHA visits her (or doesn't know)
  const hospital = m?.near?.places.find((p) => p.group === 'hospital');
  const doneCount = Number(iron) + Number(feeds >= 8) + Number(known && !m?.mood_due);

  const toggleIron = () => {
    if (!iron) buzz('tick');
    setIron(!iron);
  };
  const addFeed = () => {
    buzz(feeds + 1 === 8 ? 'tick' : 'step'); // the feed that completes the task feels like a tick
    addToday('feeds');
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        {/* Header */}
        <Animated.View style={[s.header, mo.rise, delay(0)]}>
          <PressScale onPress={() => askLogOut(t)} label={t.out} style={s.avatar}>
            {known ? <Text style={s.avatarText}>{m!.name!.slice(0, 1)}</Text> : <Icon name="baby" size={24} color={c.roseD} />}
          </PressScale>
          <View style={s.fill}>
            <Text style={s.hello} accessibilityRole="header">{t.hello(m?.name)}</Text>
            <Text style={s.sub}>{t.sub}</Text>
          </View>
          <PressScale onPress={() => setLang(hi ? 'hinglish' : 'hi')} label={t.langLabel} style={s.langBtn}>
            <Text style={s.langText}>{t.lang}</Text>
          </PressScale>
          <PressScale onPress={() => onGo('sos')} label={t.sos} style={s.sos}>
            <Text style={s.sosText}>SOS</Text>
          </PressScale>
        </Animated.View>

        {failed && (
          <View style={s.offline} accessibilityLiveRegion="polite">
            <Text style={s.offlineText}>{t.offline}</Text>
            <PressScale onPress={load} style={s.retry}>
              <Text style={s.retryText}>{t.retry}</Text>
            </PressScale>
          </View>
        )}

        {/* Where she is: day ring, next ASHA visit, mood check. Until she has told Sakhi: a welcome. */}
        {known ? (
          <Animated.View style={[s.card, s.hero, mo.rise, delay(1)]}>
            <DayRing day={m!.day!} lang={lang} />
            <View style={[s.fill, { gap: 10 }]}>
              {/* ASHA visits only if an ASHA visits her; otherwise where her nearest government hospital is */}
              {noAsha ? (
                hospital && (
                  <PressScale onPress={() => onGo('sos')} label={`${t.hospital}: ${hospital.name}`}>
                    <Text style={s.metaLabel}>{t.hospital}</Text>
                    <Text style={s.metaValue} numberOfLines={2}>{hospital.name}</Text>
                    <Text style={s.metaLabel}>{t.km(hospital.km)}</Text>
                  </PressScale>
                )
              ) : m!.next_visit != null && (
                <View>
                  <Text style={s.metaLabel}>{t.visit}</Text>
                  <Text style={s.metaValue}>{t.visitWhen(m!.next_visit, m!.next_visit - m!.day!)}</Text>
                </View>
              )}
              <PressScale onPress={() => onGo('mood')}>
                <Text style={s.metaLabel}>{t.mood}</Text>
                <Text style={[s.metaValue, m!.mood_due && { color: c.rose }]}>{m!.mood_due ? t.moodDue : t.moodDone}</Text>
              </PressScale>
            </View>
          </Animated.View>
        ) : m !== null ? (
          <Animated.View style={[mo.rise, delay(1)]}>
            <PressScale onPress={() => onGo('talk')} style={[s.card, s.welcome]}>
              <View style={s.welcomeIcon}><Icon name="chat" size={26} color={c.rose} /></View>
              <View style={s.fill}>
                <Text style={s.welcomeTitle}>{t.welcome}</Text>
                <Text style={s.metaLabel}>{t.welcomeSub}</Text>
              </View>
              <Icon name="chevron" size={20} color={c.muted} />
            </PressScale>
          </Animated.View>
        ) : null}

        {/* The one main action */}
        <Animated.View style={[s.talkRow, mo.rise, delay(2)]}>
          <PressScale onPress={() => onGo('talk')} style={s.talk} outer={s.fill}>
            <Icon name="mic" size={24} color="#FFFFFF" />
            <Text style={s.talkText}>{t.talk}</Text>
          </PressScale>
          <PressScale onPress={() => onGo('call')} label={t.callMe} style={s.callBtn}>
            <Icon name="phone" size={24} color={c.rose} />
          </PressScale>
        </Animated.View>

        {/* Today's tasks */}
        <Animated.View style={[s.card, s.tasks, mo.rise, delay(3)]}>
          <View style={s.rowBetween}>
            <Text style={s.h2}>{t.tasks}</Text>
            <Text style={s.metaLabel}>{t.done(doneCount)}</Text>
          </View>

          <PressScale onPress={toggleIron} role="checkbox" checked={iron} style={s.task}>
            <Tick on={iron} />
            <Text style={[s.taskText, iron && s.taskDone]}>{t.iron}</Text>
          </PressScale>

          <View style={s.task}>
            <Tick on={feeds >= 8} />
            <View style={[s.fill, { gap: 6 }]}>
              <Text style={s.taskText}>{t.feed}</Text>
              <View style={s.bar} accessibilityElementsHidden importantForAccessibility="no">
                <Animated.View style={[mo.barFill, { width: `${Math.min(feeds / 12, 1) * 100}%` as `${number}%` }]} />
              </View>
              <Text style={s.hint}>{t.feedHint}</Text>
            </View>
            <PressScale onPress={addFeed} label={`${t.feedAdd}, ${feeds}`} style={s.counter}>
              <Animated.View key={feeds} style={mo.countIn}>
                <Text style={s.counterNum}>{feeds}</Text>
              </Animated.View>
              <Icon name="plus" size={16} color={c.roseD} />
            </PressScale>
          </View>

          {known && m!.mood_due && (
            <PressScale onPress={() => onGo('mood')} style={s.task}>
              <Tick on={false} />
              <Text style={[s.taskText, s.fill]}>{t.moodTask}</Text>
              <Icon name="chevron" size={20} color={c.muted} />
            </PressScale>
          )}
        </Animated.View>

        {/* Tip of the day: a different sourced card each day, from the server */}
        {m?.tip && (
          <Animated.View style={[s.tip, mo.rise, delay(4)]}>
            <Text style={s.h2}>{t.tip}</Text>
            <Text style={s.tipText}>{hi ? m.tip.say_hi : m.tip.say}</Text>
            <PressScale onPress={() => Linking.openURL(m.tip!.url)} role="link" style={s.source}>
              <Icon name="shield" size={16} color={c.teal} />
              <Text style={s.sourceText}>{m.tip.source}</Text>
            </PressScale>
          </Animated.View>
        )}
      </ScrollView>

    </SafeAreaView>
  );
}

// The ring shows her age (days, then weeks, then months) and fills through this month of the baby's life, fresh
// each month: no end point, because recovery goes on for months (no "/ 42"). It fills once, when Ghar opens.
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function DayRing({ day, lang }: { day: number; lang: Lang }) {
  const a = age(day, lang);
  const month = monthOfLife(day, lang);
  const r = 38;
  const len = 2 * Math.PI * r;
  const target = ((day - month.first + 1) / 30) * len;
  const drawn = useSharedValue(0);

  useEffect(() => {
    drawn.set(withTiming(target, { duration: 520, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [drawn, target]);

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

// A tick fills teal and the check grows in from 60%, 180 ms: it confirms a state, so it is quick and quiet.
function Tick({ on }: { on: boolean }) {
  return (
    <Animated.View style={[mo.tick, on && mo.tickOn]}>
      <Animated.View style={[mo.check, on && mo.checkOn]}>
        <Icon name="check" size={14} color="#FFFFFF" />
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 24, gap: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },


  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.pink2, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: f.bold, fontSize: 21, color: c.roseD },
  hello: { fontFamily: f.bold, fontSize: 23, lineHeight: 28, color: c.ink },
  sub: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  langBtn: {
    minWidth: 48, height: 48, paddingHorizontal: 10, borderRadius: 24, borderWidth: 1.5, borderColor: c.border,
    backgroundColor: c.card, alignItems: 'center', justifyContent: 'center',
  },
  langText: { fontFamily: f.bold, fontSize: 16, color: c.ink },
  sos: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.red, alignItems: 'center', justifyContent: 'center' },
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

  talkRow: { flexDirection: 'row', gap: 10 },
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

  tip: { backgroundColor: c.blush, borderRadius: 16, padding: 16, gap: 6 },
  tipText: { fontFamily: f.regular, fontSize: 17, lineHeight: 25, color: '#4A1530' },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
  sourceText: { fontFamily: f.bold, fontSize: 14, color: c.tealInk },

});

// Styles that carry Reanimated CSS transitions (RN's own StyleSheet types don't know them).
const mo = css.create({
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 12 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '260ms',
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'backwards',
  },
  // The feed count rolls up 6 px when it changes: under 150 ms, it is tapped many times a day.
  countIn: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 6 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '140ms',
    animationTimingFunction: CSS_EASE_OUT,
  },
  tick: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: c.pink3, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'transparent',
    transitionProperty: ['backgroundColor', 'borderColor'],
    transitionDuration: '180ms',
    transitionTimingFunction: CSS_EASE_OUT,
  },
  tickOn: { backgroundColor: c.teal, borderColor: c.teal },
  check: {
    opacity: 0, transform: [{ scale: 0.6 }],
    transitionProperty: ['opacity', 'transform'],
    transitionDuration: '180ms',
    transitionTimingFunction: CSS_EASE_OUT,
  },
  checkOn: { opacity: 1, transform: [{ scale: 1 }] },
  // Absolute and childless, so animating width re-lays-out nothing else (and keeps the round end).
  barFill: {
    position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3, backgroundColor: c.pink3,
    transitionProperty: 'width', transitionDuration: '200ms', transitionTimingFunction: CSS_EASE_OUT,
  },
});
