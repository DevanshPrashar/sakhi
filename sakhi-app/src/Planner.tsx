// Ghar's food plan: today's seven small meals as sticky notes, made by the server for her food habits and her
// first-run answers (app/meals.py). Small meals every 2-3 hours keep a feeding mother's energy steady. This
// screen writes no food advice of its own: every meal, mark and note comes from the server (CLAUDE.md).
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { changePlan, plan as loadPlan, setHabits, type Diet, type Meal, type MealSlot, type Meals3, type Nutrient, type Plan, type Staple } from './api';
import { c, f } from './theme';
import Animated, { css } from 'react-native-reanimated';
import { buzz, CSS_EASE_OUT, Icon, PressScale, Rise, Tick, useLang, type Lang } from './ui';

const T = {
  en: {
    title: "Today's food plan",
    sub: '7 small meals · every 2–3 hours · tick what you ate',
    now: 'Now',
    or: 'or',
    ate: 'Ate it',
    change: 'Change',
    habits: 'What I eat',
    today: 'Eaten today',
    ask: 'What do you eat?',
    askSub: 'Sakhi will plan your meals around the food you eat at home.',
    diet: { veg: 'Vegetarian', egg: 'Eggs too', nonveg: 'Non-veg' },
    staple: 'Your main food',
    staples: { roti: 'Roti', rice: 'Rice', both: 'Both' },
    when: 'When do you usually eat?',
    whenSub: 'Sakhi will remind you 30 minutes before each meal.',
    meals3: { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' },
    save: 'Make my plan',
    offline: "Can't show your plan now. Can't reach the server.",
    retry: 'Try again',
    cancel: 'Cancel',
    tags: { energy: 'Energy', protein: 'Protein', iron: 'Iron', calcium: 'Calcium', vitamins: 'Vitamins' },
  },
  hi: {
    title: 'आज का खाना',
    sub: '7 छोटे खाने · हर 2–3 घंटे · जो खाया उस पर टिक करो',
    now: 'अभी',
    or: 'या',
    ate: 'खा लिया',
    change: 'बदलो',
    habits: 'मैं क्या खाती हूँ',
    today: 'आज खाया',
    ask: 'आप क्या खाती हो?',
    askSub: 'सखी आपके घर के खाने के हिसाब से आपका खाना बनाएगी।',
    diet: { veg: 'शाकाहारी', egg: 'अंडा भी', nonveg: 'माँसाहारी' },
    staple: 'आपका मुख्य खाना',
    staples: { roti: 'रोटी', rice: 'चावल', both: 'दोनों' },
    when: 'आप आमतौर पर कब खाती हो?',
    whenSub: 'हर खाने से 30 मिनट पहले सखी आपको याद दिलाएगी।',
    meals3: { breakfast: 'नाश्ता', lunch: 'दोपहर का खाना', dinner: 'रात का खाना' },
    save: 'मेरा खाना बनाओ',
    offline: 'अभी आपका खाना नहीं दिख रहा। सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
    cancel: 'रद्द करो',
    tags: { energy: 'ताक़त', protein: 'प्रोटीन', iron: 'आयरन', calcium: 'कैल्शियम', vitamins: 'विटामिन' },
  },
};

const PAPER = [c.noteYellow, c.notePeach, c.noteMint, c.noteLilac];
const NUTRIENTS: Nutrient[] = ['energy', 'protein', 'iron', 'calcium', 'vitamins'];
const NOTE_W = 216;
const GAP = 10;

// A reminder 30 minutes before each meal, every day, on the phone itself (no server push). The night snack goes
// with night feeds, not a clock, so it has none. The text says only which meal and when: the choices change
// daily, a repeating reminder can't. Rescheduled only when her times or the language change. Not on the web.
const REMIND = { title: { en: (m: MealSlot) => `${m.title} at ${m.time}`, hi: (m: MealSlot) => `${m.title_hi}, ${m.time_hi}` },
  body: { en: 'In 30 minutes. Open Sakhi to see what to eat.', hi: '30 मिनट में। क्या खाना है, सखी में देखो।' } };
if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
let reminded = '';
async function remind(slots: MealSlot[], lang: Lang) {
  const key = lang + slots.map((m) => m.hour).join();
  if (Platform.OS === 'web') return;
  if (!(await Notifications.requestPermissionsAsync()).granted) return; // asks once; after that it returns her answer
  if (key === reminded) return;
  reminded = key;
  await schedule(slots, lang);
}

async function schedule(slots: MealSlot[], lang: Lang) {
  await Notifications.setNotificationChannelAsync('meals', {
    name: lang === 'hi' ? 'खाने की याद' : 'Meal reminders', importance: AndroidImportance.HIGH,
  });
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const m of slots.filter((x) => x.id !== 'night')) {
    const at = m.hour * 60 - 30;
    await Notifications.scheduleNotificationAsync({
      content: { title: REMIND.title[lang](m), body: REMIND.body[lang] },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: Math.floor(at / 60), minute: at % 60, channelId: 'meals' },
    });
  }
}

