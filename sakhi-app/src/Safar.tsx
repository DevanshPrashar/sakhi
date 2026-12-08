import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { timeline, type Face, type Timeline, type TimelineItem } from './api';
import { c, f } from './theme';
import { age, CSS_EASE_OUT, FaceIcon, Icon, later, monthOfLife, PressScale, useLang, type IconName, type Lang, useTabSpace, useTabScroll, Hero, useLightStatusBar } from './ui';

// The server sends these too; this copy draws the calendar while it loads or when it can't be reached.

const T = {
  en: {
    title: 'My journey',
    dayOf: (d: number) => `${age(d, 'en').n} ${age(d, 'en').unit}`,
    monthDays: (first: number, last: number) => `days ${first}–${last}`,
    calendar: (name: string, d: number, tk: number[]) =>
      `${name}, today is day ${d}.` + (tk.length ? ` Vaccines: days ${tk.join(', ')}.` : ''),
    vaccineDay: 'Vaccines',
    ahead: 'Coming up',
    vaccineNext: (w: string) => `Vaccines (${w})`,
    vaccineAsk: (w: string) => `Vaccines (${w}): were they given? Tell me in Baby`,
    moodNext: 'Check-in',
    today: 'Today',
    gone: 'Gone by',
    soFar: 'So far',
    day: (d: number) => `Day ${d}`,
    question: (topic: string | null) => (topic ? `Asked about ${topic}` : 'Asked Sakhi a question'),
    mood: { ok: 'Did the check-in: feeling okay', mid: 'Did the check-in: feeling a little low', high: 'Did the check-in: feeling very low' },
    alert: { mother: 'Told Sakhi a danger sign', baby: 'Told Sakhi a danger sign in the baby', sos: 'Pressed the help button' },
    vaccineGiven: (w: string) => `Vaccines given: ${w}`,
    vaccineCheck: (w: string) => `Vaccines (${w}): show the card at the next visit`,
    empty: 'Nothing here yet.',
    emptySub: 'Whatever you talk about with Sakhi will show here.',
    ask: 'Ask Sakhi',
    loadFail: "Can't show this now. Can't reach the server.",
    retry: 'Try again',
    after: 'Sakhi is with you every day, today and months from now: your baby\'s vaccines, feeding, and how you feel.',
    noDay: 'Tell Sakhi how many days since your delivery',
    noDaySub: 'Then your journey shows here: vaccines and check-ins.',
    tell: 'Tell Sakhi',
    felt: 'How you have felt',
    feltSub: 'Your taps on Ghar, the last 2 weeks',
    feltEmpty: 'Tap a face on Ghar each day, and your days will show here.',
  },
  hi: {
    title: 'मेरा सफ़र',
    dayOf: (d: number) => `${age(d, 'hi').n} ${age(d, 'hi').unit}`,
    monthDays: (first: number, last: number) => `दिन ${first}–${last}`,
    calendar: (name: string, d: number, tk: number[]) =>
      `${name}, आज दिन ${d}।` + (tk.length ? ` टीके: दिन ${tk.join(', ')}।` : ''),
    vaccineDay: 'टीके',
    ahead: 'आगे',
    vaccineNext: (w: string) => `टीके (${w})`,
    vaccineAsk: (w: string) => `टीके (${w}): लग गए? बच्चा टैब में बताओ`,
    moodNext: 'हाल-चेक',
    today: 'आज',
    gone: 'बीत गए',
    soFar: 'अब तक',
    day: (d: number) => `दिन ${d}`,
    question: (topic: string | null) => (topic ? `सवाल पूछा: ${topic} के बारे में` : 'सखी से सवाल पूछा'),
    mood: { ok: 'हाल-चेक दिया: मन ठीक', mid: 'हाल-चेक दिया: मन थोड़ा भारी', high: 'हाल-चेक दिया: मन बहुत भारी' },
    alert: { mother: 'ख़तरे का निशान बताया', baby: 'बच्चे के ख़तरे का निशान बताया', sos: 'मदद का बटन दबाया' },
    vaccineGiven: (w: string) => `टीके लग गए: ${w}`,
    vaccineCheck: (w: string) => `टीके (${w}): अगली बार कार्ड दिखाना`,
    empty: 'अभी यहाँ कुछ नहीं है।',
    emptySub: 'सखी से जो भी बात करोगी, वो यहाँ दिखेगा।',
    ask: 'सखी से पूछो',
    loadFail: 'अभी नहीं दिख रहा। सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
    after: 'सखी हर दिन साथ है, आज भी और महीनों बाद भी: बच्चे के टीके, दूध और आपका मन।',
    noDay: 'सखी को बताओ डिलीवरी को कितने दिन हुए',
    noDaySub: 'फिर यहाँ आपका सफ़र दिखेगा: टीके और हाल-चेक।',
    tell: 'सखी को बताओ',
    felt: 'आपका मन कैसा रहा',
    feltSub: 'घर पर आपके टैप, पिछले 2 हफ़्ते',
    feltEmpty: 'हर दिन घर पर एक चेहरा दबाओ, फिर आपके दिन यहाँ दिखेंगे।',
  },
};
type Words = (typeof T)['en'];

