import { useAudioPlayer } from 'expo-audio';
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { getBaby, markVaccine, say, voiceUrl, type BabyInfo, type Reply, type VaccineStatus, type Visit } from './api';
import { HospitalLink, TellRow } from './Help';
import { c, f } from './theme';
import { addToday, age, buzz, Celebrate, CSS_EASE_OUT, HeroGradient, Icon, type Lang, later, NO_RING, PressScale, TEL, useLang, useToday, useTabSpace, useTabScroll } from './ui';

// The baby's name (from her first run) heads "this week" when she gave one; otherwise "your baby".
// The baby was born on the mother's day 0, so her age is the mother's day since delivery.

// One tap sends the sign to the server as if she had said it, in English whatever she reads (safety.py's English
// patterns cover all five; the reply comes in her screen's language): safety.py decides, records the alert
// and sends back the help text. This screen writes no advice of its own (CLAUDE.md).
const SIGNS = [
  { label: ['Not feeding', 'दूध नहीं पी रहा'], said: 'baby is not feeding' },
  { label: ['Fast breathing', 'साँस तेज़'], said: 'baby is breathing fast' },
  { label: ['Very yellow', 'बहुत पीला'], said: 'baby is very yellow' },
  { label: ['Fever or cold to touch', 'बुखार या ठंडा'], said: 'baby has a high fever or has gone cold' },
  { label: ['Limp, not moving', 'सुस्त, हिल नहीं रहा'], said: 'baby is limp, not moving' },
];

const T = {
  en: {
    title: 'Baby',
    sub: (day: number) => `Age: ${age(day, 'en').n} ${age(day, 'en').unit}`,
    thisWeek: 'Your baby this week',
    named: (n: string) => `${n} this week`,
    noDay: 'Tell Sakhi how many days since your delivery, and the vaccine dates will show here.',
    tell: 'Tell Sakhi',
    feeds: 'Feeds today',
    feedGoal: '/ 8–12 times',
    feedAdd: 'Just fed',
    nappies: 'Wet nappies',
    nappyGoal: '/ 6+',
    nappyAdd: 'One more',
    vaccines: 'Vaccines',
    card: 'As on the government vaccine card',
    done: 'given',
    today: 'today',
    inDays: (n: number) => later(n, 'en'),
    asked: 'Were all of these given to your baby?',
    allGiven: 'Yes, all given',
    someLeft: "Some were missed / I don't know",
    cardNext: 'show the card at the next visit',
    showCard: 'Show your vaccine card at the next vaccine visit. They will check which ones are left.',
    change: 'Change',
    loadFail: "Can't show the vaccines now. Can't reach the server.",
    retry: 'Try again',
    saveFail: "Couldn't save. Tap again.",
    signs: 'Does your baby have any of these?',
    signsSub: 'If anything is wrong, tap it. Sakhi will get help at once.',
    asking: 'Sakhi is getting help…',
    offline: "Can't reach Sakhi. Call 108 now.",
    call: 'Call',
    ok: 'Baby is fine, close',
    other: 'Something else',
    otherLabel: "What is happening with your baby?",
    otherPh: 'Write it in your own words',
    otherPrefix: 'Baby:',
    send: 'Tell Sakhi',
    speak: 'Say it instead',
    sakhiSays: 'Sakhi says',
    gotIt: 'Okay',
  },
  hi: {
    title: 'बच्चा',
    sub: (day: number) => `उम्र: ${age(day, 'hi').n} ${age(day, 'hi').unit}`,
    thisWeek: 'इस हफ़्ते आपका बच्चा',
    named: (n: string) => `इस हफ़्ते ${n}`,
    noDay: 'सखी को बताओ डिलीवरी को कितने दिन हुए, फिर टीके की तारीख़ यहाँ दिखेगी।',
    tell: 'सखी को बताओ',
    feeds: 'आज दूध',
    feedGoal: '/ 8–12 बार',
    feedAdd: 'अभी पिलाया',
    nappies: 'गीले नैपी',
    nappyGoal: '/ 6+',
    nappyAdd: 'एक और',
    vaccines: 'टीके',
    card: 'सरकारी टीका कार्ड के हिसाब से',
    done: 'लग गए',
    today: 'आज',
    inDays: (n: number) => later(n, 'hi'),
    asked: 'क्या बच्चे को ये सब लगा?',
    allGiven: 'हाँ, सब लग गए',
    someLeft: 'कुछ रह गया / पता नहीं',
    cardNext: 'अगली बार कार्ड दिखाना',
    showCard: 'अगली टीके की विज़िट पर अपना टीका कार्ड दिखाओ। वहाँ देख कर बताएँगे कौन सा बाकी है।',
    change: 'बदलो',
    loadFail: 'टीके अभी नहीं दिख रहे। सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
    saveFail: 'सेव नहीं हुआ, फिर से दबाओ।',
    signs: 'बच्चे में इनमें से कुछ है?',
    signsSub: 'कुछ भी हो तो दबाओ, सखी तुरंत मदद बुलाएगी',
    asking: 'सखी मदद बुला रही है…',
    offline: 'सखी से जुड़ नहीं पा रहे। अभी 108 पे कॉल करो।',
    call: 'कॉल करो',
    ok: 'बच्चा ठीक है, बंद करो',
    other: 'कुछ और',
    otherLabel: 'बच्चे में क्या हो रहा है?',
    otherPh: 'अपने शब्दों में लिखो',
    otherPrefix: 'बच्चे को:',
    send: 'सखी को बताओ',
    speak: 'बोलकर बताओ',
    sakhiSays: 'सखी कहती है',
    gotIt: 'ठीक है',
  },
};

