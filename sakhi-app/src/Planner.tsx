// The Nutrition tab's food plan: today's seven small meals as a timeline, made by the server for her food habits and
// her first-run answers (app/meals.py). Small meals every 2-3 hours keep a feeding mother's energy steady. This
// screen writes no food advice of its own: every meal, mark and note comes from the server (CLAUDE.md).
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { changePlan, forgetPref, plan as loadPlan, setHabits, type PrefKind, type Diet, type Meal, type MealSlot, type Meals3, type Nutrient, type OwnItem, type PantryGroup, type PantryItem, type Plan, type Staple } from './api';
import { KITCHEN_ART } from './art';
import { ateMeal, nowIndex, setPlanData, shownMeal, useDayDone, usePicked, usePlanData } from './food';
import Animated, { ReduceMotion, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { c, cardBox, f, ring, themed } from './theme';
import { buzz, Celebrate, EASE_OUT, Icon, NO_RING, PressScale, Rise, setEaten, Tick, useEaten, useLang, type Lang } from './ui';

const T = {
  en: {
    title: "Today's food plan",
    sub: '7 small meals · every 2–3 hours',
    ringSaid: (n: string, got: number, of: number) => `${n}: ${got} of today's ${of} meals with it eaten`,
    now: 'Now',
    ateSoFar: (n: number) => (n === 1 ? 'Ate your meal so far? Tick it' : `Ate your ${n} meals so far? Tick them all`),
    or: 'or',
    tipsTitle: 'Kitchen & recovery tips',
    remembers: 'What Sakhi remembers',
    remembersSub: 'From what you told Sakhi. Tap × to take anything away.',
    prefKind: { no_egg_days: 'No eggs', no_meat_days: 'No meat', fast_days: 'Fast', avoid: "Doesn't eat", allergies: 'Allergic to', likes: 'Likes', has: 'Has at home' },
    days: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' },
    forget: (x: string) => `Forget: ${x}`,
    doneTitle: (n: number) => `Well done! You ate all ${n} meals today.`,
    doneSub: (names: string[]) => `${list(names.map((n, i) => (i ? n.toLowerCase() : n)), 'and')}: all covered.`,
    from: 'From',
    showAll: 'Show all tips & your kitchen',
    ate: 'Ate it',
    change: 'Change',
    habits: 'What I eat',
    kitchen: 'Made from your kitchen: ',
    editKitchen: 'Change kitchen',
    addKitchen: "Add what's in your kitchen",
    addKitchenSub: 'Then your meals use only food you have at home.',
    pantryAsk: "What's in your kitchen?",
    pantrySub: 'Tap what you have at home. Sakhi makes your meals from these.',
    pantryCount: (n: number) => (n ? `${n} ticked` : 'Nothing ticked yet: your plan will use every food'),
    addOwn: 'Add',
    addOwnPh: 'Type a food you have',
    addOwnLabel: (g: string) => `Add your own food to ${g}`,
    removeOwn: (x: string) => `Remove ${x}`,
    open: 'what it gives, and the recipe',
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
    sub: '7 छोटे खाने · हर 2–3 घंटे',
    ringSaid: (n: string, got: number, of: number) => `${n}: आज के ${of} खानों में से ${got} खाए`,
    ateSoFar: (n: number) => (n === 1 ? 'अब तक का खाना खा लिया? निशान लगाओ' : `अब तक के ${n} खाने खा लिए? सब पर निशान लगाओ`),
    now: 'अभी',
    or: 'या',
    tipsTitle: 'रसोई और सेहत की बातें',
    remembers: 'सखी को याद है',
    remembersSub: 'जो आपने सखी को बताया। कुछ हटाना हो तो × दबाइए।',
    prefKind: { no_egg_days: 'अंडा नहीं', no_meat_days: 'मांस नहीं', fast_days: 'व्रत', avoid: 'नहीं खातीं', allergies: 'एलर्जी', likes: 'पसंद', has: 'घर में है' },
    days: { mon: 'सोम', tue: 'मंगल', wed: 'बुध', thu: 'गुरु', fri: 'शुक्र', sat: 'शनि', sun: 'रवि' },
    forget: (x: string) => `भूल जाओ: ${x}`,
    doneTitle: (n: number) => `शाबाश! आज आपने सभी ${n} खाने खा लिए।`,
    doneSub: (names: string[]) => `${list(names, 'और')}: सब पूरे हुए।`,
    from: 'स्रोत',
    showAll: 'सारी बातें और अपनी रसोई देखो',
    ate: 'खा लिया',
    change: 'बदलो',
    habits: 'मैं क्या खाती हूँ',
    kitchen: 'आपकी रसोई से बना: ',
    editKitchen: 'रसोई बदलो',
    addKitchen: 'रसोई में क्या है, बताओ',
    addKitchenSub: 'फिर आपका खाना सिर्फ़ घर में रखी चीज़ों से बनेगा।',
    pantryAsk: 'आपकी रसोई में क्या है?',
    pantrySub: 'घर में जो है, उस पर टैप करो। सखी इन्हीं से आपका खाना बनाएगी।',
    pantryCount: (n: number) => (n ? `${n} चुनी हैं` : 'अभी कुछ नहीं चुना: आपके खाने में हर चीज़ होगी'),
    addOwn: 'जोड़ो',
    addOwnPh: 'घर में रखी कोई चीज़ लिखो',
    addOwnLabel: (g: string) => `${g} में अपनी चीज़ जोड़ो`,
    removeOwn: (x: string) => `${x} हटाओ`,
    open: 'इससे क्या मिलता है, और बनाने का तरीका',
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

const DIETS: Diet[] = ['veg', 'egg', 'nonveg']; // each eats what the ones before it eat
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
// "a, b and c" / "a, b और c"
const list = (xs: string[], and: string) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`);
const NUTRIENTS: Nutrient[] = ['energy', 'protein', 'iron', 'calcium', 'vitamins'];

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

export default function Planner() {
  const lang = useLang();
  const t = T[lang];
  const hi = lang === 'hi';
  const p = usePlanData();
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  const eaten = useEaten(); // what she ate, per meal time (shared with a meal's own page)
  const picked = usePicked(); // which of the two choices each meal time shows ("Swap" on the meal's page)
  const [tipsOpen, setTipsOpen] = useState(false);
  const dayDone = useDayDone(); // petals: only when she ticks the last meal of the day (here or on its page)

  const load = useCallback(() => {
    loadPlan()
      .then((d) => {
        setPlanData(d);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useFocusEffect(load); // every time the tab opens: a new day may have a new plan
  useEffect(() => {
    if (p?.habits) remind(p.slots, lang).catch(() => {});
  }, [p, lang]);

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
    return <Habits t={t} hi={hi} choices={p.times} pantry={p.pantry} start={p.habits} onSave={(d) => { setPlanData(d); setEditing(false); }} onCancel={p.habits ? () => setEditing(false) : undefined} />;

  const slots = p.slots;
  const current = slots.length ? nowIndex(slots, new Date().getHours()) : -1;
  // One tap for the day so far (9 Dec): the meal times whose hour has come and aren't ticked, each with the choice
  // it shows. No wrap past midnight: before the first meal time nothing has come yet today.
  const hour = new Date().getHours();
  const pastOpen = slots.filter((x) => hour >= x.hour && !x.options.some((o) => o.id === eaten[x.id]));
  const tickSoFar = () => {
    let next = eaten;
    for (const x of pastOpen) {
      const meal = shownMeal(x, picked, next).id;
      setEaten(x.id, meal);
      ateMeal(x.id, meal, next);
      next = { ...next, [x.id]: meal };
    }
    buzz('tick');
  };
  const toggle = (slot: string, meal: string) => {
    if (eaten[slot] === meal) return setEaten(slot, null);
    setEaten(slot, meal);
    buzz('tick');
    ateMeal(slot, meal, eaten);
  };
  const openMeal = (meal: Meal) => router.push({ pathname: '/meal', params: { id: meal.id } });
  const change = () => {
    setChanging(true);
    changePlan()
      .then((d) => {
        setPlanData(d);
        buzz('step');
      })
      .catch(() => setFailed(true))
      .finally(() => setChanging(false));
  };
  const note = (n: { en: string; hi: string }) => (hi ? n.hi : n.en);
  // "No eggs · Tue, Thu", "Doesn't eat · karela": one chip per day rule and per food
  const prefs = p.prefs ?? {};
  const remembered: { kind: PrefKind; item: string; label: string }[] = [
    ...(['no_egg_days', 'no_meat_days', 'fast_days'] as const).flatMap((k) =>
      (prefs[k] ?? []).map((d) => ({ kind: k, item: d, label: `${t.prefKind[k]} · ${t.days[d]}` }))),
    ...(['avoid', 'allergies', 'likes', 'has'] as const).flatMap((k) =>
      (prefs[k] ?? []).map((x) => ({ kind: k, item: x.en, label: `${t.prefKind[k]} · ${hi ? x.hi : x.en}` }))),
  ];
  // Every meal time ticked. No calories or grams of what she ate: our meals have no sourced amounts (CLAUDE.md).
  const allDone = slots.length > 0 && slots.every((x) => x.options.some((o) => o.id === eaten[x.id]));
  const covered = NUTRIENTS.filter((n) => slots.some((x) => shownMeal(x, picked, eaten).tags.includes(n)));
  const when = (x: MealSlot) => (x.id === 'night' ? (hi ? x.title_hi : x.title) : `${hi ? x.time_hi : x.time} · ${hi ? x.title_hi : x.title}`);

  return (
    <View style={s.section}>
      {/* The header: the plan, and "Change" for new choices all day */}
      <Rise i={0} style={s.head}>
        <View style={s.fill}>
          <Text style={s.title} accessibilityRole="header">{t.title}</Text>
          <Text style={s.sub}>{t.sub}</Text>
        </View>
        <PressScale onPress={change} disabled={changing} style={[s.link, changing && s.off]}>
          <Text style={s.changeText}>{t.change}</Text>
        </PressScale>
      </Rise>

      {/* The day's balance: for each nutrient, the share of today's meals that give it that she has eaten */}
      <Rise i={1} style={s.card}>
        <View style={s.rings}>
          {NUTRIENTS.map((n) => {
            const planned = slots.filter((x) => shownMeal(x, picked, eaten).tags.includes(n)).length;
            const got = slots.filter((x) => x.options.find((o) => o.id === eaten[x.id])?.tags.includes(n)).length;
            if (!planned) return null;
            return <Ring key={n} label={t.tags[n]} got={got} of={planned} color={RING[n]} said={t.ringSaid(t.tags[n], got, planned)} />;
          })}
        </View>
        {/* For a breastfeeding mother: what she needs a day, from ICMR-NIN, sent by the server (never what she ate) */}
        {p.need && (
          <View style={s.need}>
            <Text style={s.needText}>{note(p.need)}</Text>
            <View style={s.doneFrom}>
              <Text style={s.small}>{t.from}</Text>
              {p.need.source.map((x) => (
                <PressScale key={x.name} onPress={() => Linking.openURL(x.url)} role="link" style={s.doneLink}>
                  <Text style={s.needLinkText}>{x.name}</Text>
                </PressScale>
              ))}
            </View>
          </View>
        )}
      </Rise>

      {/* Meals whose time has passed and aren't ticked: one tap for all of them, not one by one */}
      {pastOpen.length > 0 && (
        <Rise i={1}>
          <PressScale onPress={tickSoFar} style={s.soFar}>
            <Icon name="check" size={18} color={c.tealInk} />
            <Text style={s.soFarText}>{t.ateSoFar(pastOpen.length)}</Text>
          </PressScale>
        </Rise>
      )}

      {/* All of today's meals eaten: a well-done card (and petals when the last one is ticked); for a breastfeeding
          mother, what she needs a day, from ICMR-NIN, sent by the server */}
      {allDone && (
        <Rise i={2} style={[s.card, s.done]}>
          <View style={s.doneHead}>
            <Tick on size={22} color={c.sage} />
            <Text style={[s.doneTitle, s.fill]} accessibilityRole="header" accessibilityLiveRegion="polite">{t.doneTitle(slots.length)}</Text>
          </View>
          <Text style={s.doneText}>{t.doneSub(covered.map((n) => t.tags[n]))}</Text>
          <Celebrate play={dayDone} />
        </Rise>
      )}

      {/* The day as a line: a dot per meal time (eaten: a sage tick; now: a rose ring), the meal of this hour open */}
      <Rise i={2} style={s.timeline}>
        {slots.map((x, i) => {
          const meal = shownMeal(x, picked, eaten);
          const done = eaten[x.id] === meal.id;
          const now = i === current;
          const last = i === slots.length - 1;
          return (
            <View key={x.id} style={s.step}>
              <View style={s.rail}>
                <View style={[s.node, done ? s.nodeDone : now ? s.nodeNow : s.nodeNext]}>
                  {done && <Icon name="check" size={12} color={c.onRose} />}
                </View>
                {!last && <View style={[s.line, done && s.lineDone]} />}
              </View>
              {now ? (
                <PressScale onPress={() => openMeal(meal)} role="link" label={`${when(x)}: ${hi ? meal.name_hi : meal.name}`}
                  outer={s.fill} style={s.nowCard}>
                  <View style={s.rowBetween}>
                    <Text style={[s.when, s.fill]}>{when(x)}</Text>
                    <Text style={s.nowBadge}>{t.now}</Text>
                  </View>
                  <View style={s.nowBody}>
                    <View style={[s.fill, s.gap6]}>
                      <Text style={s.nowName}>{hi ? meal.name_hi : meal.name}</Text>
                      <Text style={s.portion}>{hi ? meal.hi : meal.en}</Text>
                    </View>
                    <PressScale onPress={() => toggle(x.id, meal.id)} role="checkbox" checked={done}
                      label={`${hi ? meal.name_hi : meal.name}: ${t.ate}`} style={s.tickBtn}>
                      <Tick on={done} size={14} color={c.sage} />
                    </PressScale>
                  </View>
                  <View style={s.tags}>
                    {meal.tags.map((tag) => (
                      <Text key={tag} style={s.tag}>{t.tags[tag]}</Text>
                    ))}
                  </View>
                </PressScale>
              ) : (
                <PressScale onPress={() => openMeal(meal)} role="link" label={`${when(x)}: ${hi ? meal.name_hi : meal.name}`}
                  outer={s.fill} style={s.stepBody}>
                  <Text style={s.when}>{when(x)}</Text>
                  <Text style={s.mealName}>{hi ? meal.name_hi : meal.name}</Text>
                </PressScale>
              )}
            </View>
          );
        })}
      </Rise>

      {/* No kitchen yet: the way to add it stays in sight */}
      {p.kitchen.length === 0 && (
        <Rise i={3} style={s.gap6}>
          <PressScale onPress={() => setEditing(true)} style={[s.btn, s.btnSoft, s.btnRow]}>
            <Icon name="plus" size={20} color={c.roseD} />
            <Text style={[s.btnText, { color: c.roseD }]}>{t.addKitchen}</Text>
          </PressScale>
          <Text style={s.sub}>{t.addKitchenSub}</Text>
        </Rise>
      )}

      {/* Kitchen and recovery tips: the first tip, the rest (and her kitchen) one tap away */}
      <Rise i={4} style={s.tips}>
        <PressScale onPress={() => setTipsOpen(!tipsOpen)} role="switch" checked={tipsOpen} style={s.tipsHead}>
          <Text style={[s.cardTitle, s.fill]}>{t.tipsTitle}</Text>
          <View style={tipsOpen && s.flip}>
            <Icon name="chevron" size={20} color={c.muted} />
          </View>
        </PressScale>
        {(tipsOpen ? p.notes : p.notes.slice(0, 1)).map((n) => (
          <View key={n.en} style={s.noteLine}>
            <Icon name="heart" size={16} color={c.roseD} />
            <Text style={s.noteLineText}>{note(n)}</Text>
          </View>
        ))}
        {tipsOpen && p.kitchen.length > 0 && (
          <View style={s.gap6}>
            <Text style={s.noteLineText}>
              <Text style={s.kitchenLead}>{t.kitchen}</Text>
              {p.kitchen.map((k) => (hi ? k.hi : k.en)).join(', ')}
            </Text>
            <PressScale onPress={() => setEditing(true)} style={s.link}>
              <Text style={s.linkText}>{t.editKitchen}</Text>
            </PressScale>
          </View>
        )}
        {!tipsOpen && (
          <PressScale onPress={() => setTipsOpen(true)} style={s.link}>
            <Text style={s.linkText}>{t.showAll}</Text>
          </PressScale>
        )}
      </Rise>

      {/* What she told Sakhi about her food, in Talk: kept, used by the plan and the answers, and hers to take away */}
      {remembered.length > 0 && (
        <Rise i={5} style={[s.card, s.gap6]}>
          <Text style={s.cardTitle}>{t.remembers}</Text>
          <Text style={s.sub}>{t.remembersSub}</Text>
          <View style={s.memChips}>
            {remembered.map((x) => (
              <PressScale key={`${x.kind}:${x.item}`} label={t.forget(x.label)}
                onPress={() => forgetPref(x.kind, x.item).then(setPlanData).catch(() => setFailed(true))} style={s.memChip}>
                <Text style={s.memText}>{x.label}</Text>
                <Icon name="close" size={14} color={c.muted} />
              </PressScale>
            ))}
          </View>
        </Rise>
      )}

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

// One nutrient's ring: the share of today's meals that give it that she has eaten, as a percentage in the ring's
// colour. Fills clockwise over 600 ms as she ticks.
const RING: Record<Nutrient, string> = ring;
const RING_R = 23;
const RING_LEN = 2 * Math.PI * RING_R;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
function Ring({ label, got, of, color, said }: { label: string; got: number; of: number; color: string; said: string }) {
  const filled = useSharedValue(0);
  useEffect(() => {
    filled.set(withTiming(of ? got / of : 0, { duration: 600, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [filled, got, of]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: RING_LEN * (1 - filled.get()) }));
  return (
    <View style={s.ring} accessible accessibilityLabel={said}>
      <View>
        <Svg width={52} height={52} viewBox="0 0 52 52">
          <Circle cx={26} cy={26} r={RING_R} fill="none" stroke={c.sand} strokeWidth={5} />
          <AnimatedCircle cx={26} cy={26} r={RING_R} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round"
            strokeDasharray={`${RING_LEN} ${RING_LEN}`} animatedProps={arc} transform="rotate(-90 26 26)" />
        </Svg>
        <View style={s.ringCenter}>
          {/* Nothing ticked yet: a dash, not a row of 0% (she likely ate and just hasn't ticked) */}
          <Text style={[s.ringNum, { color: got ? color : c.faint }]}>{got ? `${Math.round((of ? got / of : 0) * 100)}%` : '–'}</Text>
        </View>
      </View>
      <Text style={s.ringLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

// First time (and "What I eat", "Change kitchen"): what she eats, what is in her kitchen, and when she eats.
function Habits({ t, hi, choices, pantry, start, onSave, onCancel }: {
  t: (typeof T)['en']; hi: boolean; choices: Plan['times']; pantry: PantryGroup[]; start: Plan['habits'];
  onSave: (p: Plan) => void; onCancel?: () => void;
}) {
  const [have, setHave] = useState<string[]>(start?.have ?? []);
  const [own, setOwn] = useState<OwnItem[]>(start?.extra ?? []);
  const [adding, setAdding] = useState<string | null>(null); // the section whose "Add" box is open
  const [draft, setDraft] = useState('');
  const addOwn = (group: string) => {
    const name = draft.replace(/\s+/g, ' ').trim().slice(0, 30);
    if (name && !own.some((x) => x.name.toLowerCase() === name.toLowerCase())) setOwn([...own, { name, group }]);
    setDraft('');
    setAdding(null);
  };
  const [times, setTimes] = useState<Partial<Record<Meals3, number>>>(start?.times ?? {});
  const timed = (['breakfast', 'lunch', 'dinner'] as const).every((k) => times[k] !== undefined);
  const [diet, setDiet] = useState<Diet | null>(start?.diet ?? null);
  const [staple, setStaple] = useState<Staple | null>(start?.staple ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Eggs, meat and fish show only to a mother who eats them; switching to vegetarian drops them from her kitchen.
  const eats = (x: PantryItem) => !x.diet || DIETS.indexOf(x.diet) <= DIETS.indexOf(diet ?? 'veg');
  const shown = pantry.map((g) => ({ ...g, items: g.items.filter(eats) })).filter((g) => g.items.length);
  const ticked = have.filter((id) => shown.some((g) => g.items.some((x) => x.id === id)));
  const ownShown = own.filter((x) => shown.some((g) => g.id === x.group));
  const flip = (id: string) => setHave(have.includes(id) ? have.filter((x) => x !== id) : [...have, id]);
  const save = () => {
    if (!diet || !staple || !timed) return;
    setBusy(true);
    setHabits(diet, staple, times as Record<Meals3, number>, ticked, ownShown)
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
        <Text style={s.h2}>{t.pantryAsk}</Text>
        <Text style={s.sub}>{t.pantrySub}</Text>
      </View>
      {shown.map((g) => (
        <View key={g.id} style={s.gap6}>
          <Text style={s.small}>{hi ? g.hi : g.en}</Text>
          {/* A grid of tiles, three to a row: tapped, a tile turns sage with a tick in its corner */}
          <View style={s.tiles}>
            {g.items.map((x) => {
              const on = have.includes(x.id);
              return (
                <PressScale key={x.id} onPress={() => flip(x.id)} role="checkbox" checked={on} label={hi ? x.hi : cap(x.en)}
                  outer={s.tileOuter} style={[s.tile, on && s.tileOn]}>
                  {/* Its drawing; until that arrives, a quiet circle in its place, so every tile lines up */}
                  {KITCHEN_ART[x.id] ? (
                    <Image source={KITCHEN_ART[x.id]} style={s.tileArt} resizeMode="contain" />
                  ) : (
                    <View style={s.tileNoArt}>
                      <Icon name="bowl" size={24} color={c.faint} />
                    </View>
                  )}
                  <Text style={s.tileText} numberOfLines={2}>{hi ? x.hi : cap(x.en)}</Text>
                  <View style={[s.tileTick, on && s.tileTickOn]}>
                    {on && <Icon name="check" size={12} color={c.onRose} />}
                  </View>
                </PressScale>
              );
            })}
            {/* Her own foods in this section: on until she taps one away */}
            {own.filter((x) => x.group === g.id).map((x) => (
              <PressScale key={x.name} onPress={() => setOwn(own.filter((y) => y !== x))} label={t.removeOwn(x.name)}
                outer={s.tileOuter} style={[s.tile, s.tileOn]}>
                {/* Her own food, once saved, is filed by the server under the kitchen food it is ("lauki" → vegetables,
                    "amrood" → fruit, sort_extras): it shows that food's picture. Before that, or if nothing fits, its
                    first letter in the same circle, so the row lines up */}
                {x.as && KITCHEN_ART[x.as] ? (
                  <Image source={KITCHEN_ART[x.as]} style={s.tileArt} resizeMode="contain" />
                ) : (
                  <View style={s.tileNoArt}>
                    <Text style={s.tileInitial}>{Array.from(x.name)[0]?.toUpperCase()}</Text>
                  </View>
                )}
                <Text style={s.tileText} numberOfLines={2}>{x.name}</Text>
                <View style={[s.tileTick, s.tileTickOn]}>
                  <Icon name="close" size={12} color={c.onRose} />
                </View>
              </PressScale>
            ))}
            {adding !== g.id && (
              <PressScale onPress={() => { setAdding(g.id); setDraft(''); }} label={t.addOwnLabel(hi ? g.hi : g.en)}
                outer={s.tileOuter} style={[s.tile, s.tileAdd]}>
                <Icon name="plus" size={20} color={c.roseD} />
                <Text style={[s.tileText, { color: c.roseD }]}>{t.addOwn}</Text>
              </PressScale>
            )}
          </View>
          {adding === g.id && (
            <View style={s.addRow}>
              <TextInput value={draft} onChangeText={setDraft} placeholder={t.addOwnPh} placeholderTextColor={c.muted}
                accessibilityLabel={t.addOwnLabel(hi ? g.hi : g.en)} autoFocus maxLength={30} returnKeyType="done"
                onSubmitEditing={() => addOwn(g.id)} selectionColor={c.pink3} cursorColor={c.rose} style={s.input} />
              <PressScale onPress={() => addOwn(g.id)} disabled={!draft.trim()} style={[s.addBtn, !draft.trim() && s.off]}>
                <Text style={s.btnText}>{t.addOwn}</Text>
              </PressScale>
            </View>
          )}
        </View>
      ))}
      <Text style={s.sub}>{t.pantryCount(ticked.length + ownShown.length)}</Text>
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

const s = themed(() => StyleSheet.create({
  section: { gap: 16 },
  card: { ...cardBox, padding: 16 },
  fill: { flex: 1 },
  wrap: { flexWrap: 'wrap' },
  gap: { gap: 12 },
  gap6: { gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 56 },
  title: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink, letterSpacing: -0.48 },
  h2: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink },
  cardTitle: { fontFamily: f.semi, fontSize: 15, lineHeight: 20, color: c.ink },
  sub: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.muted, marginTop: 2 },
  small: { fontFamily: f.medium, fontSize: 12, lineHeight: 16, color: c.muted },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, alignSelf: 'flex-start' },
  linkText: { fontFamily: f.semi, fontSize: 14, color: c.roseD },
  changeText: { fontFamily: f.semi, fontSize: 16, color: c.roseD },

  // Nutrient rings
  rings: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8 },
  memChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  memChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: 999,
    backgroundColor: c.sand, borderWidth: 1, borderColor: c.border,
  },
  memText: { fontFamily: f.medium, fontSize: 14, color: c.ink },
  soFar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 14,
    backgroundColor: c.tealL, borderWidth: 1, borderColor: c.tealLine, paddingHorizontal: 16,
  },
  soFarText: { fontFamily: f.semi, fontSize: 15, color: c.tealInk, flexShrink: 1 },
  done: { gap: 8, backgroundColor: c.tealL, borderColor: c.tealLine }, // completed: soft eucalyptus, as on Baby
  doneHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  doneTitle: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink },
  doneText: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.ink },
  doneFrom: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneLink: { minHeight: 32, justifyContent: 'center' },
  need: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border, gap: 4 },
  needText: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.ink },
  needLinkText: { fontFamily: f.semi, fontSize: 12, color: c.roseD, textDecorationLine: 'underline' },
  ring: { alignItems: 'center', gap: 8, flex: 1 },
  ringCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  ringNum: { fontFamily: f.bold, fontSize: 13, fontVariant: ['tabular-nums'] },
  ringLabel: { fontFamily: f.medium, fontSize: 13, color: c.ink },

  // The timeline: a rail of dots joined by a 2 px line; the meal of this hour opens as a blush card
  timeline: { paddingTop: 4 },
  step: { flexDirection: 'row', gap: 14 },
  rail: { width: 22, alignItems: 'center' },
  node: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  nodeDone: { backgroundColor: c.sage },
  nodeNow: { borderWidth: 2, borderColor: c.rose, backgroundColor: c.card },
  nodeNext: { borderWidth: 2, borderColor: c.border, backgroundColor: c.card },
  line: { flex: 1, width: 2, backgroundColor: c.border, marginVertical: 2 },
  lineDone: { backgroundColor: c.sage },
  stepBody: { paddingTop: 10, paddingBottom: 16, gap: 2, minHeight: 56 },
  when: { fontFamily: f.semi, fontSize: 15, lineHeight: 20, color: c.ink },
  mealName: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  nowCard: { backgroundColor: c.blush, borderRadius: 16, padding: 14, gap: 8, marginBottom: 14 },
  nowBadge: {
    fontFamily: f.bold, fontSize: 12, color: c.onRose, backgroundColor: c.rose, borderRadius: 999,
    paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden',
  },
  nowBody: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nowName: { fontFamily: f.bold, fontSize: 16, lineHeight: 22, color: c.ink },
  portion: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  tickBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    fontFamily: f.medium, fontSize: 12, color: c.muted, backgroundColor: c.card, borderRadius: 999, borderWidth: 1,
    borderColor: c.border, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden',
  },

  // The tips fold-out: a stone block, not a card
  tips: { backgroundColor: c.sand, borderRadius: 16, padding: 16, gap: 10 },
  tipsHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  flip: { transform: [{ rotate: '90deg' }] },
  noteLine: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  noteLineText: { flex: 1, fontFamily: f.regular, fontSize: 14, lineHeight: 21, color: c.ink },
  kitchenLead: { fontFamily: f.semi, color: c.ink },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44 },
  sourceText: { fontFamily: f.semi, fontSize: 12, color: c.tealInk },

  // The form: pills for her diet and times; tiles for her kitchen
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: c.card,
    borderWidth: 1, borderColor: c.border,
  },
  choiceOn: { backgroundColor: c.rose, borderColor: c.rose },
  choiceText: { fontFamily: f.semi, fontSize: 14, color: c.ink },
  choiceTextOn: { color: c.onRose },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tileOuter: { width: '31%', flexGrow: 0 },
  tile: {
    minHeight: 116, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.card,
    alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, paddingTop: 14, paddingBottom: 10,
  },
  tileOn: { backgroundColor: c.tealL, borderColor: c.sage, borderWidth: 1.5 },
  tileAdd: { borderStyle: 'dashed', borderColor: c.pink3 },
  tileArt: { width: 60, height: 60 },
  tileNoArt: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.sand, alignItems: 'center', justifyContent: 'center' },
  tileText: { fontFamily: f.medium, fontSize: 13, lineHeight: 17, color: c.ink, textAlign: 'center' },
  tileInitial: { fontFamily: f.semi, fontSize: 24, color: c.roseD },
  tileTick: {
    position: 'absolute', top: 6, right: 6, width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: c.border,
    backgroundColor: c.card, alignItems: 'center', justifyContent: 'center',
  },
  tileTickOn: { backgroundColor: c.sage, borderColor: c.sage },
  btn: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.rose },
  btnSoft: { backgroundColor: c.blush },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14,
    fontFamily: f.medium, fontSize: 15, color: c.ink, backgroundColor: c.sand, ...NO_RING,
  },
  addBtn: { minHeight: 44, borderRadius: 14, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: c.rose },
  btnText: { fontFamily: f.bold, fontSize: 15, color: c.onRose },
  off: { opacity: 0.5 },
  fail: { fontFamily: f.medium, fontSize: 14, color: c.redInk },
}));
