import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  css,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { c, f } from './theme';
import { buzz, CSS_EASE_OUT, EASE_OUT, Icon, PressScale, setLang, useLang } from './ui';

// ponytail: one sample mother until /api/me is wired (plan/05); every screen reads this shape.
const DEMO = { name: 'Priya', nameHi: 'प्रिया', place: 'Sitapur', placeHi: 'सीतापुर', day: 10, moodDue: true };

// ASHA home visits after delivery (plan/03): the next one is worked out from her day.
const VISIT_DAYS = [3, 7, 14, 21, 28, 42];

// Tip of the day = a real card, word for word (app/cards.json "ghutti").
const TIP = {
  hinglish: 'Pehle chhah mahine bacche ko sirf maa ka doodh chahiye, paani, shahad ya ghutti bhi nahi. Shahad aur ghutti se chhote bacche ko infection ho sakta hai.',
  hi: 'पहले छह महीने बच्चे को सिर्फ़ माँ का दूध चाहिए, पानी, शहद या घुट्टी भी नहीं। शहद और घुट्टी से छोटे बच्चे को इन्फ़ेक्शन हो सकता है।',
  source: 'WHO: Breastfeeding',
  url: 'https://www.who.int/health-topics/breastfeeding',
};

const T = {
  hinglish: {
    hello: (n: string) => `Namaste ${n}`,
    sub: (p: string) => `${p} · Sakhi aapke saath hai`,
    days: '/ 42 din',
    visit: 'Agli ASHA visit',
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
    tabs: ['Ghar', 'Baby', 'Safar', 'Sawaal'],
  },
  hi: {
    hello: (n: string) => `नमस्ते ${n}`,
    sub: (p: string) => `${p} · सखी आपके साथ है`,
    days: '/ 42 दिन',
    visit: 'अगली आशा विज़िट',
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
    tabs: ['घर', 'बच्चा', 'सफ़र', 'सवाल'],
  },
};

// ---- Motion (animate-expo): short durations, reduced motion respected everywhere ----

// First open: each block rises 12 px and fades in, 40 ms apart. Mount only; switching language does not replay it.
// First open: each block rises 12 px and fades in, 40 ms apart (CSS animations: they keep layout intact on the web).
const delay = (i: number) => ({ animationDelay: `${i * 40}ms` as const });

export type Go = 'talk' | 'call' | 'sos' | 'mood' | 'baby' | 'safar' | 'sawaal';