// Offline: the one number that needs no server.
const OFFLINE_CALLS: Record<Lang, [string, string][]> = {
  en: [['108', 'Ambulance 108']],
  hi: [['108', 'एम्बुलेंस 108']],
};

type Help = null | { asking: true } | { reply: Reply } | { offline: true };

export default function Baby() {
  const lang = useLang();
  const t = T[lang];
  const tabSpace = useTabSpace();
  const tabScroll = useTabScroll(); // the tab bar steps aside as she scrolls down
  const hi = lang === 'hi';
  const L = hi ? 1 : 0;
  const { feeds, nappies } = useToday();
  const [help, setHelp] = useState<Help>(null);
  const player = useAudioPlayer();
  const still = useReducedMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  const rise = (i: number) => (still ? null : [mo.rise, { animationDelay: `${i * 40}ms` as const }]);

  // Her vaccine visits and what she marked, from the server.
  const [baby, setBaby] = useState<BabyInfo | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const fetchBaby = () => getBaby().then(setBaby).catch(() => setLoadFailed(true));
  useEffect(() => {
    fetchBaby();
  }, []);
  const retry = () => {
    setLoadFailed(false);
    fetchBaby();
  };

  // null until she has told Sakhi her days: then nothing is "due" and no date is guessed.
  const day = baby?.day ?? null;

  // Shown at once; the server's answer replaces it, and a failed save puts the old mark back.
  const [burst, setBurst] = useState(0);
  const insets = useSafeAreaInsets();
  // White status-bar text over the gradient, only while Baby is open.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('dark');
    }, []),
  );
  const now = baby?.now;

  const mark = (stop: number, status: VaccineStatus) => {
    if (!baby) return;
    const before = baby;
    if (status === 'given') {
      buzz('tick');
      setBurst((b) => b + 1); // a vaccine visit done: petals over the vaccines card
    }
    setSaveFailed(false);
    setBaby({ ...baby, visits: baby.visits.map((v) => (v.day === stop ? { ...v, status } : v)) });
    markVaccine(stop, status).then(setBaby).catch(() => {
      setBaby(before);
      setSaveFailed(true);
    });
  };

  const add = (k: 'feeds' | 'nappies', goal: number) => {
    const n = k === 'feeds' ? feeds : nappies;
    buzz(n + 1 === goal ? 'tick' : 'step'); // the one that reaches the goal feels like a tick
    addToday(k);
  };

  const ask = async (said: string) => {
    setHelp({ asking: true });
    buzz('tick');
    try {
      const r = await say(said, lang);
      if (r.error || !r.say) throw new Error(r.error ?? 'empty reply');
      setHelp({ reply: r });
      const url = voiceUrl(r.audio);
      if (url) {
        player.replace({ uri: url });
        player.play();
      }
    } catch {
      setHelp({ offline: true });
    }
  };

  const close = () => {
    player.pause();
    setHelp(null);
  };

  // "Kuch aur": her own words. The server checks them like any other (patterns, then the model) and answers.
  const [other, setOther] = useState<string | null>(null); // null: the box is closed
  const sendOther = () => {
    const text = (other ?? '').trim();
    if (!text) return;
    setOther(null);
    ask(`${t.otherPrefix} ${text}`); // "Baby ko:" so the danger check knows it is about the baby
  };

  const showHelp = !!help && !('asking' in help);
  // Red only when Sakhi says it is a danger sign (or she can't be reached: then 108). Anything else is her answer.
  const isDanger = !(help && 'reply' in help && help.reply.kind !== 'danger');
  const answer = help && 'reply' in help ? help.reply : null;
  const helpText = help && 'reply' in help ? help.reply.say : t.offline;
  const calls = help && 'reply' in help && help.reply.call?.length ? help.reply.call : OFFLINE_CALLS[lang];

  return (
    <View style={s.safe}>
      <Animated.ScrollView onScroll={tabScroll} scrollEventThrottle={16}
        ref={scroll}
        contentContainerStyle={[s.scroll, { paddingBottom: tabSpace }]}
        // When help opens, bring the whole card into view, call buttons included.
        onContentSizeChange={() => showHelp && scroll.current?.scrollToEnd({ animated: !still })}
      >
        {/* Your baby this week: the rose hero, the stage and two sourced facts (app/growth.json, never our own words) */}
        <View style={[s.heroTop, { paddingTop: insets.top + 18 }]}>
          <HeroGradient />
          <Animated.View style={[s.heroHead, rise(0)]}>
            <View style={s.fill}>
              <Text style={s.heroTitle} accessibilityRole="header">{now ? (baby?.name ? t.named(baby.name) : t.thisWeek) : t.title}</Text>
              {day !== null && (
                <Text style={s.heroSub}>{now ? `${hi ? now.title_hi : now.title} · ${t.sub(day)}` : t.sub(day)}</Text>
              )}
            </View>
            <BabyArt />
          </Animated.View>
          {now && (
            <Animated.View style={[s.facts, rise(1)]}>
              {(hi ? now.facts_hi : now.facts).map((fact) => (
                <View key={fact} style={s.fact}>
                  <View style={s.factDot} />
                  <Text style={s.factText}>{fact}</Text>
                </View>
              ))}
              <PressScale onPress={() => Linking.openURL(now.url)} role="link" style={s.heroSource}>
                <Icon name="shield" size={14} color="#FFFFFF" />
                <Text style={s.heroSourceText}>{now.source}</Text>
              </PressScale>
            </Animated.View>
          )}
        </View>

        {/* Feeds and wet nappies today: the same counts as on Ghar. They float over the hero's edge. */}
        <Animated.View style={[s.counters, s.lift, rise(1)]}>
          <Counter label={t.feeds} n={feeds} goal={t.feedGoal} action={t.feedAdd} main onAdd={() => add('feeds', 8)} />
          <Counter label={t.nappies} n={nappies} goal={t.nappyGoal} action={t.nappyAdd} onAdd={() => add('nappies', 6)} />
        </Animated.View>

        {/* Vaccines: she marks each visit in plain words; anything unsure: show the card at the next visit */}
        <Animated.View style={[s.card, s.gap10, rise(2)]}>
          <Celebrate play={burst} />
          <View style={s.rowBetween}>
            <Text style={s.h2}>{t.vaccines}</Text>
            <Text style={s.hint}>{t.card}</Text>
          </View>
          {baby ? (
            <>
              {day === null && (
                <View style={s.noDay}>
                  <Text style={s.cardNote}>{t.noDay}</Text>
                  <PressScale onPress={() => router.navigate('/talk')} style={[s.answer, s.answerMain]}>
                    <Icon name="mic" size={18} color="#FFFFFF" />
                    <Text style={s.answerText}>{t.tell}</Text>
                  </PressScale>
                </View>
              )}
              {baby.visits.map((v, i) => (
                <VisitRow key={v.day} v={v} day={day} hi={hi} t={t} last={i === baby.visits.length - 1}
                  next={day !== null && v === baby.visits.find((x) => x.day > day)} onMark={mark} />
              ))}
              {saveFailed && <Text style={s.fail}>{t.saveFail}</Text>}
              <PressScale onPress={() => Linking.openURL(baby.visits[0].url)} role="link" style={s.source}>
                <Icon name="shield" size={16} color={c.teal} />
                <Text style={s.sourceText}>{baby.visits[0].source}</Text>
              </PressScale>
            </>
          ) : loadFailed ? (
            <View style={s.gap10}>
              <Text style={s.fail}>{t.loadFail}</Text>
              <PressScale onPress={retry} style={[s.answer, s.answerSoft]}>
                <Text style={[s.answerText, { color: c.roseD }]}>{t.retry}</Text>
              </PressScale>
            </View>
          ) : null}
        </Animated.View>

        {/* Baby danger signs: one tap, and Sakhi calls for help */}
        {showHelp && !isDanger && answer ? (
          <Animated.View style={[s.card, s.gap10, still ? null : mo.rise]} accessibilityLiveRegion="polite">
            <Text style={s.answerLabel}>{t.sakhiSays}</Text>
            <Text style={s.answerSay}>{answer.say}</Text>
            {!!answer.source?.url && (
              <PressScale onPress={() => Linking.openURL(answer.source!.url)} role="link" style={s.source}>
                <Icon name="shield" size={16} color={c.teal} />
                <Text style={s.sourceText}>{answer.source.name}</Text>
              </PressScale>
            )}
            <PressScale onPress={close} style={[s.answer, s.answerSoft]}>
              <Text style={[s.answerText, { color: c.roseD }]}>{t.gotIt}</Text>
            </PressScale>
          </Animated.View>
        ) : showHelp ? (
          <Animated.View style={[s.danger, still ? null : mo.rise]} accessibilityLiveRegion="assertive">
            <Text style={s.dangerText}>{helpText}</Text>
            <View style={s.calls}>
              {calls.filter(([k]) => TEL.has(k)).map(([k, label]) => (
                <PressScale key={k} onPress={() => Linking.openURL(`tel:${k}`)} label={`${t.call} ${label}`} style={s.callPill}>
                  <Icon name="phone" size={16} color="#FFFFFF" />
                  <Text style={s.callText}>{label}</Text>
                </PressScale>
              ))}
            </View>
            {/* Where to go, and her trusted person (Help.tsx): the same as Talk's danger card */}
            <HospitalLink onDark />
            {help && 'reply' in help && help.reply.tell && <TellRow tell={help.reply.tell} onDark />}
            <PressScale onPress={close} style={s.okBtn}>
              <Text style={s.okText}>{t.ok}</Text>
            </PressScale>
          </Animated.View>
        ) : (
          <Animated.View style={[s.signs, rise(3)]}>
            <View>
              <Text style={[s.h2, { color: c.redInk }]}>{t.signs}</Text>
              <Text style={s.hint}>{help ? t.asking : t.signsSub}</Text>
            </View>
            <View style={s.chips}>
              {SIGNS.map((g) => (
                <PressScale key={g.said} onPress={() => ask(g.said)} disabled={!!help} style={[s.chip, !!help && s.chipWait]}>
                  <Text style={s.chipText}>{g.label[L]}</Text>
                </PressScale>
              ))}
              <PressScale onPress={() => setOther(other === null ? '' : null)} disabled={!!help}
                role="checkbox" checked={other !== null} style={[s.chip, s.chipOther, !!help && s.chipWait]}>
                <Icon name="plus" size={16} color={c.redInk} />
                <Text style={s.chipText}>{t.other}</Text>
              </PressScale>
            </View>
            {other !== null && !help && (
              <View style={s.gap10}>
                <Text style={s.label}>{t.otherLabel}</Text>
                <TextInput
                  value={other}
                  onChangeText={setOther}
                  placeholder={t.otherPh}
                  placeholderTextColor={c.muted}
                  accessibilityLabel={t.otherLabel}
                  multiline
                  maxLength={300}
                  selectionColor={c.pink3}
                  cursorColor={c.rose}
                  style={s.otherInput}
                />
                <PressScale onPress={sendOther} disabled={!other.trim()} style={[s.answer, s.answerMain, !other.trim() && s.chipWait]}>
                  <Text style={s.answerText}>{t.send}</Text>
                </PressScale>
                <PressScale onPress={() => router.navigate('/talk')} style={[s.answer, s.answerSoft]}>
                  <Icon name="mic" size={18} color={c.roseD} />
                  <Text style={[s.answerText, { color: c.roseD }]}>{t.speak}</Text>
                </PressScale>
              </View>
            )}
          </Animated.View>
        )}
      </Animated.ScrollView>
    </View>
  );
}

