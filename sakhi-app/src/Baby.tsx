import { useAudioPlayer } from 'expo-audio';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, Linking, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { getBaby, markVaccine, say, setFeeding, voiceUrl, type BabyInfo, type Feeding, type Reply, type VaccineStatus, type Visit } from './api';
import { BABY_ART } from './art';
import { HospitalLink, TellRow } from './Help';
import { c, cardBox, f, themed } from './theme';
import { addToday, age, buzz, capital, Celebrate, CSS_EASE_OUT, HeaderActions, Icon, type IconName, type Lang, later, NO_RING, PressScale, TEL, useLang, useToday, useTabSpace, useTabScroll } from './ui';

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
    sub: (day: number) => `Day ${day}`,
    age: (day: number) => `Age: ${age(day, 'en').n} ${age(day, 'en').unit}`,
    thisWeek: "This week's milestones",
    thisWeekShort: 'This week',
    allVisits: (n: number) => `See all ${n} visits`,
    fewerVisits: 'Show less',
    visitsDone: (d: number, n: number) => `${d} of ${n} visits done`,
    nextVisit: 'Next visit',
    open: 'Open',
    close: 'Close',
    wetSummary: (w: number, wg: string | null, p: number, pg: string | null) => `Wees ${w}${wg ? ` / ${wg}` : ''} · Poos ${p}${pg ? ` / ${pg}` : ''}`,
    yourBaby: 'Your baby',
    noDay: 'Tell Sakhi how many days since your delivery, and the vaccine dates will show here.',
    tell: 'Tell Sakhi',
    feeds: 'Feeds today',
    feedAdd: 'Just fed',
    wees: 'Wees today',
    poos: 'Poos today',
    oneMore: 'One more',
    enoughTitle: (n: string | null) => `Is ${n ?? 'your baby'} getting enough milk?`,
    feedingTitle: 'Feeding',
    weesToday: (n: number) => `Wees today: ${n}`,
    poosToday: (n: number) => `Poos today: ${n}`,
    howFeed: 'How you feed',
    feedChange: "It's fine for this to change, week to week.",
    modes: { breast_only: 'Only my milk', expressed: 'My milk, from a bottle or spoon', formula_too: 'My milk and formula', mostly_formula: 'Mostly formula' },
    vaccines: 'Vaccines',
    card: 'Govt. vaccine card',
    done: 'given',
    today: 'today',
    inDays: (n: number) => later(n, 'en'),
    asked: 'Were all of these given to your baby?',
    allGiven: 'Yes, all given',
    someMissed: 'Some were missed',
    notSure: "I'm not sure",
    whichMissed: 'Which ones were missed? Look at your card and tap them.',
    otherName: 'Another name on the card',
    cardPh: 'For example: Hexa',
    addName: 'Add',
    save: 'Save',
    cancel: 'Cancel',
    missedCount: (n: number) => `${n} missed`,
    missedNote: 'At the next vaccine visit, show your card and tell them these were missed.',
    givenNow: 'Given now',
    givenNowLabel: (n: string) => `${n}: given now`,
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
    sub: (day: number) => `दिन ${day}`,
    age: (day: number) => `उम्र: ${age(day, 'hi').n} ${age(day, 'hi').unit}`,
    thisWeek: 'इस हफ़्ते के पड़ाव',
    thisWeekShort: 'इस हफ़्ते',
    allVisits: (n: number) => `सभी ${n} विज़िट देखो`,
    fewerVisits: 'कम दिखाओ',
    visitsDone: (d: number, n: number) => `${n} में से ${d} विज़िट हो गईं`,
    nextVisit: 'अगली विज़िट',
    open: 'खोलो',
    close: 'बंद करो',
    wetSummary: (w: number, wg: string | null, p: number, pg: string | null) => `सुसु ${w}${wg ? ` / ${wg}` : ''} · पॉटी ${p}${pg ? ` / ${pg}` : ''}`,
    yourBaby: 'आपका बच्चा',
    noDay: 'सखी को बताओ डिलीवरी को कितने दिन हुए, फिर टीके की तारीख़ यहाँ दिखेगी।',
    tell: 'सखी को बताओ',
    feeds: 'आज दूध',
    feedAdd: 'अभी पिलाया',
    wees: 'आज सुसु',
    poos: 'आज पॉटी',
    oneMore: 'एक और',
    enoughTitle: (n: string | null) => `क्या ${n ? `${n} को` : 'बच्चे को'} काफ़ी दूध मिल रहा है?`,
    feedingTitle: 'दूध पिलाना',
    weesToday: (n: number) => `आज सुसु: ${n}`,
    poosToday: (n: number) => `आज पॉटी: ${n}`,
    howFeed: 'आप कैसे पिलाती हैं',
    feedChange: 'ये हफ़्ते-हफ़्ते बदलना बिल्कुल ठीक है।',
    modes: { breast_only: 'सिर्फ़ मेरा दूध', expressed: 'मेरा दूध, बोतल या चम्मच से', formula_too: 'मेरा दूध और फ़ॉर्मूला', mostly_formula: 'ज़्यादातर फ़ॉर्मूला' },
    vaccines: 'टीके',
    card: 'सरकारी टीका कार्ड के हिसाब से',
    done: 'लग गए',
    today: 'आज',
    inDays: (n: number) => later(n, 'hi'),
    asked: 'क्या बच्चे को ये सब लगा?',
    allGiven: 'हाँ, सब लग गए',
    someMissed: 'कुछ छूट गए',
    notSure: 'पता नहीं',
    whichMissed: 'कौन से छूट गए? कार्ड देखकर उन पर दबाओ।',
    otherName: 'कार्ड पर कोई और नाम',
    cardPh: 'जैसे: Hexa',
    addName: 'जोड़ो',
    save: 'सेव करो',
    cancel: 'रहने दो',
    missedCount: (n: number) => `${n} छूट गए`,
    missedNote: 'अगली टीके की विज़िट पर कार्ड दिखाकर बताना कि ये छूट गए थे।',
    givenNow: 'अब लग गया',
    givenNowLabel: (n: string) => `${n}: अब लग गया`,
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
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();
  const tabScroll = useTabScroll(); // the tab bar steps aside as she scrolls down
  const hi = lang === 'hi';
  const L = hi ? 1 : 0;
  const { feeds, wees, poos } = useToday();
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
  const now = baby?.now;
  const [allVisits, setAllVisits] = useState(false); // the whole vaccine schedule, or only what needs her now
  const [openFeed, setOpenFeed] = useState(false);
  const [openWeek, setOpenWeek] = useState(false);
  // The visit in focus: one whose date has come and isn't answered, else one with missed vaccines, else the next one
  const focus = !baby || day === null ? undefined
    : baby.visits.find((v) => v.day <= day && !v.status) ?? baby.visits.find((v) => v.status === 'missed')
      ?? baby.visits.find((v) => v.day > day);

  const mark = (stop: number, status: VaccineStatus, missed: string[] = []) => {
    if (!baby) return;
    const before = baby;
    // The last missed one given: the whole visit is done (the server says so too)
    if (status === 'missed' && missed.length === 0) status = 'given';
    if (status === 'given') {
      buzz('tick');
      setBurst((b) => b + 1); // a vaccine visit done: petals over the vaccines card
    }
    setSaveFailed(false);
    setBaby({ ...baby, visits: baby.visits.map((v) => (v.day === stop ? { ...v, status, missed: status === 'missed' ? missed : [] } : v)) });
    markVaccine(stop, status, missed).then(setBaby).catch(() => {
      setBaby(before);
      setSaveFailed(true);
    });
  };

  const add = (k: 'feeds' | 'wees' | 'poos', goal: number) => {
    const n = { feeds, wees, poos }[k];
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
        {/* The header is the baby (Direction D): the drawn baby, the name, the week and day; language and SOS */}
        {/* As on Ghar: the buttons take most of a row, so the name sits under them on the full width, never cut */}
        <Animated.View style={[s.profileWrap, { paddingTop: insets.top + 12 }, rise(0)]}>
          <View style={s.profile}>
            <View style={s.babyAvatar}>{baby?.sex ? <Image source={BABY_ART[baby.sex]} style={s.babyPic} accessibilityIgnoresInvertColors /> : <BabyArt />}</View>
            <View style={s.fill} />
            <HeaderActions />
          </View>
          <View>
            <Text style={s.babyName} accessibilityRole="header" numberOfLines={2}>{baby?.name ? capital(baby.name) : t.yourBaby}</Text>
            {day !== null && (
              <Text style={s.hint} numberOfLines={2}>{now ? `${hi ? now.title_hi : now.title} · ${t.sub(day)}` : t.sub(day)}</Text>
            )}
          </View>
        </Animated.View>
        <View style={s.headLine} />

        {/* Feeds (the same count as on Ghar), then wees and poos: what every mother can see, whatever she uses (cloth,
            a langot, nappies), and what MoHFW's modules ask (12 Dec, Divya: not nappies, which depend on money) */}
        <Animated.View style={[s.gap12, rise(1)]}>
          <Counter label={t.feeds} n={feeds} goal="" action={t.feedAdd} main onAdd={() => add('feeds', 0)} />
          <View style={s.counters}>
            <Counter label={t.wees} n={wees} goal={baby?.enough?.wees.goal ? ` / ${baby.enough.wees.goal}` : ''}
              action={t.oneMore} onAdd={() => add('wees', parseInt(baby?.enough?.wees.goal ?? '', 10) || 0)} />
            <Counter label={t.poos} n={poos} goal={baby?.enough?.poos.goal ? ` / ${baby.enough.poos.goal}` : ''}
              action={t.oneMore} onAdd={() => add('poos', parseInt(baby?.enough?.poos.goal ?? '', 10) || 0)} />
          </View>
        </Animated.View>

        {/* Vaccines first after today's counts (9 Dec: it was easy to miss at the bottom). The widget shows only what
            needs her now: a visit to answer, missed ones to catch up, else the next date; the whole schedule on a tap. */}
        <Animated.View style={[s.card, s.gap10, rise(2)]}>
          <Celebrate play={burst} />
          <View style={s.widgetHead}>
            <View style={[s.widgetIcon, { backgroundColor: c.tealL }]}>
              <Icon name="shield" size={20} color={c.tealInk} />
            </View>
            <View style={s.fill}>
              <Text style={s.h2}>{t.vaccines}</Text>
              {baby && day !== null && (
                <Text style={s.hint}>{t.visitsDone(baby.visits.filter((v) => v.status === 'given').length, baby.visits.length)}</Text>
              )}
            </View>
            <Text style={s.hint}>{t.card}</Text>
          </View>
          {baby ? (
            <>
              {day === null && (
                <View style={s.noDay}>
                  <Text style={s.cardNote}>{t.noDay}</Text>
                  <PressScale onPress={() => router.navigate('/talk')} style={[s.answer, s.answerMain]}>
                    <Icon name="mic" size={18} color={c.onRose} />
                    <Text style={s.answerText}>{t.tell}</Text>
                  </PressScale>
                </View>
              )}
              {allVisits ? (
                baby.visits.map((v, i) => (
                  <VisitRow key={v.day} v={v} day={day} hi={hi} t={t} last={i === baby.visits.length - 1}
                    next={day !== null && v === baby.visits.find((x) => x.day > day)} onMark={mark} />
                ))
              ) : focus ? (
                <VisitRow key={focus.day} v={focus} day={day} hi={hi} t={t} last next onMark={mark} />
              ) : null}
              {saveFailed && <Text style={s.fail}>{t.saveFail}</Text>}
              <View style={s.widgetFoot}>
                <PressScale onPress={() => setAllVisits(!allVisits)} style={s.more}>
                  <Text style={s.moreText}>{allVisits ? t.fewerVisits : t.allVisits(baby.visits.length)}</Text>
                  <View style={allVisits ? s.chevUp : s.chevDown}>
                    <Icon name="chevron" size={16} color={c.roseD} />
                  </View>
                </PressScale>
                <PressScale onPress={() => Linking.openURL(baby.visits[0].url)} role="link" style={s.source}>
                  <Icon name="shield" size={14} color={c.teal} />
                  <Text style={s.sourceText}>MoHFW</Text>
                </PressScale>
              </View>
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

        {/* Feeding, her way: a one-line summary; the NHS signs, how she feeds and her tips on a tap. No target. */}
        {baby && (
          <Widget i={3} icon="drop" tint={c.blush} ink={c.roseD} open={openFeed} onToggle={() => setOpenFeed(!openFeed)}
            title={t.feedingTitle}
            summary={[baby.enough ? t.wetSummary(wees, baby.enough.wees.goal, poos, baby.enough.poos.goal) : hi ? baby.feed_note?.hi : baby.feed_note?.en,
              baby.feeding ? t.modes[baby.feeding] : null].filter(Boolean).join('  ·  ')} t={t}>
            <FeedingBody info={baby} wees={wees} poos={poos} hi={hi} t={t} name={baby.name ? capital(baby.name) : null}
              onChange={(feeding) => {
                const before = baby;
                setBaby({ ...baby, feeding });
                setSaveFailed(false);
                setFeeding(feeding).then(setBaby).catch(() => {
                  setBaby(before);
                  setSaveFailed(true);
                });
              }} />
          </Widget>
        )}

        {/* This week: the stage's two sourced facts (app/growth.json); the first as the summary, both on a tap */}
        {now && (
          <Widget i={4} icon="sparkle" tint={c.noteYellow} ink={c.goldInk} open={openWeek} onToggle={() => setOpenWeek(!openWeek)}
            title={t.thisWeek} summary={(hi ? now.facts_hi : now.facts)[0]} t={t}>
            {(hi ? now.facts_hi : now.facts).map((fact) => (
              <View key={fact} style={s.fact}>
                <View style={s.factDot} />
                <Text style={s.factText}>{fact}</Text>
              </View>
            ))}
            <PressScale onPress={() => Linking.openURL(now.url)} role="link" style={s.source}>
              <Icon name="shield" size={16} color={c.teal} />
              <Text style={s.sourceText}>{now.source} ↗</Text>
            </PressScale>
          </Widget>
        )}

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
          <Animated.View style={[s.signs, rise(4)]}>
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

// One vaccine visit. Its date has come and nothing is marked: she is asked in plain words first ("were all of these
// given?"). A mother who has her card and knows names (often in a city) taps "Some were missed" and picks them, or
// types one her card names (a private hospital's "Hexa"); a mother who isn't sure shows the card at the next visit.
function VisitRow({ v, day, hi, t, last, next, onMark }: {
  v: Visit; day: number | null; hi: boolean; t: Words; last: boolean; next: boolean;
  onMark: (stop: number, status: VaccineStatus, missed?: string[]) => void;
}) {
  const [picking, setPicking] = useState(false);
  const when = hi ? v.when_hi : v.when;
  const due = day !== null && v.day <= day;
  const state = v.status ?? (due ? 'ask' : 'later');
  const title =
    state === 'given' ? `${when} · ${t.done}`
    : state === 'check' ? `${when} · ${t.cardNext}`
    : state === 'missed' ? `${when} · ${t.missedCount(v.missed.length)}`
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
        <Text style={[s.when, (state === 'ask' || state === 'check' || state === 'missed' || next) && s.whenNext,
          state === 'later' && !next && s.whenLater]}>
          {title}
        </Text>
        {state === 'ask' && !picking && (
          <View style={s.looks}>
            <Text style={s.looksQ}>{t.asked}</Text>
            <Text style={s.looksText}>{hi ? v.looks_hi : v.looks}</Text>
          </View>
        )}
        {state !== 'missed' && !picking && <Text style={s.names}>{v.names}</Text>}
        {state === 'ask' && !picking && (
          <View style={s.answers}>
            <PressScale onPress={() => onMark(v.day, 'given')} style={[s.answer, s.answerMain]} outer={s.answerOuter}>
              <Icon name="check" size={16} color="#FFFFFF" />
              <Text style={s.answerText}>{t.allGiven}</Text>
            </PressScale>
            <View style={s.answerPair}>
              <PressScale onPress={() => setPicking(true)} style={[s.answer, s.answerSoft]} outer={s.fill}>
                <Text style={[s.answerText, s.answerTextSoft]}>{t.someMissed}</Text>
              </PressScale>
              <PressScale onPress={() => onMark(v.day, 'check')} style={[s.answer, s.answerQuiet]} outer={s.fill}>
                <Text style={[s.answerText, s.answerTextQuiet]}>{t.notSure}</Text>
              </PressScale>
            </View>
          </View>
        )}
        {picking && (
          <MissedPicker key={v.day} v={v} t={t} onCancel={() => setPicking(false)}
            onSave={(names) => {
              setPicking(false);
              onMark(v.day, 'missed', names);
            }} />
        )}
        {state === 'missed' && !picking && (
          <View style={s.gap6}>
            {v.missed.map((n) => (
              <View key={n} style={s.missedRow}>
                <View style={s.missedDot} />
                <Text style={s.missedName}>{n}</Text>
                <PressScale onPress={() => onMark(v.day, 'missed', v.missed.filter((x) => x !== n))}
                  label={t.givenNowLabel(n)} style={s.givenNow}>
                  <Icon name="check" size={14} color={c.tealInk} />
                  <Text style={s.givenNowText}>{t.givenNow}</Text>
                </PressScale>
              </View>
            ))}
            <Text style={s.cardNote}>{t.missedNote}</Text>
          </View>
        )}
        {state === 'check' && <Text style={s.cardNote}>{t.showCard}</Text>}
        {(state === 'given' || state === 'check' || state === 'missed') && !picking && (
          <PressScale onPress={() => onMark(v.day, null)} label={`${t.change}: ${when}`} style={s.change}>
            <Text style={s.changeText}>{t.change}</Text>
          </PressScale>
        )}
      </View>
    </View>
  );
}

// "Which ones were missed?": the visit's own vaccines as chips (tap = missed), and any other name from her card.
function MissedPicker({ v, t, onSave, onCancel }: {
  v: Visit; t: Words; onSave: (names: string[]) => void; onCancel: () => void;
}) {
  const listed = v.names.split(',').map((n) => n.trim()).filter(Boolean);
  const [chosen, setChosen] = useState<string[]>([]);
  const [own, setOwn] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const flip = (n: string) => setChosen((xs) => (xs.includes(n) ? xs.filter((x) => x !== n) : [...xs, n]));
  const addOwn = () => {
    const n = draft.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (n && ![...listed, ...own].some((x) => x.toLowerCase() === n.toLowerCase())) {
      setOwn([...own, n]);
      setChosen([...chosen, n]);
    }
    setDraft('');
  };
  const picked = [...listed, ...own].filter((n) => chosen.includes(n));
  return (
    <View style={s.picker}>
      <Text style={s.looksQ}>{t.whichMissed}</Text>
      <View style={s.vChips}>
        {[...listed, ...own].map((n) => {
          const on = chosen.includes(n);
          return (
            <PressScale key={n} onPress={() => flip(n)} role="checkbox" checked={on} label={n} style={[s.vChip, on && s.vChipOn]}>
              {on && <Icon name="check" size={14} color={c.roseD} />}
              <Text style={[s.vChipText, on && s.vChipTextOn]}>{n}</Text>
            </PressScale>
          );
        })}
      </View>
      <Text style={s.otherLabel}>{t.otherName}</Text>
      <View style={s.otherRow}>
        <TextInput value={draft} onChangeText={setDraft} placeholder={t.cardPh} placeholderTextColor={c.faint}
          onSubmitEditing={addOwn} returnKeyType="done" maxLength={40} accessibilityLabel={t.otherName}
          selectionColor={c.pink3} cursorColor={c.rose} style={s.cardInput} />
        <PressScale onPress={addOwn} disabled={!draft.trim()} label={t.addName} style={[s.otherAdd, !draft.trim() && s.off]}>
          <Icon name="plus" size={18} color={c.roseD} />
        </PressScale>
      </View>
      <View style={s.answerPair}>
        <PressScale onPress={onCancel} style={[s.answer, s.answerQuiet]} outer={s.fill}>
          <Text style={[s.answerText, s.answerTextQuiet]}>{t.cancel}</Text>
        </PressScale>
        <PressScale onPress={() => onSave(picked)} disabled={!picked.length} style={[s.answer, s.answerMain, !picked.length && s.off]}
          outer={s.fill}>
          <Text style={s.answerText}>{t.save}</Text>
        </PressScale>
      </View>
    </View>
  );
}

// One widget on Baby: an icon, a heading and a one-line summary; the detail opens under it on a tap (9 Dec: an app,
// not an article). The chevron turns as it opens; the detail rises in.
function Widget({ i, icon, tint, ink, title, summary, open, onToggle, t, children }: {
  i: number; icon: IconName; tint: string; ink: string; title: string; summary?: string; open: boolean;
  onToggle: () => void; t: Words; children: ReactNode;
}) {
  const still = useReducedMotion();
  return (
    <Animated.View style={[s.card, s.gap10, still ? null : [mo.rise, { animationDelay: `${i * 40}ms` as const }]]}>
      <PressScale onPress={onToggle} role="checkbox" checked={open} label={`${title}. ${open ? t.close : t.open}`} style={s.widgetHead}>
        <View style={[s.widgetIcon, { backgroundColor: tint }]}>
          <Icon name={icon} size={20} color={ink} />
        </View>
        <View style={s.fill}>
          <Text style={s.h2} numberOfLines={2}>{title}</Text>
          {!!summary && !open && <Text style={s.hint} numberOfLines={1}>{summary}</Text>}
        </View>
        <View style={open ? s.chevUp : s.chevDown}>
          <Icon name="chevron" size={18} color={c.muted} />
        </View>
      </PressScale>
      {open && <Animated.View style={[s.gap10, still ? null : mo.rise]}>{children}</Animated.View>}
    </Animated.View>
  );
}

// One of her feeding tips: its title, and the words on a tap.
function TipRow({ tip, hi }: { tip: NonNullable<BabyInfo['feeding_tips']>[number]; hi: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.feedTip}>
      <PressScale onPress={() => setOpen(!open)} role="checkbox" checked={open} style={s.tipHead}>
        <Text style={[s.feedMode, s.fill]}>{hi ? tip.title_hi : tip.title}</Text>
        <View style={open ? s.chevUp : s.chevDown}>
          <Icon name="chevron" size={16} color={c.muted} />
        </View>
      </PressScale>
      {open && (
        <>
          <Text style={s.factText}>{hi ? tip.say_hi : tip.say}</Text>
          <PressScale onPress={() => Linking.openURL(tip.url)} role="link" style={s.source}>
            <Icon name="shield" size={16} color={c.teal} />
            <Text style={s.sourceText}>{tip.source} ↗</Text>
          </PressScale>
        </>
      )}
    </View>
  );
}

// Inside the feeding widget: the NHS signs (a mother who gives her own milk) or the bottle note, her wees and poos
// today against what is usual at this age (and their sources), how she feeds (Change), and her tips, each a row that opens.
function FeedingBody({ info, wees, poos, hi, t, name, onChange }: {
  info: BabyInfo; wees: number; poos: number; hi: boolean; t: Words; name: string | null; onChange: (f: Feeding) => void;
}) {
  const [open, setOpen] = useState(false);
  const e = info.enough;
  const note = info.feed_note;
  const say = (w: { en: string; hi: string }) => (hi ? w.hi : w.en);
  const link = e ?? note;
  return (
    <>
      {e ? (
        <>
          <Text style={s.feedMode} accessibilityRole="header">{t.enoughTitle(name)}</Text>
          {e.signs.map((x) => (
            <View key={x.en} style={s.fact}>
              <View style={[s.factDot, { backgroundColor: c.sage }]} />
              <Text style={s.factText}>{say(x)}</Text>
            </View>
          ))}
          <View style={s.looks}>
            <Text style={s.feedMode}>{t.weesToday(wees)}</Text>
            <Text style={s.looksText}>{say(e.wees)}</Text>
          </View>
          <View style={s.looks}>
            <Text style={s.feedMode}>{t.poosToday(poos)}</Text>
            <Text style={s.looksText}>{say(e.poos)}</Text>
          </View>
          <Text style={s.cardNote}>{say(e.weight)}</Text>
          {e.sources.map((x) => (
            <PressScale key={x.url} onPress={() => Linking.openURL(x.url)} role="link" style={s.source}>
              <Icon name="shield" size={16} color={c.teal} />
              <Text style={s.sourceText}>{x.name} ↗</Text>
            </PressScale>
          ))}
          <Text style={s.cardNote}>{say(e.worry)}</Text>
        </>
      ) : note ? (
        <Text style={s.cardNote}>{say(note)}</Text>
      ) : null}
      {link && (
        <PressScale onPress={() => Linking.openURL(link.url)} role="link" style={s.source}>
          <Icon name="shield" size={16} color={c.teal} />
          <Text style={s.sourceText}>{link.source} ↗</Text>
        </PressScale>
      )}
      {(info.feeding_tips ?? []).map((x) => <TipRow key={x.id} tip={x} hi={hi} />)}
      <View style={s.feedRow}>
        <View style={s.fill}>
          <Text style={s.hint}>{t.howFeed}</Text>
          <Text style={s.feedMode}>{info.feeding ? t.modes[info.feeding] : '—'}</Text>
        </View>
        <PressScale onPress={() => setOpen(!open)} label={`${t.change}: ${t.howFeed}`} style={s.change}>
          <Text style={s.changeText}>{t.change}</Text>
        </PressScale>
      </View>
      {open && (
        <View style={s.gap6}>
          <View style={s.vChips}>
            {(['breast_only', 'expressed', 'formula_too', 'mostly_formula'] as const).map((f) => (
              <PressScale key={f} onPress={() => { onChange(f); setOpen(false); }} role="checkbox" checked={info.feeding === f}
                style={[s.vChip, info.feeding === f && s.vChipOn]}>
                {info.feeding === f && <Icon name="check" size={14} color={c.roseD} />}
                <Text style={[s.vChipText, info.feeding === f && s.vChipTextOn]}>{t.modes[f]}</Text>
              </PressScale>
            ))}
          </View>
          <Text style={s.hint}>{t.feedChange}</Text>
        </View>
      )}
    </>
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

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 16, gap: 12 },
  bleed: { marginHorizontal: -16 },
  profileWrap: { gap: 10 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  headLine: { height: 1, backgroundColor: c.border, marginHorizontal: -16, marginBottom: 4 },
  babyAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.blush, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  babyPic: { width: 48, height: 48 },
  babyName: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink, letterSpacing: -0.48 }, // screen title, as Ghar's
  flip: { transform: [{ rotate: '90deg' }] },
  fact: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  factDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.rose, marginTop: 8 },
  factText: { flex: 1, fontFamily: f.regular, fontSize: 14, lineHeight: 21, color: c.ink },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  gap10: { gap: 10 },
  gap12: { gap: 12 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  h1: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink },
  sub: { fontFamily: f.regular, fontSize: 15, color: c.muted },
  h2: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink },
  hint: { fontFamily: f.medium, fontSize: 13, lineHeight: 18, color: c.muted },

  card: { ...cardBox, padding: 16 },

  counters: { flexDirection: 'row', gap: 12 },
  counter: { flex: 1, gap: 8 },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  count: { fontFamily: f.bold, fontSize: 28, lineHeight: 32, color: c.ink, fontVariant: ['tabular-nums'] },
  goal: { fontFamily: f.medium, fontSize: 14, color: c.muted },
  addBtn: { minHeight: 44, borderRadius: 12, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  addMain: { backgroundColor: c.rose },
  addSoft: { backgroundColor: c.blush },
  addText: { fontFamily: f.bold, fontSize: 15 },

  stop: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: 24 },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: c.teal },
  dotNext: { borderWidth: 2, borderColor: c.rose, backgroundColor: c.card },
  dotLater: { borderWidth: 2, borderColor: c.border },
  line: { width: 2, flex: 1, backgroundColor: c.line, marginTop: 2 },
  stopBody: { paddingBottom: 12 },
  when: { fontFamily: f.bold, fontSize: 16, color: c.ink },
  whenNext: { color: c.roseD },
  whenLater: { fontFamily: f.semi, color: c.muted },
  names: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  gap6: { gap: 6 },
  noDay: { backgroundColor: c.sand, borderRadius: 12, padding: 12, gap: 10 },
  looks: { backgroundColor: c.sand, borderRadius: 12, padding: 12, gap: 2 },
  looksQ: { fontFamily: f.bold, fontSize: 15, color: c.roseD },
  looksText: { fontFamily: f.regular, fontSize: 14, lineHeight: 21, color: c.ink },
  answers: { gap: 8, marginTop: 2 },
  answerOuter: { alignSelf: 'stretch' },
  answer: {
    minHeight: 48, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center',
  },
  answerMain: { backgroundColor: c.rose },
  answerSoft: { backgroundColor: c.blush },
  answerText: { fontFamily: f.bold, fontSize: 16, color: '#FFFFFF' },
  answerPair: { flexDirection: 'row', gap: 8 },
  answerQuiet: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
  answerTextSoft: { color: c.roseD, fontSize: 15, textAlign: 'center' },
  answerTextQuiet: { color: c.muted, fontSize: 15, textAlign: 'center' },
  picker: { backgroundColor: c.sand, borderRadius: 12, padding: 12, gap: 10 },
  vChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  vChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, paddingHorizontal: 12, borderRadius: 999,
    backgroundColor: c.card, borderWidth: 1, borderColor: c.border,
  },
  vChipOn: { backgroundColor: c.blush, borderColor: c.roseD },
  vChipText: { fontFamily: f.semi, fontSize: 14, color: c.ink },
  vChipTextOn: { color: c.roseD },
  otherLabel: { fontFamily: f.semi, fontSize: 13, color: c.muted },
  otherRow: { flexDirection: 'row', gap: 8 },
  cardInput: {
    flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.card,
    paddingHorizontal: 12, fontFamily: f.medium, fontSize: 15, color: c.ink, ...NO_RING,
  },
  otherAdd: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.45 },
  feedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10 },
  feedMode: { fontFamily: f.semi, fontSize: 15, color: c.ink },
  feedTip: { gap: 6, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  widgetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  widgetIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  widgetFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  moreText: { fontFamily: f.semi, fontSize: 14, color: c.roseD },
  chevDown: { transform: [{ rotate: '90deg' }] },
  chevUp: { transform: [{ rotate: '-90deg' }] },
  missedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  missedDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.roseD },
  missedName: { flex: 1, fontFamily: f.semi, fontSize: 15, color: c.ink },
  givenNow: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 12, borderRadius: 999,
    backgroundColor: c.tealL,
  },
  givenNowText: { fontFamily: f.semi, fontSize: 13, color: c.tealInk },
  cardNote: { fontFamily: f.regular, fontSize: 15, lineHeight: 22, color: c.ink },
  change: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  changeText: { fontFamily: f.semi, fontSize: 14, color: c.roseD },
  fail: { fontFamily: f.medium, fontSize: 15, color: c.redInk },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
  sourceText: { fontFamily: f.semi, fontSize: 12, color: c.tealInk },

  // One kind of depth per card: the danger-sign card has a border, no shadow.
  chipOther: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.card, borderWidth: 1.5, borderColor: c.redLine },
  label: { fontFamily: f.semi, fontSize: 15, color: c.ink },
  otherInput: {
    minHeight: 88, borderWidth: 1.5, borderColor: c.border, borderRadius: 14, padding: 12, textAlignVertical: 'top',
    fontFamily: f.medium, fontSize: 17, lineHeight: 24, color: c.ink, backgroundColor: c.card, ...NO_RING,
  },
  answerLabel: { fontFamily: f.bold, fontSize: 15, color: c.roseD },
  answerSay: { fontFamily: f.regular, fontSize: 17, lineHeight: 25, color: c.ink },
  signs: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.redLine, padding: 16, gap: 12 },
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
}));

// Styles that carry Reanimated CSS animations (RN's own StyleSheet types don't know them).
const mo = themed(() => css.create({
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
}));

// A small drawn baby for the hero: a round face, closed happy eyes, pink cheeks, one curl, wrapped in a blush blanket.
function BabyArt() {
  return (
    <Svg width={48} height={48} viewBox="4 6 88 88" aria-hidden>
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
