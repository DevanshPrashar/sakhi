import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { timeline, type Timeline, type TimelineItem } from './api';
import { c, f } from './theme';
import { age, CSS_EASE_OUT, Icon, later, monthOfLife, PressScale, useLang, type IconName } from './ui';

// The server sends these too; this copy draws the calendar while it loads or when it can't be reached.

const T = {
  hinglish: {
    title: 'Mera safar',
    dayOf: (d: number) => `${age(d, 'hinglish').n} ${age(d, 'hinglish').unit}`,
    monthDays: (first: number, last: number) => `din ${first}–${last}`,
    calendar: (name: string, d: number, v: number[], tk: number[]) =>
      `${name}, aaj din ${d}.` + (v.length ? ` ASHA visit: din ${v.join(', ')}.` : '') + (tk.length ? ` Teeke: din ${tk.join(', ')}.` : ''),
    vaccineDay: 'Teeke',
    ahead: 'Aage',
    vaccineNext: (w: string) => `Teeke (${w})`,
    vaccineAsk: (w: string) => `Teeke (${w}): lag gaye? Baby mein batao`,
    moodNext: 'Haal-check',
    today: 'Aaj',
    visit: 'ASHA visit',
    gone: 'Beet gaye',
    soFar: 'Ab tak',
    day: (d: number) => `Din ${d}`,
    nextVisit: 'ASHA didi aayengi',
    question: (topic: string | null) => (topic ? `Sawaal poochha: ${topic} ke baare mein` : 'Sakhi se sawaal poochha'),
    mood: { ok: 'Haal-check diya: mann theek', mid: 'Haal-check diya: mann thoda bhaari', high: 'Haal-check diya: Sakhi ne ASHA didi ko bataya' },
    alert: { mother: 'Khatre ka nishaan bataya', baby: 'Baby ke khatre ka nishaan bataya', sos: 'Madad ka button dabaya' },
    alertSent: 'ASHA didi ko khabar gayi',
    alertDone: 'ASHA didi ne dekh liya',
    alertAlone: 'Sakhi ne 108 aur paas ka aspataal bataya',
    moodHighAlone: 'Haal-check diya: mann bahut bhaari',
    vaccineGiven: (w: string) => `Teeke lag gaye: ${w}`,
    vaccineCheck: (w: string) => `Teeke (${w}): ASHA didi card dekhengi`,
    empty: 'Abhi yahan kuch nahi hai.',
    emptySub: 'Sakhi se jo bhi baat karogi, wo yahan dikhega.',
    ask: 'Sakhi se poochho',
    loadFail: 'Abhi nahi dikh raha. Server se jud nahi pa rahe.',
    retry: 'Phir se try karo',
    after: 'Sakhi har din saath hai, aaj bhi aur mahinon baad bhi: baby ke teeke, doodh aur aapka mann.',
    noDay: 'Sakhi ko batao delivery ko kitne din hue',
    noDaySub: 'Phir yahan aapka safar dikhega: ASHA didi ki visit, teeke aur haal-check.',
    tell: 'Sakhi ko batao',
  },
  hi: {
    title: 'मेरा सफ़र',
    dayOf: (d: number) => `${age(d, 'hi').n} ${age(d, 'hi').unit}`,
    monthDays: (first: number, last: number) => `दिन ${first}–${last}`,
    calendar: (name: string, d: number, v: number[], tk: number[]) =>
      `${name}, आज दिन ${d}।` + (v.length ? ` आशा विज़िट: दिन ${v.join(', ')}।` : '') + (tk.length ? ` टीके: दिन ${tk.join(', ')}।` : ''),
    vaccineDay: 'टीके',
    ahead: 'आगे',
    vaccineNext: (w: string) => `टीके (${w})`,
    vaccineAsk: (w: string) => `टीके (${w}): लग गए? बच्चा टैब में बताओ`,
    moodNext: 'हाल-चेक',
    today: 'आज',
    visit: 'आशा विज़िट',
    gone: 'बीत गए',
    soFar: 'अब तक',
    day: (d: number) => `दिन ${d}`,
    nextVisit: 'आशा दीदी आएँगी',
    question: (topic: string | null) => (topic ? `सवाल पूछा: ${topic} के बारे में` : 'सखी से सवाल पूछा'),
    mood: { ok: 'हाल-चेक दिया: मन ठीक', mid: 'हाल-चेक दिया: मन थोड़ा भारी', high: 'हाल-चेक दिया: सखी ने आशा दीदी को बताया' },
    alert: { mother: 'ख़तरे का निशान बताया', baby: 'बच्चे के ख़तरे का निशान बताया', sos: 'मदद का बटन दबाया' },
    alertSent: 'आशा दीदी को ख़बर गई',
    alertDone: 'आशा दीदी ने देख लिया',
    alertAlone: 'सखी ने 108 और पास का अस्पताल बताया',
    moodHighAlone: 'हाल-चेक दिया: मन बहुत भारी',
    vaccineGiven: (w: string) => `टीके लग गए: ${w}`,
    vaccineCheck: (w: string) => `टीके (${w}): आशा दीदी कार्ड देखेंगी`,
    empty: 'अभी यहाँ कुछ नहीं है।',
    emptySub: 'सखी से जो भी बात करोगी, वो यहाँ दिखेगा।',
    ask: 'सखी से पूछो',
    loadFail: 'अभी नहीं दिख रहा। सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
    after: 'सखी हर दिन साथ है, आज भी और महीनों बाद भी: बच्चे के टीके, दूध और आपका मन।',
    noDay: 'सखी को बताओ डिलीवरी को कितने दिन हुए',
    noDaySub: 'फिर यहाँ आपका सफ़र दिखेगा: आशा दीदी की विज़िट, टीके और हाल-चेक।',
    tell: 'सखी को बताओ',
  },
};
type Words = (typeof T)['hinglish'];