// The meal she is in now: the last one whose hour has come (before 6 am it is still the night snack).
function nowIndex(slots: MealSlot[], hour: number) {
  let i = slots.length - 1;
  slots.forEach((s, k) => {
    if (hour >= s.hour) i = k;
  });
  return hour < slots[0]?.hour ? slots.length - 1 : i;
}

export default function Planner() {
  const lang = useLang();
  const t = T[lang];
  const hi = lang === 'hi';
  const [p, setP] = useState<Plan | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  // Which choice she ate, per meal. ponytail: on this phone for today only, until a meals log (plan/05 `logs`)
  // keeps them; a tick on a choice that "Change" swaps away is dropped with it.
  const [eaten, setEaten] = useState<Record<string, string>>({});
  const strip = useRef<ScrollViewInstance>(null);

  const load = useCallback(() => {
    loadPlan()
      .then((d) => {
        setP(d);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useFocusEffect(load); // every time Ghar opens: a new day may have a new plan
  useEffect(() => {
    if (p?.habits) remind(p.slots, lang).catch(() => {});
  }, [p, lang]);

  const slots = p?.slots ?? [];
  const current = slots.length ? nowIndex(slots, new Date().getHours()) : -1;
  useEffect(() => {
    if (current > 0) strip.current?.scrollTo({ x: current * (NOTE_W + GAP), animated: false });
  }, [current, slots.length]);

  if (failed && !p)
    return (
      <View style={[s.card, s.gap]}>
        <Text style={s.fail}>{t.offline}</Text>
        <PressScale onPress={load} style={[s.btn, s.btnSoft]}>
          <Text style={[s.btnText, { color: c.roseD }]}>{t.retry}</Text>
        </PressScale>
      </View>
    );
  if (!p) return null;
  if (!p.habits || editing)
    return <Habits t={t} hi={hi} choices={p.times} start={p.habits} onSave={(d) => { setP(d); setEditing(false); }} onCancel={p.habits ? () => setEditing(false) : undefined} />;

  const toggle = (slot: string, meal: string) => {
    const next = { ...eaten };
    if (next[slot] === meal) delete next[slot];
    else {
      next[slot] = meal;
      buzz('tick');
    }
    setEaten(next);
  };
  const ate = (slot: MealSlot) => slot.options.find((o) => o.id === eaten[slot.id]);
  // The marks a meal shows: what she ate, or else what every choice gives (true whichever she picks).
  const marks = (slot: MealSlot) =>
    ate(slot)?.tags ?? NUTRIENTS.filter((n) => slot.options.every((o: Meal) => o.tags.includes(n)));
  const change = () => {
    setChanging(true);
    changePlan()
      .then((d) => {
        setP(d);
        buzz('step');
      })
      .catch(() => setFailed(true))
      .finally(() => setChanging(false));
  };

  return (
    <View style={[s.card, s.gap]}>
      <View style={s.rowBetween}>
        <View style={s.fill}>
          <Text style={s.h2}>{t.title}</Text>
          <Text style={s.sub}>{t.sub}</Text>
        </View>
        <PressScale onPress={change} disabled={changing} style={[s.link, changing && s.off]}>
          <Text style={s.linkText}>{t.change}</Text>
        </PressScale>
      </View>

      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.strip}
        snapToInterval={NOTE_W + GAP} decelerationRate="fast">
        {slots.map((slot, i) => {
          // Keyed by its choices: "Change" brings new notes, and each one deals in from the right again.
          return (
            <Rise key={slot.id + slot.options.map((o) => o.id).join()} i={Math.abs(i - Math.max(current, 0))} from="right"
              style={[s.note, { backgroundColor: PAPER[i % PAPER.length] }, i === current && s.noteNow]}>
              <View style={s.rowBetween}>
                <Text style={s.time}>{hi ? slot.time_hi : slot.time}</Text>
                {i === current && <Text style={s.nowBadge}>{t.now}</Text>}
              </View>
              <Text style={s.noteTitle}>{hi ? slot.title_hi : slot.title}</Text>
              <View style={s.fill}>
                {slot.options.map((o, j) => {
                  const done = eaten[slot.id] === o.id;
                  return (
                    <View key={o.id}>
                      {j > 0 && <Text style={s.or}>{t.or}</Text>}
                      <PressScale onPress={() => toggle(slot.id, o.id)} role="checkbox" checked={done}
                        label={`${hi ? o.hi : o.en}: ${t.ate}`} style={s.choiceRow}>
                        <Tick on={done} />
                        <Text style={[s.meal, done && { color: c.tealInk }]}>{hi ? o.hi : o.en}</Text>
                      </PressScale>
                    </View>
                  );
                })}
              </View>
              <View style={s.tags}>
                {marks(slot).map((tag) => (
                  <Text key={tag} style={s.tag}>{t.tags[tag]}</Text>
                ))}
              </View>
            </Rise>
          );
        })}
      </ScrollView>

      {/* The day's balance: for each nutrient, how many of today's meals that give it she has eaten */}
      <View style={s.gap6}>
        <Text style={s.small}>{t.today}</Text>
        <View style={s.balance}>
          {NUTRIENTS.map((n) => {
            const planned = slots.filter((x) => marks(x).includes(n)).length;
            const got = slots.filter((x) => ate(x)?.tags.includes(n)).length;
            if (!planned) return null;
            return (
              <View key={n} style={s.balanceItem} accessible accessibilityLabel={`${t.tags[n]} ${got} / ${planned}`}>
                <Text style={s.balanceLabel}>{t.tags[n]}</Text>
                <View style={s.bar}>
                  <Animated.View style={[mo.barFill, { width: `${(got / planned) * 100}%` as `${number}%` }]} />
                </View>
              </View>
            );
          })}
        </View>
      </View>

      {p.notes.map((n) => (
        <View key={n.en} style={s.noteLine}>
          <Icon name="heart" size={16} color={c.roseD} />
          <Text style={s.noteLineText}>{hi ? n.hi : n.en}</Text>
        </View>
      ))}
      <View style={[s.rowBetween, s.wrap]}>
        <PressScale onPress={() => Linking.openURL(p.url)} role="link" style={s.source}>
          <Icon name="shield" size={16} color={c.teal} />
          <Text style={s.sourceText}>{p.source}</Text>
        </PressScale>
        <PressScale onPress={() => setEditing(true)} style={s.link}>
          <Text style={s.linkText}>{t.habits}</Text>
        </PressScale>
      </View>
    </View>
  );
}

// First time (and "What I eat"): what she eats. Two taps, then her plan.
function Habits({ t, hi, choices, start, onSave, onCancel }: {
  t: (typeof T)['en']; hi: boolean; choices: Plan['times']; start: Plan['habits']; onSave: (p: Plan) => void; onCancel?: () => void;
}) {
  const [times, setTimes] = useState<Partial<Record<Meals3, number>>>(start?.times ?? {});
  const timed = (['breakfast', 'lunch', 'dinner'] as const).every((k) => times[k] !== undefined);
  const [diet, setDiet] = useState<Diet | null>(start?.diet ?? null);
  const [staple, setStaple] = useState<Staple | null>(start?.staple ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!diet || !staple || !timed) return;
    setBusy(true);
    setHabits(diet, staple, times as Record<Meals3, number>)
      .then(onSave)
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };
  return (
    <View style={[s.card, s.gap]}>
      <View>
        <Text style={s.h2}>{t.ask}</Text>
        <Text style={s.sub}>{t.askSub}</Text>
      </View>
      <View style={s.choices}>
        {(['veg', 'egg', 'nonveg'] as const).map((d) => (
          <PressScale key={d} onPress={() => setDiet(d)} role="checkbox" checked={diet === d}
            style={[s.choice, diet === d && s.choiceOn]}>
            <Text style={[s.choiceText, diet === d && s.choiceTextOn]}>{t.diet[d]}</Text>
          </PressScale>
        ))}
      </View>
      <Text style={s.small}>{t.staple}</Text>
      <View style={s.choices}>
        {(['roti', 'rice', 'both'] as const).map((x) => (
          <PressScale key={x} onPress={() => setStaple(x)} role="checkbox" checked={staple === x}
            style={[s.choice, staple === x && s.choiceOn]}>
            <Text style={[s.choiceText, staple === x && s.choiceTextOn]}>{t.staples[x]}</Text>
          </PressScale>
        ))}
      </View>
      <View>
        <Text style={s.h2}>{t.when}</Text>
        <Text style={s.sub}>{t.whenSub}</Text>
      </View>
      {(['breakfast', 'lunch', 'dinner'] as const).map((k) => (
        <View key={k} style={s.gap6}>
          <Text style={s.small}>{t.meals3[k]}</Text>
          <View style={s.choices}>
            {choices[k].map((c2) => (
              <PressScale key={c2.h} onPress={() => setTimes({ ...times, [k]: c2.h })} role="checkbox"
                checked={times[k] === c2.h} label={`${t.meals3[k]}: ${hi ? c2.hi : c2.en}`}
                style={[s.choice, times[k] === c2.h && s.choiceOn]}>
                <Text style={[s.choiceText, times[k] === c2.h && s.choiceTextOn]}>{hi ? c2.hi : c2.en}</Text>
              </PressScale>
            ))}
          </View>
        </View>
      ))}
      {failed && <Text style={s.fail}>{t.offline}</Text>}
      <PressScale onPress={save} disabled={!diet || !staple || !timed || busy}
        style={[s.btn, (!diet || !staple || !timed || busy) && s.off]}>
        <Text style={s.btnText}>{t.save}</Text>
      </PressScale>
      {onCancel && (
        <PressScale onPress={onCancel} style={s.link}>
          <Text style={s.linkText}>{t.cancel}</Text>
        </PressScale>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: c.card, borderRadius: 16, padding: 16,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  fill: { flex: 1 },
  wrap: { flexWrap: 'wrap' },
  gap: { gap: 12 },
  gap6: { gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  h2: { fontFamily: f.bold, fontSize: 18, color: c.ink },
  sub: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  small: { fontFamily: f.semi, fontSize: 14, color: c.muted },
  link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4, alignSelf: 'flex-start' },
  linkText: { fontFamily: f.semi, fontSize: 15, color: c.roseD, textDecorationLine: 'underline' },

  strip: { gap: GAP, paddingRight: 16 },
  // A sticky note: paper colour, square-ish, no shadow (the card around it has the depth).
  note: { width: NOTE_W, borderRadius: 12, padding: 12, gap: 6, borderWidth: 2, borderColor: 'transparent' },
  noteNow: { borderColor: c.rose },
  time: { fontFamily: f.semi, fontSize: 13, color: c.muted },
  nowBadge: {
    fontFamily: f.bold, fontSize: 12, color: '#FFFFFF', backgroundColor: c.rose, borderRadius: 999,
    paddingHorizontal: 8, paddingVertical: 1, overflow: 'hidden',
  },
  noteTitle: { fontFamily: f.bold, fontSize: 16, color: c.ink },
  meal: { flex: 1, fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.ink },
  choiceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  or: { fontFamily: f.semi, fontSize: 12, color: c.muted, marginLeft: 36 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: {
    fontFamily: f.semi, fontSize: 12, color: c.ink, backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 999,
    paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden',
  },

  balance: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  balanceItem: { width: '30%', gap: 4 },
  balanceLabel: { fontFamily: f.medium, fontSize: 13, color: c.ink },
  bar: { height: 6, borderRadius: 3, backgroundColor: c.blush, overflow: 'hidden' },

  noteLine: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  noteLineText: { flex: 1, fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.ink },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
  sourceText: { fontFamily: f.bold, fontSize: 13, color: c.tealInk },

  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, borderRadius: 24, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: c.blush },
  choiceOn: { backgroundColor: c.rose },
  choiceText: { fontFamily: f.semi, fontSize: 16, color: c.roseD },
  choiceTextOn: { color: '#FFFFFF' },
  btn: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.rose },
  btnSoft: { backgroundColor: c.blush },
  btnText: { fontFamily: f.bold, fontSize: 16, color: '#FFFFFF' },
  off: { opacity: 0.5 },
  fail: { fontFamily: f.medium, fontSize: 15, color: c.redInk },
});

// Absolute and childless, so animating its width re-lays-out nothing else: it fills over 450 ms as she ticks.
const mo = css.create({
  barFill: {
    position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3, backgroundColor: c.teal,
    transitionProperty: 'width', transitionDuration: '450ms', transitionTimingFunction: CSS_EASE_OUT,
  },
});