type Words = (typeof T)['en'];

// One vaccine visit. Its date has come and nothing is marked: she is asked in plain words, not vaccine names.
function VisitRow({ v, day, hi, t, last, next, onMark }: {
  v: Visit; day: number | null; hi: boolean; t: Words; last: boolean; next: boolean;
  onMark: (stop: number, status: VaccineStatus) => void;
}) {
  const when = hi ? v.when_hi : v.when;
  const due = day !== null && v.day <= day;
  const state = v.status ?? (due ? 'ask' : 'later');
  const title =
    state === 'given' ? `${when} · ${t.done}`
    : state === 'check' ? `${when} · ${t.cardNext}`
    : state === 'ask' ? (v.day === day ? `${when} · ${t.today}` : when)
    : day === null ? when : `${when} · ${t.inDays(v.day - day)}`;
  return (
    <View style={s.stop}>
      <View style={s.rail}>
        <View style={[s.dot, state === 'given' ? s.dotDone : state === 'later' && !next ? s.dotLater : s.dotNext]}>
          {state === 'given' && <Icon name="check" size={12} color="#FFFFFF" />}
        </View>
        {!last && <View style={s.line} />}
      </View>
      <View style={[s.fill, s.gap6, !last && s.stopBody]}>
        <Text style={[s.when, (state === 'ask' || state === 'check' || next) && s.whenNext, state === 'later' && !next && s.whenLater]}>
          {title}
        </Text>
        {state === 'ask' && (
          <View style={s.looks}>
            <Text style={s.looksQ}>{t.asked}</Text>
            <Text style={s.looksText}>{hi ? v.looks_hi : v.looks}</Text>
          </View>
        )}
        <Text style={s.names}>{v.names}</Text>
        {state === 'ask' && (
          <View style={s.answers}>
            <PressScale onPress={() => onMark(v.day, 'given')} style={[s.answer, s.answerMain]} outer={s.answerOuter}>
              <Icon name="check" size={16} color="#FFFFFF" />
              <Text style={s.answerText}>{t.allGiven}</Text>
            </PressScale>
            <PressScale onPress={() => onMark(v.day, 'check')} style={[s.answer, s.answerSoft]} outer={s.answerOuter}>
              <Text style={[s.answerText, { color: c.roseD }]}>{t.someLeft}</Text>
            </PressScale>
          </View>
        )}
        {state === 'check' && <Text style={s.cardNote}>{t.showCard}</Text>}
        {(state === 'given' || state === 'check') && (
          <PressScale onPress={() => onMark(v.day, null)} label={`${t.change}: ${when}`} style={s.change}>
            <Text style={s.changeText}>{t.change}</Text>
          </PressScale>
        )}
      </View>
    </View>
  );
}

