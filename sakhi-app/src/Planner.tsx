// Ghar's food plan: today's seven small meals as sticky notes, made by the server for her food habits and her
// first-run answers (app/meals.py). Small meals every 2-3 hours keep a feeding mother's energy steady. This
// screen writes no food advice of its own: every meal, mark and note comes from the server (CLAUDE.md).
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { plan as loadPlan, setHabits, type Diet, type MealSlot, type Nutrient, type Plan, type Staple } from './api';
import { c, f } from './theme';
import { buzz, Icon, PressScale, Tick, useLang } from './ui';

const T = {
  en: {
    title: "Today's food plan",
    sub: '7 small meals · every 2–3 hours',
    now: 'Now',
    ate: 'Ate it',
    eaten: 'Eaten',
    change: 'Change',
    today: 'Eaten today',
    ask: 'What do you eat?',
    askSub: 'Sakhi will plan your meals around the food you eat at home.',
    diet: { veg: 'Vegetarian', egg: 'Eggs too', nonveg: 'Non-veg' },
    staple: 'Your main food',
    staples: { roti: 'Roti', rice: 'Rice', both: 'Both' },
    save: 'Make my plan',
    offline: "Can't show your plan now. Can't reach the server.",
    retry: 'Try again',
    cancel: 'Cancel',
    tags: { energy: 'Energy', protein: 'Protein', iron: 'Iron', calcium: 'Calcium', vitamins: 'Vitamins' },
  },
  hi: {
    title: 'आज का खाना',
    sub: '7 छोटे खाने · हर 2–3 घंटे',
    now: 'अभी',
    ate: 'खा लिया',
    eaten: 'खा लिया',
    change: 'बदलो',
    today: 'आज खाया',
    ask: 'आप क्या खाती हो?',
    askSub: 'सखी आपके घर के खाने के हिसाब से आपका खाना बनाएगी।',
    diet: { veg: 'शाकाहारी', egg: 'अंडा भी', nonveg: 'माँसाहारी' },
    staple: 'आपका मुख्य खाना',
    staples: { roti: 'रोटी', rice: 'चावल', both: 'दोनों' },
    save: 'मेरा खाना बनाओ',
    offline: 'अभी आपका खाना नहीं दिख रहा। सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
    cancel: 'रद्द करो',
    tags: { energy: 'ताक़त', protein: 'प्रोटीन', iron: 'आयरन', calcium: 'कैल्शियम', vitamins: 'विटामिन' },
  },
};

const PAPER = [c.noteYellow, c.notePeach, c.noteMint, c.noteLilac];
const NUTRIENTS: Nutrient[] = ['energy', 'protein', 'iron', 'calcium', 'vitamins'];
const NOTE_W = 196;
const GAP = 10;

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
  // ponytail: ticks live on this phone for today only, until a meals log (plan/05 `logs`) keeps them.
  const [eaten, setEaten] = useState<Set<string>>(new Set());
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
    return <Habits t={t} start={p.habits} onSave={(d) => { setP(d); setEditing(false); }} onCancel={p.habits ? () => setEditing(false) : undefined} />;

  const toggle = (id: string) => {
    const next = new Set(eaten);
    if (next.has(id)) next.delete(id);
    else {
      next.add(id);
      buzz('tick');
    }
    setEaten(next);
  };

  return (
    <View style={[s.card, s.gap]}>
      <View style={s.rowBetween}>
        <View style={s.fill}>
          <Text style={s.h2}>{t.title}</Text>
          <Text style={s.sub}>{t.sub}</Text>
        </View>
        <PressScale onPress={() => setEditing(true)} style={s.link}>
          <Text style={s.linkText}>{t.change}</Text>
        </PressScale>
      </View>

      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.strip}
        snapToInterval={NOTE_W + GAP} decelerationRate="fast">
        {slots.map((slot, i) => {
          const done = eaten.has(slot.id);
          return (
            <View key={slot.id} style={[s.note, { backgroundColor: PAPER[i % PAPER.length] }, i === current && s.noteNow]}>
              <View style={s.rowBetween}>
                <Text style={s.time}>{hi ? slot.time_hi : slot.time}</Text>
                {i === current && <Text style={s.nowBadge}>{t.now}</Text>}
              </View>
              <Text style={s.noteTitle}>{hi ? slot.title_hi : slot.title}</Text>
              <Text style={s.meal}>{hi ? slot.meal.hi : slot.meal.en}</Text>
              <View style={s.tags}>
                {slot.meal.tags.map((tag) => (
                  <Text key={tag} style={s.tag}>{t.tags[tag]}</Text>
                ))}
              </View>
              <PressScale onPress={() => toggle(slot.id)} role="checkbox" checked={done}
                label={`${hi ? slot.title_hi : slot.title}: ${t.ate}`} style={s.ateRow}>
                <Tick on={done} />
                <Text style={[s.ateText, done && { color: c.tealInk }]}>{done ? t.eaten : t.ate}</Text>
              </PressScale>
            </View>
          );
        })}
      </ScrollView>

      {/* The day's balance: for each nutrient, how many of today's meals that give it she has eaten */}
      <View style={s.gap6}>
        <Text style={s.small}>{t.today}</Text>
        <View style={s.balance}>
          {NUTRIENTS.map((n) => {
            const planned = slots.filter((x) => x.meal.tags.includes(n)).length;
            const got = slots.filter((x) => x.meal.tags.includes(n) && eaten.has(x.id)).length;
            if (!planned) return null;
            return (
              <View key={n} style={s.balanceItem} accessible accessibilityLabel={`${t.tags[n]} ${got} / ${planned}`}>
                <Text style={s.balanceLabel}>{t.tags[n]}</Text>
                <View style={s.bar}>
                  <View style={[s.barFill, { width: `${(got / planned) * 100}%` as `${number}%` }]} />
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
      <PressScale onPress={() => Linking.openURL(p.url)} role="link" style={s.source}>
        <Icon name="shield" size={16} color={c.teal} />
        <Text style={s.sourceText}>{p.source}</Text>
      </PressScale>
    </View>
  );
}

// First time (and "Change"): what she eats. Two taps, then her plan.
function Habits({ t, start, onSave, onCancel }: {
  t: (typeof T)['en']; start: Plan['habits']; onSave: (p: Plan) => void; onCancel?: () => void;
}) {
  const [diet, setDiet] = useState<Diet | null>(start?.diet ?? null);
  const [staple, setStaple] = useState<Staple | null>(start?.staple ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!diet || !staple) return;
    setBusy(true);
    setHabits(diet, staple)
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
      {failed && <Text style={s.fail}>{t.offline}</Text>}
      <PressScale onPress={save} disabled={!diet || !staple || busy} style={[s.btn, (!diet || !staple || busy) && s.off]}>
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
  meal: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.ink, flexGrow: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: {
    fontFamily: f.semi, fontSize: 12, color: c.ink, backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 999,
    paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden',
  },
  ateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  ateText: { fontFamily: f.semi, fontSize: 15, color: c.ink },

  balance: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  balanceItem: { width: '30%', gap: 4 },
  balanceLabel: { fontFamily: f.medium, fontSize: 13, color: c.ink },
  bar: { height: 6, borderRadius: 3, backgroundColor: c.blush, overflow: 'hidden' },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3, backgroundColor: c.teal },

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