export default function Safar() {
  const lang = useLang();
  const t = T[lang];
  const tabSpace = useTabSpace();
  useLightStatusBar();
  const tabScroll = useTabScroll(); // the tab bar steps aside as she scrolls down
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
  const vaccines = data?.vaccines ?? [];
  const unmarked = day === null ? undefined : vaccines.find((v) => v.status === null && v.day <= day); // ask on Baby
  const nextVaccine = day === null ? undefined : vaccines.find((v) => v.status === null && v.day > day);
  const w = (v: { when: string; when_hi: string }) => (hi ? v.when_hi : v.when);

  return (
    <View style={s.safe}>
      <Animated.ScrollView onScroll={tabScroll} scrollEventThrottle={16} contentContainerStyle={[s.scroll, { paddingBottom: tabSpace }]}>
        {/* The rose hero: her journey and how far along it she is */}
        <View style={s.bleed}>
          <Hero title={t.title} sub={day !== null ? `${t.dayOf(day)} · ${monthOfLife(day, lang).name}` : undefined} overlap={!!data} />
        </View>

        {/* This month of the baby's life, day by day: there is always a next month. It floats over the hero's edge. */}
        {day !== null ? (
          <Animated.View style={[s.card, s.gap10, s.lift, rise(1)]}>
            <Calendar day={day} vaccineDays={vaccines.map((v) => v.day)} t={t} lang={lang} />
            <View style={s.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Legend swatch={s.swToday} text={t.today} />
              <Legend swatch={s.swVaccine} text={t.vaccineDay} />
              <Legend swatch={s.swGone} text={t.gone} />
            </View>
          </Animated.View>
        ) : data ? (
          <Animated.View style={[s.card, s.empty, s.lift, rise(1)]}>
            <Text style={s.emptyTitle}>{t.noDay}</Text>
            <Text style={s.sub}>{t.noDaySub}</Text>
            <PressScale onPress={() => router.navigate('/talk')} style={s.askBtn}>
              <Icon name="mic" size={20} color="#FFFFFF" />
              <Text style={s.askText}>{t.tell}</Text>
            </PressScale>
          </Animated.View>
        ) : null}

        {/* How she has felt: her daily face on Ghar, as a soft line over two weeks (a log, not a score) */}
        {day !== null && data && (
          <Animated.View style={[s.card, s.gap10, rise(2)]}>
            <View>
              <Text style={s.h2}>{t.felt}</Text>
              <Text style={s.caption}>{t.feltSub}</Text>
            </View>
            {data.feelings.length ? <FeltLine feelings={data.feelings} today={day} /> : <Text style={s.sub}>{t.feltEmpty}</Text>}
          </Animated.View>
        )}

        {/* Aage: what comes next */}
        {day !== null && (unmarked || nextVaccine || data?.mood_due_in != null) && (
          <Animated.View style={[s.card, s.gap4, rise(2)]}>
            <Text style={[s.h2, s.soFar]}>{t.ahead}</Text>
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

        {/* Ab tak: what has happened, newest first */}
        <Animated.View style={[s.card, rise(3)]}>
          <Text style={[s.h2, s.soFar]}>{t.soFar}</Text>
          {data?.items.map((item, i) => (
            <Row key={`${item.kind}-${item.at}-${i}`} label={item.day !== null ? t.day(item.day) : shortDate(item.at, hi)}>
              <ItemText item={item} t={t} hi={hi} />
            </Row>
          ))}
          {data && data.items.length === 0 && (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>{t.empty}</Text>
              <Text style={s.sub}>{t.emptySub}</Text>
              <PressScale onPress={() => router.navigate('/talk')} style={s.askBtn}>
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
      </Animated.ScrollView>
    </View>
  );
}

// The current month of her baby's life as 30 days (five rows of six). Vaccine days carry a dot. The whole grid
// is one label for a screen reader.
function Calendar({ day, vaccineDays, t, lang }: { day: number; vaccineDays: number[]; t: Words; lang: Lang }) {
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
        accessibilityLabel={t.calendar(m.name, day, vaccineDays.filter(inMonth))}>
        {rows.map((row) => (
          <View key={row[0]} style={s.week}>
            {row.map((n) => (
              <View key={n} style={[s.cell, n < day ? s.gone : n === day ? s.today : s.ahead]}>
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

// The last 14 days left to right (today at the right edge), very low at the bottom, very good at the top. Each day
// she tapped is a dot in that face's colour; a line joins them. Days without a tap stay empty, never guessed.
function FeltLine({ feelings, today }: { feelings: { day: number | null; face: Face }[]; today: number }) {
  const W = 300, H = 110, X0 = 20, Y0 = 92, STEP = (W - 2 * X0) / 13;
  const pts = feelings
    .filter((f) => f.day !== null)
    .map((f) => ({ x: X0 + (13 - (today - f.day!)) * STEP, y: Y0 - ((f.face - 1) / 4) * 72, face: f.face }));
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
  return (
    <View style={s.feltRow} accessible accessibilityLabel={pts.map((p) => p.face).join(', ')}>
      {/* The scale runs up the side, like the chart: very good at the top, very low at the bottom */}
      <View style={[s.feltScale, { height: H }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <FaceIcon face={5} size={20} />
        <FaceIcon face={1} size={20} />
      </View>
      <Svg style={s.fill} height={H} viewBox={`0 0 ${W} ${H}`}>
        {[0, 1, 2, 3, 4].map((k) => (
          <Path key={k} d={`M${X0} ${Y0 - k * 18}H${W - X0}`} stroke={c.line} strokeWidth={1} />
        ))}
        {pts.length > 1 && <Path d={line} stroke={c.pink3} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
        {pts.map((p) => <Circle key={p.x} cx={p.x} cy={p.y} r={6} fill="#FFFFFF" stroke={c.rose} strokeWidth={2.5} />)}
      </Svg>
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

function ItemText({ item, t, hi }: { item: TimelineItem; t: Words; hi: boolean }) {
  switch (item.kind) {
    case 'question':
      return <Text style={s.rowText}>{t.question(hi ? item.topic_hi : item.topic)}</Text>;
    case 'mood':
      return <Text style={s.rowText}>{t.mood[item.level]}</Text>;
    case 'alert':
      return <Text style={s.rowText}>{t.alert[item.alert]}</Text>;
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
  feltRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  feltScale: { justifyContent: 'space-between', paddingTop: 10, paddingBottom: 8 },
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 14 },
  bleed: { marginHorizontal: -18 }, // the hero runs edge to edge, out past the scroll's side padding
  lift: { marginTop: -50 },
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
  cellText: { fontFamily: f.semi, fontSize: 14, color: c.muted },
  goneText: { color: c.roseD },
  todayText: { color: '#FFFFFF', fontFamily: f.bold },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  swToday: { backgroundColor: c.rose },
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