function Counter({ label, n, goal, action, main, onAdd }: {
  label: string; n: number; goal: string; action: string; main?: boolean; onAdd: () => void;
}) {
  return (
    <View style={[s.card, s.counter]}>
      <Text style={s.hint}>{label}</Text>
      <View style={s.countRow}>
        <Animated.View key={n} style={mo.countIn}>
          <Text style={s.count}>{n}</Text>
        </Animated.View>
        <Text style={s.goal}>{goal}</Text>
      </View>
      <PressScale onPress={onAdd} label={`${action}, ${n}`} style={[s.addBtn, main ? s.addMain : s.addSoft]}>
        <Icon name="plus" size={18} color={main ? '#FFFFFF' : c.roseD} />
        <Text style={[s.addText, { color: main ? '#FFFFFF' : c.roseD }]}>{action}</Text>
      </PressScale>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 14 },
  heroTop: {
    marginHorizontal: -18, paddingHorizontal: 20, paddingBottom: 70, gap: 14, overflow: 'hidden', zIndex: 0,
    borderBottomLeftRadius: 32, borderBottomRightRadius: 32,
  },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroTitle: { fontFamily: f.bold, fontSize: 28, lineHeight: 34, color: '#FFFFFF', letterSpacing: -0.3 },
  heroSub: { fontFamily: f.medium, fontSize: 16, color: c.onHero, marginTop: 2 },
  facts: { gap: 10 },
  fact: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  factDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.pink2, marginTop: 8 },
  factText: { flex: 1, fontFamily: f.medium, fontSize: 16, lineHeight: 23, color: '#FFFFFF' },
  heroSource: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36 },
  heroSourceText: { fontFamily: f.semi, fontSize: 13, color: c.onHero, textDecorationLine: 'underline' },
  lift: { marginTop: -52 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  gap10: { gap: 10 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  h1: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink },
  sub: { fontFamily: f.regular, fontSize: 15, color: c.muted },
  h2: { fontFamily: f.bold, fontSize: 18, color: c.ink },
  hint: { fontFamily: f.regular, fontSize: 14, color: c.muted },

  card: {
    backgroundColor: c.card, borderRadius: 16, padding: 16,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },

  counters: { flexDirection: 'row', gap: 10 },
  counter: { flex: 1, gap: 6, padding: 14 },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  count: { fontFamily: f.bold, fontSize: 28, lineHeight: 32, color: c.ink },
  goal: { fontFamily: f.medium, fontSize: 15, color: c.muted },
  addBtn: { minHeight: 48, borderRadius: 14, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  addMain: { backgroundColor: c.rose },
  addSoft: { backgroundColor: c.blush },
  addText: { fontFamily: f.bold, fontSize: 16 },

  stop: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: 24 },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: c.teal },
  dotNext: { borderWidth: 3, borderColor: c.rose, backgroundColor: c.card },
  dotLater: { borderWidth: 2, borderColor: c.border },
  line: { width: 2, flex: 1, backgroundColor: c.line, marginTop: 2 },
  stopBody: { paddingBottom: 12 },
  when: { fontFamily: f.bold, fontSize: 16, color: c.ink },
  whenNext: { color: c.rose },
  whenLater: { fontFamily: f.semi, color: c.muted },
  names: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  gap6: { gap: 6 },
  noDay: { backgroundColor: c.blush, borderRadius: 12, padding: 12, gap: 10 },
  looks: { backgroundColor: c.blush, borderRadius: 12, padding: 12, gap: 2 },
  looksQ: { fontFamily: f.bold, fontSize: 15, color: c.roseD },
  looksText: { fontFamily: f.regular, fontSize: 16, lineHeight: 23, color: c.ink },
  answers: { gap: 8, marginTop: 2 },
  answerOuter: { alignSelf: 'stretch' },
  answer: {
    minHeight: 48, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center',
  },
  answerMain: { backgroundColor: c.rose },
  answerSoft: { backgroundColor: c.blush },
  answerText: { fontFamily: f.bold, fontSize: 16, color: '#FFFFFF' },
  cardNote: { fontFamily: f.regular, fontSize: 15, lineHeight: 22, color: c.ink },
  change: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  changeText: { fontFamily: f.semi, fontSize: 15, color: c.roseD, textDecorationLine: 'underline' },
  fail: { fontFamily: f.medium, fontSize: 15, color: c.redInk },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
  sourceText: { fontFamily: f.bold, fontSize: 14, color: c.tealInk },

  // One kind of depth per card: the danger-sign card has a border, no shadow.
  chipOther: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.card, borderWidth: 1.5, borderColor: c.redLine },
  label: { fontFamily: f.semi, fontSize: 15, color: c.ink },
  otherInput: {
    minHeight: 88, borderWidth: 1.5, borderColor: c.border, borderRadius: 14, padding: 12, textAlignVertical: 'top',
    fontFamily: f.medium, fontSize: 17, lineHeight: 24, color: c.ink, backgroundColor: c.card, ...NO_RING,
  },
  answerLabel: { fontFamily: f.bold, fontSize: 15, color: c.roseD },
  answerSay: { fontFamily: f.regular, fontSize: 17, lineHeight: 25, color: c.ink },
  signs: { backgroundColor: c.card, borderRadius: 16, borderWidth: 2, borderColor: c.redLine, padding: 16, gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, borderRadius: 24, paddingHorizontal: 16, backgroundColor: c.redL, justifyContent: 'center' },
  chipWait: { opacity: 0.5 },
  chipText: { fontFamily: f.semi, fontSize: 16, color: c.redInk },

  danger: { backgroundColor: c.red, borderRadius: 16, padding: 16, gap: 14 },
  dangerText: { fontFamily: f.semi, fontSize: 18, lineHeight: 27, color: '#FFFFFF' },
  calls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  callPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.8)',
  },
  callText: { fontFamily: f.bold, fontSize: 16, color: '#FFFFFF' },
  okBtn: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  okText: { fontFamily: f.semi, fontSize: 15, color: '#FFFFFF', textDecorationLine: 'underline' },
});