export default function Home({ onGo }: { onGo: (to: Go) => void }) {
  const lang = useLang();
  const [iron, setIron] = useState(true);
  const [feeds, setFeeds] = useState(6);
  const t = T[lang];
  const hi = lang === 'hi';
  const m = DEMO;

  const next = VISIT_DAYS.find((d) => d >= m.day);
  const doneCount = Number(iron) + Number(feeds >= 8) + Number(!m.moodDue);

  const toggleIron = () => {
    if (!iron) buzz('tick');
    setIron(!iron);
  };
  const addFeed = () => {
    buzz(feeds + 1 === 8 ? 'tick' : 'step'); // the feed that completes the task feels like a tick
    setFeeds(feeds + 1);
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        {/* Header */}
        <Animated.View style={[s.header, mo.rise, delay(0)]}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>{(hi ? m.nameHi : m.name).slice(0, 1)}</Text>
          </View>
          <View style={s.fill}>
            <Text style={s.hello} accessibilityRole="header">{t.hello(hi ? m.nameHi : m.name)}</Text>
            <Text style={s.sub}>{t.sub(hi ? m.placeHi : m.place)}</Text>
          </View>
          <PressScale onPress={() => setLang(hi ? 'hinglish' : 'hi')} label={t.langLabel} style={s.langBtn}>
            <Text style={s.langText}>{t.lang}</Text>
          </PressScale>
          <PressScale onPress={() => onGo('sos')} label={t.sos} style={s.sos}>
            <Text style={s.sosText}>SOS</Text>
          </PressScale>
        </Animated.View>

        {/* Where she is: day ring, next ASHA visit, mood check */}
        <Animated.View style={[s.card, s.hero, mo.rise, delay(1)]}>
          <DayRing day={m.day} label={t.days} />
          <View style={[s.fill, { gap: 10 }]}>
            {next !== undefined && (
              <View>
                <Text style={s.metaLabel}>{t.visit}</Text>
                <Text style={s.metaValue}>{t.visitWhen(next, next - m.day)}</Text>
              </View>
            )}
            <PressScale onPress={() => onGo('mood')}>
              <Text style={s.metaLabel}>{t.mood}</Text>
              <Text style={[s.metaValue, m.moodDue && { color: c.rose }]}>{m.moodDue ? t.moodDue : t.moodDone}</Text>
            </PressScale>
          </View>
        </Animated.View>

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

          {m.moodDue && (
            <PressScale onPress={() => onGo('mood')} style={s.task}>
              <Tick on={false} />
              <Text style={[s.taskText, s.fill]}>{t.moodTask}</Text>
              <Icon name="chevron" size={20} color={c.muted} />
            </PressScale>
          )}
        </Animated.View>

        {/* Tip of the day, from a sourced card */}
        <Animated.View style={[s.tip, mo.rise, delay(4)]}>
          <Text style={s.h2}>{t.tip}</Text>
          <Text style={s.tipText}>{hi ? TIP.hi : TIP.hinglish}</Text>
          <PressScale onPress={() => Linking.openURL(TIP.url)} role="link" style={s.source}>
            <Icon name="shield" size={16} color={c.teal} />
            <Text style={s.sourceText}>{TIP.source}</Text>
          </PressScale>
        </Animated.View>
      </ScrollView>

      <TabBar labels={t.tabs} onGo={onGo} />
    </SafeAreaView>
  );
}

// The ring fills to her day once, when the screen opens: it says "you are this far".
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function DayRing({ day, label }: { day: number; label: string }) {
  const r = 38;
  const len = 2 * Math.PI * r;
  const target = (Math.min(day, 42) / 42) * len;
  const drawn = useSharedValue(0);

  useEffect(() => {
    drawn.set(withTiming(target, { duration: 520, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [drawn, target]);

  const arc = useAnimatedProps(() => ({ strokeDashoffset: len - drawn.get() }));

  return (
    <View style={s.ring} accessible accessibilityLabel={`${day} ${label}`}>
      <Svg width={92} height={92} viewBox="0 0 92 92">
        <Circle cx={46} cy={46} r={r} fill="none" stroke={c.blush} strokeWidth={10} />
        <AnimatedCircle cx={46} cy={46} r={r} fill="none" stroke={c.rose} strokeWidth={10} strokeLinecap="round"
          strokeDasharray={`${len} ${len}`} animatedProps={arc} transform="rotate(-90 46 46)" />
      </Svg>
      <View style={s.ringCenter}>
        <Text style={s.ringNum}>{day}</Text>
        <Text style={s.ringLabel}>{label}</Text>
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

// Tabs never animate: they are tapped all day, and they are peers, not a hierarchy.
function TabBar({ labels, onGo }: { labels: string[]; onGo: (to: Go) => void }) {
  const tabs = [
    { icon: 'home', to: null },
    { icon: 'baby', to: 'baby' },
    { icon: 'calendar', to: 'safar' },
    { icon: 'chat', to: 'sawaal' },
  ] as const;
  return (
    <SafeAreaView edges={['bottom']} style={s.tabBar} accessibilityRole="tablist">
      {tabs.map((tab, i) => {
        const on = tab.to === null;
        return (
          <Pressable
            key={tab.icon}
            onPress={() => tab.to && onGo(tab.to)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={s.tab}
          >
            <Icon name={tab.icon} size={24} color={on ? c.rose : c.muted} />
            <Text style={[s.tabText, on && s.tabTextOn]}>{labels[i]}</Text>
          </Pressable>
        );
      })}
    </SafeAreaView>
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

  tabBar: {
    flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 8, paddingTop: 4,
  },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabText: { fontFamily: f.semi, fontSize: 13, color: c.muted },
  tabTextOn: { fontFamily: f.bold, color: c.rose },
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