export default function Safar() {
  const lang = useLang();
  const t = T[lang];
  const hi = lang === 'hi';
  const still = useReducedMotion();
  const rise = (i: number) => (still ? null : [mo.rise, { animationDelay: `${i * 40}ms` as const }]);

  const [data, setData] = useState<Timeline | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    timeline()
      .then((d) => {
        setData(d);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  // Every time the tab opens, so a question asked a minute ago is already on the timeline.
  useFocusEffect(load);

  // null until she has told Sakhi her days (as on Ghar): then no calendar and nothing "next" is guessed.
  const day = data?.day ?? null;
  const visits = data?.visit_days ?? []; // the server's schedule (one list, in main.py)
  // ASHA home visits follow the government schedule (days 3 to 42); they are dates in her months, not an end point.
  const next = day === null ? undefined : visits.find((d) => d >= day);
  const vaccines = data?.vaccines ?? [];
  const unmarked = day === null ? undefined : vaccines.find((v) => v.status === null && v.day <= day); // ask on Baby
  const nextVaccine = day === null ? undefined : vaccines.find((v) => v.status === null && v.day > day);
  const w = (v: { when: string; when_hi: string }) => (hi ? v.when_hi : v.when);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        <Animated.View style={[s.titleRow, rise(0)]}>
          <Text style={s.h1} accessibilityRole="header">{t.title}</Text>
          {day !== null && <Text style={s.sub}>{t.dayOf(day)}</Text>}
        </Animated.View>

        {/* This month of the baby's life, day by day: there is always a next month */}
        {day !== null ? (
          <Animated.View style={[s.card, s.gap10, rise(1)]}>
            <Calendar day={day} visits={visits} vaccineDays={vaccines.map((v) => v.day)} t={t} lang={lang} />
            <View style={s.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Legend swatch={s.swToday} text={t.today} />
              {visits.length > 0 && <Legend swatch={s.swVisit} text={t.visit} />}
              <Legend swatch={s.swVaccine} text={t.vaccineDay} />
              <Legend swatch={s.swGone} text={t.gone} />
            </View>
          </Animated.View>
        ) : data ? (
          <Animated.View style={[s.card, s.empty, rise(1)]}>
            <Text style={s.emptyTitle}>{t.noDay}</Text>
            <Text style={s.sub}>{t.noDaySub}</Text>
            <PressScale onPress={() => router.push('/talk')} style={s.askBtn}>
              <Icon name="mic" size={20} color="#FFFFFF" />
              <Text style={s.askText}>{t.tell}</Text>
            </PressScale>
          </Animated.View>
        ) : null}

        {/* Aage: what comes next */}
        {day !== null && (next !== undefined || unmarked || nextVaccine || data?.mood_due_in != null) && (
          <Animated.View style={[s.card, s.gap4, rise(2)]}>
            <Text style={[s.h2, s.soFar]}>{t.ahead}</Text>
            {next !== undefined && (
              <Ahead icon="home" text={`${t.nextVisit} · ${t.day(next)}`} when={later(next - day, lang)} />
            )}
            {/* A visit whose date came and is not marked, and the next real date: both, so neither hides the other */}
            {unmarked && (
              <Ahead icon="shield" text={t.vaccineAsk(w(unmarked))} onPress={() => router.navigate('/baby')} />
            )}
            {nextVaccine && (
              <Ahead icon="shield" text={t.vaccineNext(w(nextVaccine))} when={later(nextVaccine.day - day, lang)} />
            )}
            {data?.mood_due_in != null && <Ahead icon="heart" text={t.moodNext} when={later(data.mood_due_in, lang)} />}
          </Animated.View>
        )}

        {/* Ab tak: the next visit first, then what has happened, newest first */}
        <Animated.View style={[s.card, rise(3)]}>
          <Text style={[s.h2, s.soFar]}>{t.soFar}</Text>
          {data?.items.map((item, i) => (
            <Row key={`${item.kind}-${item.at}-${i}`} label={item.day !== null ? t.day(item.day) : shortDate(item.at, hi)}>
              <ItemText item={item} t={t} hi={hi} asha={data?.has_asha ?? true} />
            </Row>
          ))}
          {data && data.items.length === 0 && (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>{t.empty}</Text>
              <Text style={s.sub}>{t.emptySub}</Text>
              <PressScale onPress={() => router.push('/talk')} style={s.askBtn}>
                <Icon name="mic" size={20} color="#FFFFFF" />
                <Text style={s.askText}>{t.ask}</Text>
              </PressScale>
            </View>
          )}
          {failed && !data && (
            <View style={s.empty}>
              <Text style={s.fail}>{t.loadFail}</Text>
              <PressScale onPress={load} style={s.retryBtn}>
                <Text style={s.retryText}>{t.retry}</Text>
              </PressScale>
            </View>
          )}
        </Animated.View>

        <Animated.View style={[s.after, rise(4)]}>
          <Icon name="heart" size={22} color={c.roseD} />
          <Text style={s.afterText}>{t.after}</Text>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

// The current month of her baby's life as 30 days (five rows of six). ASHA visit days are outlined, vaccine
// days carry a dot. The whole grid is one label for a screen reader.
function Calendar({ day, visits, vaccineDays, t, lang }: {
  day: number; visits: number[]; vaccineDays: number[]; t: Words; lang: 'hinglish' | 'hi';
}) {
  const m = monthOfLife(day, lang);
  const inMonth = (d: number) => d >= m.first && d <= m.last;
  const rows = Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, i) => m.first + r * 6 + i));
  return (
    <View style={s.gap10}>
      <View style={s.monthRow}>
        <Text style={s.h2}>{m.name}</Text>
        <Text style={s.caption}>{t.monthDays(m.first, m.last)}</Text>
      </View>
      <View style={s.grid} accessible
        accessibilityLabel={t.calendar(m.name, day, visits.filter(inMonth), vaccineDays.filter(inMonth))}>
        {rows.map((row) => (
          <View key={row[0]} style={s.week}>
            {row.map((n) => (
              <View key={n} style={[s.cell, n < day ? s.gone : n === day ? s.today : s.ahead, visits.includes(n) && s.visitDay]}>
                <Text style={[s.cellText, n < day && s.goneText, n === day && s.todayText]}>{n}</Text>
                {vaccineDays.includes(n) && <View style={[s.dot, n === day && s.dotOnToday]} />}
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

// One "coming next" line. A line that needs her (an unmarked vaccine visit) takes her to Baby.
function Ahead({ icon, text, when, onPress }: { icon: IconName; text: string; when?: string; onPress?: () => void }) {
  const body = (
    <>
      <View style={s.aheadIcon}>
        <Icon name={icon} size={18} color={c.rose} />
      </View>
      <Text style={[s.rowText, s.fill]}>
        {text}
        {when && <Text style={s.muted}> · {when}</Text>}
      </Text>
      {onPress && <Icon name="chevron" size={20} color={c.muted} />}
    </>
  );
  return onPress ? (
    <PressScale onPress={onPress} role="link" style={s.aheadRow}>{body}</PressScale>
  ) : (
    <View style={s.aheadRow}>{body}</View>
  );
}

function Legend({ swatch, text }: { swatch: object; text: string }) {
  return (
    <View style={s.legendItem}>
      <View style={[s.swatch, swatch]} />
      <Text style={s.legendText}>{text}</Text>
    </View>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={s.row}>
      <Text style={s.rowDay}>{label}</Text>
      <View style={s.fill}>{children}</View>
    </View>
  );
}

// No ASHA visits her: nothing here says the ASHA was told (the server sends no-ASHA help instead: 108, a hospital).
function ItemText({ item, t, hi, asha }: { item: TimelineItem; t: Words; hi: boolean; asha: boolean }) {
  switch (item.kind) {
    case 'question':
      return <Text style={s.rowText}>{t.question(hi ? item.topic_hi : item.topic)}</Text>;
    case 'mood':
      return <Text style={s.rowText}>{item.level === 'high' && !asha ? t.moodHighAlone : t.mood[item.level]}</Text>;
    case 'alert':
      return (
        <Text style={s.rowText}>
          {t.alert[item.alert]}{' '}
          <Text style={item.done ? s.doneText : s.muted}>· {!asha ? t.alertAlone : item.done ? t.alertDone : t.alertSent}</Text>
        </Text>
      );
    case 'vaccine': {
      const w = hi ? item.when_hi : item.when;
      return <Text style={s.rowText}>{item.status === 'given' ? t.vaccineGiven(w) : t.vaccineCheck(w)}</Text>;
    }
  }
}

// Only for a mother whose delivery date is unknown: the item shows its date instead of her day.
function shortDate(at: string, hi: boolean) {
  return new Date(at).toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' });
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 24, gap: 14 },
  gap10: { gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  h1: { fontFamily: f.bold, fontSize: 26, lineHeight: 40, color: c.ink }, // room for the line along the top of Devanagari
  h2: { fontFamily: f.bold, fontSize: 18, color: c.ink },
  sub: { fontFamily: f.regular, fontSize: 15, color: c.muted },
  muted: { color: c.muted },

  card: {
    backgroundColor: c.card, borderRadius: 16, padding: 14,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },

  grid: { gap: 6 },
  week: { flexDirection: 'row', gap: 6 },
  cell: { flex: 1, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  gone: { backgroundColor: c.pink2 },
  today: { backgroundColor: c.rose },
  ahead: { backgroundColor: c.bg },
  visitDay: { borderWidth: 2, borderColor: c.teal },
  cellText: { fontFamily: f.semi, fontSize: 14, color: c.muted },
  goneText: { color: c.roseD },
  todayText: { color: '#FFFFFF', fontFamily: f.bold },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  swToday: { backgroundColor: c.rose },
  swVisit: { borderWidth: 2, borderColor: c.teal },
  swGone: { backgroundColor: c.pink2 },
  legendText: { fontFamily: f.regular, fontSize: 13, color: c.muted },

  soFar: { marginBottom: 4 },
  gap4: { gap: 4 },
  caption: { fontFamily: f.semi, fontSize: 14, color: c.muted },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  dot: { position: 'absolute', bottom: 3, width: 6, height: 6, borderRadius: 3, backgroundColor: c.rose },
  dotOnToday: { backgroundColor: '#FFFFFF' },
  swVaccine: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 3, backgroundColor: c.rose },  aheadRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  aheadIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line },
  rowDay: { minWidth: 56, fontFamily: f.bold, fontSize: 14, lineHeight: 23, color: c.muted },
  rowText: { fontFamily: f.regular, fontSize: 16, lineHeight: 23, color: c.ink },
  doneText: { color: c.teal, fontFamily: f.bold },

  empty: { alignItems: 'flex-start', gap: 6, paddingTop: 10 },
  emptyTitle: { fontFamily: f.bold, fontSize: 16, color: c.ink },
  askBtn: {
    minHeight: 48, borderRadius: 14, paddingHorizontal: 18, marginTop: 4, backgroundColor: c.rose,
    flexDirection: 'row', gap: 8, alignItems: 'center',
  },
  askText: { fontFamily: f.bold, fontSize: 16, color: '#FFFFFF' },
  fail: { fontFamily: f.medium, fontSize: 15, color: c.redInk },
  retryBtn: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18, backgroundColor: c.blush, justifyContent: 'center' },
  retryText: { fontFamily: f.bold, fontSize: 16, color: c.roseD },

  after: { backgroundColor: c.blush, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' },
  afterText: { flex: 1, fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.roseD },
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
});