// Styles that carry Reanimated CSS animations (RN's own StyleSheet types don't know them).
const mo = css.create({
  // First open: each block rises 12 px and fades in, 40 ms apart. The tab stays mounted, so this plays once.
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 12 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '260ms',
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'backwards',
  },
  // A count rolls up 6 px when it changes: under 150 ms, it is tapped many times a day.
  countIn: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 6 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '140ms',
    animationTimingFunction: CSS_EASE_OUT,
  },
});

// A small drawn baby for the hero: a round face, closed happy eyes, pink cheeks, one curl, wrapped in a blush blanket.
function BabyArt() {
  return (
    <Svg width={96} height={96} viewBox="0 0 96 96" aria-hidden>
      <Circle cx="48" cy="48" r="46" fill="#FFFFFF" opacity={0.16} />
      <Ellipse cx="48" cy="74" rx="34" ry="20" fill={c.pink2} />
      <Circle cx="48" cy="44" r="25" fill="#FFE0CC" />
      <Path d="M46 20c4-6 12-4 10 2" stroke={c.roseD} strokeWidth={3} fill="none" strokeLinecap="round" />
      <Path d="M37 44q4 4 8 0M51 44q4 4 8 0" stroke={c.roseD} strokeWidth={2.6} fill="none" strokeLinecap="round" />
      <Circle cx="34" cy="51" r="4" fill={c.pink3} opacity={0.7} />
      <Circle cx="62" cy="51" r="4" fill={c.pink3} opacity={0.7} />
      <Path d="M44 56q4 3 8 0" stroke={c.roseD} strokeWidth={2.4} fill="none" strokeLinecap="round" />
    </Svg>
  );
}
