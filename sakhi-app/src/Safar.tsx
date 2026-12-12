import { router, useFocusEffect } from 'expo-router';
import DateTimePicker from '@react-native-community/datetimepicker';
import { createElement, useCallback, useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { addPlan, deletePlan, timeline, type DayPlan, type Face, type Timeline } from './api';
import { c, cardBox, f, themed } from './theme';
import { buzz, CSS_EASE_OUT, FaceIcon, hideTabBar, Icon, later, monthOfLife, NO_RING, PressScale, showTabBar, useLang, useScheme, type IconName, type Lang, useTabSpace, useTabScroll, Hero } from './ui';

// The server sends these too; this copy draws the calendar while it loads or when it can't be reached.

const T = {
  en: {
    title: 'My journey',
    monthDays: (first: number, last: number) => `days ${first}–${last}`,
    calendar: (name: string, d: number, tk: number[]) =>
      `${name}, today is day ${d}.` + (tk.length ? ` Vaccines: days ${tk.join(', ')}.` : ''),
    vaccineDay: 'Vaccines',
    ahead: 'Coming up',
    vaccineNext: (w: string) => `Vaccines (${w})`,
    vaccineAsk: (w: string) => `Vaccines (${w}): were they given? Tell me in Baby`,
    vaccineMissed: (names: string) => `Missed vaccines: ${names}. Tell them at the next visit`,
    moodNext: 'Check-in',
    today: 'Today',
    gone: 'Gone by',
    day: (d: number) => `Day ${d}`,
    loadFail: "Can't show this now. Can't reach the server.",
    retry: 'Try again',
    after: 'Sakhi is with you every day, today and months from now: your baby\'s vaccines, feeding, and how you feel.',
    noDay: 'Tell Sakhi how many days since your delivery',
    noDaySub: 'Then your journey shows here: vaccines and check-ins.',
    tell: 'Tell Sakhi',
    felt: 'How you have felt',
    feltSub: 'Your taps on Home, the last 2 weeks',
    feltEmpty: 'Tap a face on Home each day, and your days will show here.',
    tapHint: 'Tap a day to add a plan',
    plansKey: 'Your plans',
    dayLabel: (d: number, date: string, n: number) => `Day ${d}, ${date}` + (n ? `, ${n} plan${n > 1 ? 's' : ''}` : '') + '. Add a plan',
    sheetTitle: 'Add a plan',
    what: 'What is it?',
    whatPh: 'e.g. Doctor visit',
    ideas: ['Doctor visit', "Baby's check-up", 'Stitches check', 'Blood test'],
    when: 'Time (if you know it)',
    exact: 'Exact time',
    hour: 'Hour',
    minute: 'Minute',
    clearTime: 'Remove the time',
    onDay: 'On this day',
    save: 'Save plan',
    saveFail: "Couldn't save. Check the internet and try again.",
    close: 'Close',
    remove: (x: string) => `Remove ${x}`,
  },
  hi: {
    title: 'मेरा सफ़र',
    monthDays: (first: number, last: number) => `दिन ${first}–${last}`,
    calendar: (name: string, d: number, tk: number[]) =>
      `${name}, आज दिन ${d}।` + (tk.length ? ` टीके: दिन ${tk.join(', ')}।` : ''),
    vaccineDay: 'टीके',
    ahead: 'आगे',
    vaccineNext: (w: string) => `टीके (${w})`,
    vaccineAsk: (w: string) => `टीके (${w}): लग गए? बच्चा टैब में बताओ`,
    vaccineMissed: (names: string) => `छूटे टीके: ${names}। अगली विज़िट पर बताना`,
    moodNext: 'हाल-चेक',
    today: 'आज',
    gone: 'बीत गए',
    day: (d: number) => `दिन ${d}`,
    loadFail: 'अभी नहीं दिख रहा। सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
    after: 'सखी हर दिन साथ है, आज भी और महीनों बाद भी: बच्चे के टीके, दूध और आपका मन।',
    noDay: 'सखी को बताओ डिलीवरी को कितने दिन हुए',
    noDaySub: 'फिर यहाँ आपका सफ़र दिखेगा: टीके और हाल-चेक।',
    tell: 'सखी को बताओ',
    felt: 'आपका मन कैसा रहा',
    feltSub: 'घर पर आपके टैप, पिछले 2 हफ़्ते',
    feltEmpty: 'हर दिन घर पर एक चेहरा दबाओ, फिर आपके दिन यहाँ दिखेंगे।',
    tapHint: 'कोई काम जोड़ने के लिए दिन पर टैप करें',
    plansKey: 'आपके काम',
    dayLabel: (d: number, date: string, n: number) => `दिन ${d}, ${date}` + (n ? `, ${n} काम` : '') + '। काम जोड़ें',
    sheetTitle: 'काम जोड़ें',
    what: 'क्या है?',
    whatPh: 'जैसे: डॉक्टर से मिलना',
    ideas: ['डॉक्टर से मिलना', 'बच्चे की जाँच', 'टाँकों की जाँच', 'खून की जाँच'],
    when: 'समय (अगर पता हो)',
    exact: 'सही समय',
    hour: 'घंटा',
    minute: 'मिनट',
    clearTime: 'समय हटाएँ',
    onDay: 'इस दिन',
    save: 'सेव करें',
    saveFail: 'सेव नहीं हुआ। इंटरनेट देखकर फिर से कोशिश करें।',
    close: 'बंद करें',
    remove: (x: string) => `${x} हटाएँ`,
  },
};
type Words = (typeof T)['en'];

export default function Safar() {
  const lang = useLang();
  const t = T[lang];
  const tabSpace = useTabSpace();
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
  const missed = vaccines.flatMap((v) => v.missed ?? []); // the ones she named as missed and not given since
  const w = (v: { when: string; when_hi: string }) => (hi ? v.when_hi : v.when);
  // Her own plans: a tapped day opens the sheet; what's ahead shows in "Coming up"
  const plans = data?.plans ?? [];
  const ahead = day === null ? [] : plans.filter((p) => p.day !== null && p.day >= day);
  const [picked, setPicked] = useState<number | null>(null);
  const setPlans = (p: DayPlan[]) => setData((d) => (d ? { ...d, plans: p } : d));
  const remove = (id: string) => deletePlan(id).then((r) => setPlans(r.plans)).catch(() => {});

  return (
    <View style={s.safe}>
      <Animated.ScrollView onScroll={tabScroll} scrollEventThrottle={16} contentContainerStyle={[s.scroll, { paddingBottom: tabSpace }]}>
        {/* The header: her journey and how far along it she is */}
        <View style={s.bleed}>
          <Hero title={t.title} sub={day !== null ? `${t.day(day)} · ${monthOfLife(day, lang).name}` : undefined} />
        </View>

        {/* This month of the baby's life, day by day: there is always a next month. */}
        {day !== null ? (
          <Animated.View style={[s.card, s.gap12, rise(1)]}>
            <Calendar day={day} vaccineDays={vaccines.map((v) => v.day)} plans={plans} onPick={setPicked} t={t} lang={lang} />
            <View style={s.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Legend swatch={s.swToday} text={t.today} />
              <Legend swatch={s.swVaccine} text={t.vaccineDay} />
              <Legend swatch={s.swPlan} text={t.plansKey} />
              <Legend swatch={s.swGone} text={t.gone} />
            </View>
            <Text style={s.caption}>{t.tapHint}</Text>
          </Animated.View>
        ) : data ? (
          <Animated.View style={[s.card, s.empty, rise(1)]}>
            <Text style={s.emptyTitle}>{t.noDay}</Text>
            <Text style={s.sub}>{t.noDaySub}</Text>
            <PressScale onPress={() => router.navigate('/talk')} style={s.askBtn}>
              <Icon name="mic" size={20} color={c.onRose} />
              <Text style={s.askText}>{t.tell}</Text>
            </PressScale>
          </Animated.View>
        ) : null}

        {/* How she has felt: her daily face on Ghar, as a soft line over two weeks (a log, not a score) */}
        {day !== null && data && (
          <Animated.View style={[s.card, s.gap12, rise(2)]}>
            <View style={s.gap2}>
              <Text style={s.h2}>{t.felt}</Text>
              <Text style={s.caption}>{t.feltSub}</Text>
            </View>
            {data.feelings.length ? <FeltLine feelings={data.feelings} today={day} /> : <Text style={s.sub}>{t.feltEmpty}</Text>}
          </Animated.View>
        )}

        {/* Aage: what comes next */}
        {day !== null && (unmarked || missed.length > 0 || nextVaccine || data?.mood_due_in != null || ahead.length > 0) && (
          <Animated.View style={[s.card, s.gap4, rise(3)]}>
            <Text style={[s.h2, s.headGap]}>{t.ahead}</Text>
            {/* Her own plans, soonest first, each with × to remove */}
            {ahead.map((p) => (
              <Ahead key={p.id} icon="calendar" text={p.title}
                when={[later(p.day! - day, lang), timeOf(p, lang)].filter(Boolean).join(' · ')}
                onRemove={() => remove(p.id)} removeLabel={t.remove(p.title)} />
            ))}
            {/* A visit whose date came and is not marked, and the next real date: both, so neither hides the other */}
            {unmarked && (
              <Ahead icon="shield" text={t.vaccineAsk(w(unmarked))} onPress={() => router.navigate('/baby')} />
            )}
            {missed.length > 0 && (
              <Ahead icon="shield" text={t.vaccineMissed(missed.join(', '))} onPress={() => router.navigate('/baby')} />
            )}
            {nextVaccine && (
              <Ahead icon="shield" text={t.vaccineNext(w(nextVaccine))} when={later(nextVaccine.day - day, lang)} />
            )}
            {data?.mood_due_in != null && <Ahead icon="heart" text={t.moodNext} when={later(data.mood_due_in, lang)} />}
          </Animated.View>
        )}

        {failed && !data && (
          <View style={[s.card, s.empty]}>
            <Text style={s.fail}>{t.loadFail}</Text>
            <PressScale onPress={load} style={s.retryBtn}>
              <Text style={s.retryText}>{t.retry}</Text>
            </PressScale>
          </View>
        )}

        <Animated.View style={[s.after, rise(4)]}>
          <Icon name="heart" size={20} color={c.sage} />
          <Text style={s.afterText}>{t.after}</Text>
        </Animated.View>
      </Animated.ScrollView>
      {picked !== null && day !== null && (
        <PlanSheet day={picked} today={day} plans={plans.filter((p) => p.day === picked)} t={t} lang={lang}
          onSaved={setPlans} onRemove={remove} onClose={() => setPicked(null)} />
      )}
    </View>
  );
}

// The current month of her baby's life as 30 days (five rows of six). Vaccine days carry a dot. The whole grid
// is one label for a screen reader.
// Today and the days ahead open the plan sheet on a tap; past days don't. A sage dot marks vaccines, a rose dot her
// own plans.
function Calendar({ day, vaccineDays, plans, onPick, t, lang }: {
  day: number; vaccineDays: number[]; plans: DayPlan[]; onPick: (n: number) => void; t: Words; lang: Lang;
}) {
  const m = monthOfLife(day, lang);
  const inMonth = (d: number) => d >= m.first && d <= m.last;
  const rows = Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, i) => m.first + r * 6 + i));
  const planned = (n: number) => plans.filter((p) => p.day === n).length;
  const dots = (n: number) => (vaccineDays.includes(n) || planned(n) > 0) && (
    <View style={s.dots}>
      {vaccineDays.includes(n) && <View style={[s.dot, n === day && s.dotOnToday]} />}
      {planned(n) > 0 && <View style={[s.dot, s.planDot, n === day && s.dotOnToday]} />}
    </View>
  );
  return (
    <View style={s.gap12}>
      <View style={s.monthRow}>
        <Text style={s.h2}>{m.name}</Text>
        <Text style={s.caption}>{t.monthDays(m.first, m.last)}</Text>
      </View>
      <View style={s.grid} accessibilityLabel={t.calendar(m.name, day, vaccineDays.filter(inMonth))}>
        {rows.map((row) => (
          <View key={row[0]} style={s.week}>
            {row.map((n) => n < day ? (
              <View key={n} style={[s.cell, s.gone]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={[s.cellText, s.goneText]}>{n}</Text>
                {dots(n)}
              </View>
            ) : (
              <PressScale key={n} onPress={() => onPick(n)} outer={s.fill} style={[s.cellBox, n === day ? s.today : s.ahead]}
                label={t.dayLabel(n, dateOf(day, n, lang), planned(n))}>
                <Text style={[s.cellText, n === day && s.todayText]}>{n}</Text>
                {dots(n)}
              </PressScale>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

// The real date of baby-day n, from today's: "Mon, 21 Dec" / "सोम, 21 दिस॰"
function dateOf(today: number, n: number, lang: Lang) {
  const d = new Date();
  d.setDate(d.getDate() + n - today);
  return d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

// "14:30" → "2:30 pm" / "दोपहर 2:30"
function clock(hm: string, lang: Lang) {
  const [h, m] = hm.split(':').map(Number);
  const h12 = `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
  return lang === 'hi' ? `${h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात'} ${h12}` : `${h12} ${h < 12 ? 'am' : 'pm'}`;
}
// What a plan's badge says about its time
const timeOf = (p: DayPlan, lang: Lang) => (p.time ? clock(p.time, lang) : '');

// Phones: a Modal, over everything (the native tab bar too). Web: inside the screen, so it stays in the laptop's
// phone frame (a Modal there covers the whole browser page); the glass tab bar steps aside while it is open.
function Overlay({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    hideTabBar();
    return showTabBar;
  }, []);
  if (Platform.OS === 'web') return <View style={[StyleSheet.absoluteFill, s.over]}>{children}</View>;
  return <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>{children}</Modal>;
}

// The exact time, optional: a chip that opens the phone's own time picker (iOS a wheel under it, Android its clock
// dialog, the web the browser's time box). × clears it.
function TimeField({ value, onChange, t, lang }: { value: string | null; onChange: (v: string | null) => void; t: Words; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const dark = useScheme() === 'dark';
  const asDate = () => {
    const d = new Date();
    const [h, m] = (value ?? '10:00').split(':').map(Number);
    d.setHours(h, m, 0, 0);
    return d;
  };
  const pick = (d?: Date) => d && onChange(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  const toggle = () => {
    // The wheel and the dropdowns always show a time: it is the one she gets
    if (!open && !value && Platform.OS !== 'android') onChange('10:00');
    setOpen(!open);
  };
  // Web: hour, minute and AM / PM (the browser's own time box follows the computer's clock, often 24-hour)
  const [h, m] = (value ?? '10:00').split(':').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const set = (h12: number, min: number, pm: boolean) => onChange(`${pad((h12 % 12) + (pm ? 12 : 0))}:${pad(min)}`);
  const box = {
    fontFamily: f.semi, fontSize: 17, color: c.ink, background: c.card, colorScheme: dark ? 'dark' : 'light',
    border: `1px solid ${c.border}`, borderRadius: 14, padding: '0 12px', height: 48, outline: 'none', cursor: 'pointer',
  };
  const select = (label: string, val: number, opts: number[], show: (n: number) => string, on: (n: number) => void) =>
    createElement('select', { 'aria-label': label, value: String(val), style: box, onChange: (e: { target: { value: string } }) => on(Number(e.target.value)) },
      opts.map((n) => createElement('option', { key: n, value: String(n) }, show(n))));
  return (
    <View style={s.field}>
      <View style={s.chips}>
        <PressScale onPress={toggle} role="checkbox" checked={!!value} style={[s.chip, s.chipIcon, !!value && s.chipOn]}
          label={value ? clock(value, lang) : t.exact}>
          <Icon name="clock" size={16} color={value ? c.roseD : c.muted} />
          <Text style={[s.chipText, !!value && s.chipTextOn]}>{value ? clock(value, lang) : t.exact}</Text>
        </PressScale>
        {value && (
          <PressScale onPress={() => { onChange(null); setOpen(false); }} label={t.clearTime} style={s.removeBtn}>
            <Icon name="close" size={18} color={c.muted} />
          </PressScale>
        )}
      </View>
      {open && Platform.OS === 'web' && value && (
        <View style={s.timeRow}>
          {select(t.hour, h % 12 || 12, Array.from({ length: 12 }, (_, i) => i + 1), String, (n) => set(n, m, h >= 12))}
          <Text style={s.colon}>:</Text>
          {select(t.minute, m, Array.from({ length: 60 }, (_, i) => i), pad, (n) => set(h % 12 || 12, n, h >= 12))}
          {([false, true] as const).map((pm) => (
            <PressScale key={String(pm)} onPress={() => set(h % 12 || 12, m, pm)} role="checkbox" checked={(h >= 12) === pm}
              style={[s.chip, s.ampm, (h >= 12) === pm && s.chipOn]}>
              <Text style={[s.chipText, (h >= 12) === pm && s.chipTextOn]}>{pm ? 'PM' : 'AM'}</Text>
            </PressScale>
          ))}
        </View>
      )}
      {open && Platform.OS === 'ios' && (
        <DateTimePicker mode="time" display="spinner" value={asDate()} onChange={(_, d) => pick(d)}
          themeVariant={dark ? 'dark' : 'light'} accentColor={c.rose} />
      )}
      {open && Platform.OS === 'android' && (
        <DateTimePicker mode="time" value={asDate()} onChange={(e, d) => { setOpen(false); if (e.type === 'set') pick(d); }} />
      )}
    </View>
  );
}

// The sheet a tapped day opens: what's already on that day (× to remove), then a short form, sliding up as Login's
// sheet does.
function PlanSheet({ day, today, plans, t, lang, onSaved, onRemove, onClose }: {
  day: number; today: number; plans: DayPlan[]; t: Words; lang: Lang;
  onSaved: (p: DayPlan[]) => void; onRemove: (id: string) => void; onClose: () => void;
}) {
  const [title, setTitle] = useState('');

  const [time, setTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const still = useReducedMotion();
  const ready = title.trim().length > 0 && !busy;
  const save = async () => {
    setBusy(true);
    setFailed(false);
    try {
      onSaved((await addPlan(day, title.trim(), time)).plans);
      buzz('tick');
      onClose();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Overlay onClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, !still && mo.fadeIn]}>
        <Pressable style={s.fill} onPress={onClose} accessibilityLabel={t.close} />
      </Animated.View>
      <KeyboardAvoidingView style={s.sheetWrap} behavior="padding" pointerEvents="box-none">
        <Animated.View style={[s.sheet, !still && mo.slideUp]}>
          <SafeAreaView edges={['bottom']}>
            <ScrollView contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled">
              <View style={s.handle} />
              <View style={s.sheetHead}>
                <View style={s.fill}>
                  <Text style={s.sheetTitle} accessibilityRole="header">{t.sheetTitle}</Text>
                  <Text style={s.caption}>{`${t.day(day)} · ${dateOf(today, day, lang)}`}</Text>
                </View>
                <PressScale onPress={onClose} label={t.close} style={s.close}>
                  <Icon name="close" size={20} color={c.muted} />
                </PressScale>
              </View>

              {plans.length > 0 && (
                <View style={s.gap4}>
                  <Text style={s.label}>{t.onDay}</Text>
                  {plans.map((p) => (
                    <Ahead key={p.id} icon="calendar" text={p.title} when={timeOf(p, lang) || undefined}
                      onRemove={() => onRemove(p.id)} removeLabel={t.remove(p.title)} />
                  ))}
                </View>
              )}

              <View style={s.field}>
                <Text style={s.label}>{t.what}</Text>
                <TextInput value={title} onChangeText={setTitle} placeholder={t.whatPh} placeholderTextColor={c.faint}
                  accessibilityLabel={t.what} maxLength={60} returnKeyType="done" onSubmitEditing={() => ready && save()}
                  selectionColor={c.pink3} cursorColor={c.rose} style={[s.input, !title && s.ph]} />
                <View style={s.chips}>
                  {t.ideas.map((x) => (
                    <PressScale key={x} onPress={() => setTitle(x)} role="checkbox" checked={title === x}
                      style={[s.chip, title === x && s.chipOn]}>
                      <Text style={[s.chipText, title === x && s.chipTextOn]}>{x}</Text>
                    </PressScale>
                  ))}
                </View>
              </View>

              <View style={s.field}>
                <Text style={s.label}>{t.when}</Text>
                <TimeField value={time} onChange={setTime} t={t} lang={lang} />
              </View>

              {failed && <Text style={s.fail} accessibilityLiveRegion="polite">{t.saveFail}</Text>}
              <PressScale onPress={save} disabled={!ready} label={t.save} style={[s.cta, !ready && s.ctaOff]}>
                <Text style={s.ctaText}>{t.save}</Text>
              </PressScale>
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Overlay>
  );
}

// The last 14 days left to right (today at the right edge), very low at the bottom, very good at the top. Each day
// she tapped is a dot in that face's colour; a line joins them. Days without a tap stay empty, never guessed.
function FeltLine({ feelings, today }: { feelings: { day: number | null; face: Face }[]; today: number }) {
  const W = 300, H = 120, X0 = 12, Y0 = 100, STEP = (W - 2 * X0) / 13;
  const pts = feelings
    .filter((f) => f.day !== null && today - f.day! <= 13)
    .map((f) => ({ x: X0 + (13 - (today - f.day!)) * STEP, y: Y0 - ((f.face - 1) / 4) * 80, face: f.face }))
    .sort((a, b) => a.x - b.x);
  // A smooth line through her days (each bend eased halfway between two days), and a soft fill under it
  const line = pts.map((p, i) => {
    if (!i) return `M${p.x} ${p.y}`;
    const q = pts[i - 1], mx = (q.x + p.x) / 2;
    return `C${mx} ${q.y} ${mx} ${p.y} ${p.x} ${p.y}`;
  }).join(' ');
  const area = pts.length > 1 ? `${line} L${pts[pts.length - 1].x} ${Y0} L${pts[0].x} ${Y0} Z` : '';
  const end = pts[pts.length - 1];
  return (
    <View style={s.feltRow} accessible accessibilityLabel={pts.map((p) => p.face).join(', ')}>
      {/* The scale runs up the side: very good at the top, okay in the middle, very low at the bottom */}
      <View style={[s.feltScale, { height: H }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <FaceIcon face={5} size={22} />
        <FaceIcon face={3} size={22} />
        <FaceIcon face={1} size={22} />
      </View>
      <Svg style={s.fill} height={H} viewBox={`0 0 ${W} ${H}`}>
        <Defs>
          <LinearGradient id="feltFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.rose} stopOpacity={0.18} />
            <Stop offset="1" stopColor={c.rose} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {[0, 1, 2].map((k) => (
          <Path key={k} d={`M${X0} ${Y0 - k * 40}H${W - X0}`} stroke={c.line} strokeWidth={1} />
        ))}
        {area ? <Path d={area} fill="url(#feltFill)" /> : null}
        {pts.length > 1 && <Path d={line} stroke={c.rose} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
        {end && <Circle cx={end.x} cy={end.y} r={6} fill={c.card} stroke={c.rose} strokeWidth={2.5} />}
      </Svg>
    </View>
  );
}

// One "coming next" line. A line that needs her (an unmarked vaccine visit) takes her to Baby.
function Ahead({ icon, text, when, onPress, onRemove, removeLabel }: {
  icon: IconName; text: string; when?: string; onPress?: () => void; onRemove?: () => void; removeLabel?: string;
}) {
  const body = (
    <>
      <View style={s.aheadIcon}>
        <Icon name={icon} size={20} color={c.tealInk} />
      </View>
      <Text style={[s.rowText, s.fill]}>{text}</Text>
      {when && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{when.charAt(0).toUpperCase() + when.slice(1)}</Text>
        </View>
      )}
      {onPress && <Icon name="chevron" size={20} color={c.muted} />}
      {onRemove && (
        <PressScale onPress={onRemove} label={removeLabel} style={s.removeBtn}>
          <Icon name="close" size={18} color={c.muted} />
        </PressScale>
      )}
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

const s = themed(() => StyleSheet.create({
  feltRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  feltScale: { justifyContent: 'space-between', paddingTop: 10, paddingBottom: 8 },
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 16, gap: 12 },
  bleed: { marginHorizontal: -16 }, // the header runs edge to edge, out past the scroll's side padding
  gap2: { gap: 2 },
  gap4: { gap: 4 },
  gap12: { gap: 12 },
  h2: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink },
  sub: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.muted },
  caption: { fontFamily: f.medium, fontSize: 13, lineHeight: 18, color: c.muted },

  card: { ...cardBox, padding: 16 },

  monthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  grid: { gap: 6 },
  week: { flexDirection: 'row', gap: 6 },
  cellBox: { height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, // a tappable day (its PressScale takes the width)
  cell: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  gone: { backgroundColor: c.blush },
  today: { backgroundColor: c.rose },
  ahead: { backgroundColor: c.bg },
  cellText: { fontFamily: f.medium, fontSize: 14, color: c.muted, fontVariant: ['tabular-nums'] },
  goneText: { color: c.roseD },
  todayText: { color: c.onRose, fontFamily: f.bold },
  dots: { position: 'absolute', bottom: 3, flexDirection: 'row', gap: 3 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: c.sage },
  planDot: { backgroundColor: c.rose },
  dotOnToday: { backgroundColor: c.onRose },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 4 },
  swToday: { backgroundColor: c.rose },
  swGone: { backgroundColor: c.blush, borderWidth: 1, borderColor: c.pink2 },
  swVaccine: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 2, backgroundColor: c.sage },
  swPlan: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 2, backgroundColor: c.rose },
  legendText: { fontFamily: f.regular, fontSize: 13, color: c.muted },

  headGap: { marginBottom: 4 },
  aheadRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  aheadIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.tealL, alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: c.tealL },
  badgeText: { fontFamily: f.semi, fontSize: 13, lineHeight: 17, color: c.tealInk },
  rowText: { fontFamily: f.regular, fontSize: 15, lineHeight: 22, color: c.ink },
  removeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sand },

  // The plan sheet (as Login's)
  backdrop: { backgroundColor: 'rgba(38,30,30,0.25)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '92%',
    shadowColor: c.ink, shadowOpacity: 0.08, shadowRadius: 32, shadowOffset: { width: 0, height: -8 }, elevation: 12,
  },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 16, gap: 16 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, marginTop: 10 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetTitle: { fontFamily: f.bold, fontSize: 20, lineHeight: 26, color: c.ink },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.sand, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 8 },
  label: { fontFamily: f.semi, fontSize: 14, color: c.ink },
  input: {
    fontFamily: f.semi, fontSize: 17, color: c.ink, paddingHorizontal: 14, paddingVertical: 12, minHeight: 52,
    borderWidth: 1, borderColor: c.border, borderRadius: 14, backgroundColor: c.card, ...NO_RING,
  },
  ph: { fontFamily: f.regular },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center',
    backgroundColor: c.sand, borderWidth: 1, borderColor: c.border,
  },
  chipOn: { backgroundColor: c.blush, borderColor: c.rose },
  chipIcon: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  colon: { fontFamily: f.bold, fontSize: 18, color: c.ink },
  ampm: { minHeight: 48, paddingHorizontal: 16 },
  over: { zIndex: 10 },
  chipText: { fontFamily: f.medium, fontSize: 14, color: c.ink },
  chipTextOn: { color: c.roseD, fontFamily: f.semi },
  cta: { minHeight: 54, borderRadius: 999, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { opacity: 0.45 },
  ctaText: { fontFamily: f.semi, fontSize: 17, color: c.onRose },

  empty: { alignItems: 'flex-start', gap: 6, paddingTop: 10 },
  emptyTitle: { fontFamily: f.semi, fontSize: 16, lineHeight: 22, color: c.ink },
  askBtn: {
    minHeight: 48, borderRadius: 14, paddingHorizontal: 18, marginTop: 4, backgroundColor: c.rose,
    flexDirection: 'row', gap: 8, alignItems: 'center',
  },
  askText: { fontFamily: f.bold, fontSize: 16, color: c.onRose },
  fail: { fontFamily: f.medium, fontSize: 15, color: c.redInk },
  retryBtn: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18, backgroundColor: c.blush, justifyContent: 'center' },
  retryText: { fontFamily: f.bold, fontSize: 16, color: c.roseD },

  after: { backgroundColor: c.tealL, borderRadius: 16, padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' },
  afterText: { flex: 1, fontFamily: f.regular, fontSize: 14, lineHeight: 21, color: c.tealInk },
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
  // The plan sheet: the backdrop fades in while the sheet slides up from below (320 ms), as on Login
  fadeIn: { animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: '240ms', animationTimingFunction: CSS_EASE_OUT },
  slideUp: {
    animationName: { from: { transform: [{ translateY: 480 }] }, to: { transform: [{ translateY: 0 }] } },
    animationDuration: '320ms', animationTimingFunction: CSS_EASE_OUT,
  },
}));
