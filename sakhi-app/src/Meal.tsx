// One meal's own page, opened from the Nutrition tab's timeline: its photo, what it gives (a bar per nutrient: how many
// of today's meals with it she has eaten, and a line from a verified fact with its source), her own note, what of her
// kitchen it uses, the recipe, "Swap" (the other choice for this meal time) and "Mark as eaten".
// Every word of food advice here comes from the server (app/meals.json "gives" and "notes"); this screen adds none.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { mealPage, plan as loadPlan, recipe as getRecipe, type MealPage, type Recipe } from './api';
import { MEAL_PHOTO } from './art';
import { ateMeal, setPicked, setPlanData, shownMeal, usePicked, usePlanData } from './food';
import { c, cardBox, f, ring, themed } from './theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, Rise, setEaten, Tick, useEaten, useLang } from './ui';

const T = {
  en: {
    back: 'Back',
    sos: 'Help, emergency',
    gives: 'What this meal gives',
    givesSub: "Each bar: today's meals with it that you have eaten",
    of: (got: number, all: number) => `${got} of ${all} today`,
    tags: { energy: 'Energy', protein: 'Protein', iron: 'Iron', calcium: 'Calcium', vitamins: 'Vitamins' },
    sources: 'From ',
    tip: "Sakhi's tip for you",
    kitchen: 'Made from your kitchen: ',
    recipe: 'How to make it',
    recipeSub: 'Sakhi writes the steps, from your kitchen',
    writing: 'Sakhi is writing your recipe…',
    minutes: (n: number) => `About ${n} minutes`,
    recipeNote: 'A cooking idea by Sakhi, made from your kitchen.',
    swap: 'Swap meal',
    eat: 'Mark as eaten',
    eaten: 'Eaten',
    offline: "Can't show this meal now. Can't reach the server.",
    retry: 'Try again',
  },
  hi: {
    back: 'वापस',
    sos: 'मदद, इमरजेंसी',
    gives: 'इस खाने से क्या मिलता है',
    givesSub: 'हर पट्टी: आज के ऐसे खानों में से कितने आपने खाए',
    of: (got: number, all: number) => `आज ${all} में से ${got}`,
    tags: { energy: 'ताक़त', protein: 'प्रोटीन', iron: 'आयरन', calcium: 'कैल्शियम', vitamins: 'विटामिन' },
    sources: 'स्रोत: ',
    tip: 'सखी की बात, आपके लिए',
    kitchen: 'आपकी रसोई से बना: ',
    recipe: 'कैसे बनाएँ',
    recipeSub: 'सखी आपकी रसोई की चीज़ों से तरीका लिखेगी',
    writing: 'सखी आपके लिए तरीका लिख रही है…',
    minutes: (n: number) => `लगभग ${n} मिनट`,
    recipeNote: 'सखी का सुझाया तरीका, आपकी रसोई की चीज़ों से।',
    swap: 'दूसरा खाना',
    eat: 'खा लिया',
    eaten: 'खा लिया',
    offline: 'अभी ये खाना नहीं दिख रहा। सर्वर से जुड़ नहीं पा रहे।',
    retry: 'फिर से कोशिश करो',
  },
};

export default function Meal() {
  // Keyed by the meal, so "Swap" starts the page afresh (and deals the new dish in).
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MealView key={id} id={id} />;
}

function MealView({ id }: { id: string }) {
  const lang = useLang();
  const t = T[lang];
  const hi = lang === 'hi';
  const [page, setPage] = useState<MealPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [cook, setCook] = useState<{ data?: Recipe; error?: string } | null>(null);
  const eaten = useEaten();
  const picked = usePicked();
  const plan = usePlanData();

  const fetchPage = useCallback(() => {
    mealPage(id)
      .then((p) => {
        setPage(p);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [id]);
  useEffect(fetchPage, [fetchPage]);
  // Opened straight from a link: today's plan too, for the bars and "Swap"
  useEffect(() => {
    if (!plan) loadPlan().then(setPlanData).catch(() => {});
  }, [plan]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/food'));
  const slot = plan?.slots.find((x) => x.options.some((o) => o.id === id));
  const other = slot?.options.find((o) => o.id !== id);
  const done = !!page && eaten[page.slot.id] === page.id;
  const markEaten = () => {
    if (!page) return;
    if (done) return setEaten(page.slot.id, null);
    setEaten(page.slot.id, page.id);
    ateMeal(page.slot.id, page.id, eaten); // the last meal of the day: petals on the plan
    setPicked(page.slot.id, page.id);
    buzz('tick');
    setTimeout(back, 520); // she sees the tick land, then is back at her plan
  };
  const swap = () => {
    if (!slot || !other) return;
    setPicked(slot.id, other.id);
    buzz('step');
    router.setParams({ id: other.id });
  };
  const openRecipe = () => {
    if (cook) return setCook(null);
    setCook({});
    getRecipe(id, lang)
      .then((r) => setCook(r.error ? { error: r.error } : { data: r as Recipe }))
      .catch(() => setCook({ error: t.offline }));
  };
  // For each nutrient: today's meals with it (as she sees them), and how many of those she has eaten
  const tally = (tag: MealPage['tags'][number]) => {
    const slots = plan?.slots ?? [];
    return {
      all: slots.filter((x) => shownMeal(x, picked, eaten).tags.includes(tag)).length,
      got: slots.filter((x) => x.options.find((o) => o.id === eaten[x.id])?.tags.includes(tag)).length,
    };
  };
  const sources = page
    ? [...page.gives.flatMap((g) => g.source), ...(page.tip.source ?? [])] // the tip's source too
        .filter((x, i, all) => all.findIndex((y) => y.name === x.name) === i)
    : [];
  const photo = MEAL_PHOTO[id];

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.header}>
        <PressScale onPress={back} label={t.back} style={s.round}>
          <Icon name="back" size={22} color={c.ink} />
        </PressScale>
        <View style={s.fill}>
          {page && (
            <>
              <Text style={s.title} accessibilityRole="header" numberOfLines={2}>{hi ? page.name_hi : page.name}</Text>
              <Text style={s.sub}>
                {page.slot.id === 'night' ? (hi ? page.slot.title_hi : page.slot.title)
                  : `${hi ? page.slot.title_hi : page.slot.title} · ${hi ? page.slot.time_hi : page.slot.time}`}
              </Text>
            </>
          )}
        </View>
        <PressScale onPress={() => router.push('/madad')} label={t.sos} style={s.sos}>
          <Text style={s.sosText}>SOS</Text>
        </PressScale>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {failed && (
          <View style={[s.card, s.gap12]}>
            <Text style={s.fail}>{t.offline}</Text>
            <PressScale onPress={fetchPage} style={[s.btn, s.btnSoft]}>
              <Text style={[s.btnText, { color: c.roseD }]}>{t.retry}</Text>
            </PressScale>
          </View>
        )}

        {page && (
          <View style={s.gap16}>
            <Rise i={0} from="right" style={s.gap12}>
              {photo && <Image source={photo} style={s.photo} resizeMode="cover" accessibilityIgnoresInvertColors />}
              <Text style={s.portion}>{hi ? page.hi : page.en}</Text>
            </Rise>

            {/* What it gives: a bar per nutrient, in the same colour as the Nutrition tab's rings */}
            {page.gives.length > 0 && (
              <Rise i={1} style={s.gap16}>
                <View>
                  <Text style={s.h2}>{t.gives}</Text>
                  <Text style={s.small}>{t.givesSub}</Text>
                </View>
                {page.gives.map((g) => {
                  const n = tally(g.tag);
                  return (
                    <View key={g.tag} style={s.give} accessible accessibilityLabel={`${t.tags[g.tag]}, ${t.of(n.got, n.all)}. ${hi ? g.hi : g.en}`}>
                      <Text style={s.giveHead}>
                        {t.tags[g.tag]}
                        <Text style={s.giveOf}>{n.all ? `  —  ${t.of(n.got, n.all)}` : ''}</Text>
                      </Text>
                      <View style={s.track}>
                        <Animated.View style={[mo.fill, { backgroundColor: ring[g.tag], width: `${n.all ? (n.got / n.all) * 100 : 0}%` as `${number}%` }]} />
                      </View>
                      <Text style={s.giveText}>{hi ? g.hi : g.en}</Text>
                    </View>
                  );
                })}
                <View style={s.sources}>
                  <Icon name="shield" size={14} color={c.teal} />
                  <Text style={s.sourceLead}>{t.sources}</Text>
                  {sources.map((x, i) => (
                    <PressScale key={x.name} onPress={() => Linking.openURL(x.url)} role="link" style={s.sourceLink}>
                      <Text style={s.sourceText}>{x.name}{i < sources.length - 1 ? ',' : ''}</Text>
                    </PressScale>
                  ))}
                </View>
              </Rise>
            )}

            {/* Her own note (an operation, low blood…), and what of her kitchen this meal is made from */}
            <Rise i={2} style={s.tip}>
              <View style={s.tipHead}>
                <Icon name="heart" size={18} color={c.rose} fill={c.rose} />
                <Text style={s.tipTitle}>{t.tip}</Text>
              </View>
              <Text style={s.tipText}>{hi ? page.tip.hi : page.tip.en}</Text>
              {page.uses.length > 0 && (
                <>
                  <View style={s.rule} />
                  <Text style={s.small}>
                    {t.kitchen}
                    {page.uses.map((u) => (hi ? u.hi : u.en)).join(', ')}
                  </Text>
                </>
              )}
            </Rise>

            {/* The recipe: written for her kitchen only when she asks (one model call, checked on the server) */}
            <Rise i={3} style={[s.card, s.gap12]}>
              <PressScale onPress={openRecipe} role="switch" checked={!!cook} style={s.recipeHead}>
                <View style={s.recipeIcon}>
                  <Icon name="book" size={20} color={c.roseD} />
                </View>
                <View style={s.fill}>
                  <Text style={s.cardTitle}>{cook?.data?.name ?? t.recipe}</Text>
                  {!cook && <Text style={s.small}>{t.recipeSub}</Text>}
                </View>
                <View style={cook ? s.flip : null}>
                  <Icon name="chevron" size={20} color={c.muted} />
                </View>
              </PressScale>
              {cook && !cook.data && !cook.error && <Text style={s.small}>{t.writing}</Text>}
              {cook?.error && <Text style={s.fail}>{cook.error}</Text>}
              {cook?.data && (
                <View style={s.gap12}>
                  {cook.data.minutes ? <Text style={s.small}>{t.minutes(cook.data.minutes)}</Text> : null}
                  {cook.data.steps.map((step, i) => (
                    <View key={i} style={s.step}>
                      <Text style={s.stepNo}>{i + 1}</Text>
                      <Text style={s.stepText}>{step}</Text>
                    </View>
                  ))}
                  <Text style={s.small}>{t.recipeNote}</Text>
                </View>
              )}
            </Rise>
          </View>
        )}
      </ScrollView>

      {/* The two actions stay in reach: the other choice for this meal time, and "Mark as eaten" */}
      {page && (
        <View style={s.actions}>
          {other && (
            <PressScale onPress={swap} outer={s.swapOuter} style={[s.btn, s.btnLine]}>
              <Text style={[s.btnText, { color: c.roseD }]}>{t.swap}</Text>
            </PressScale>
          )}
          <PressScale onPress={markEaten} role="checkbox" checked={done} outer={s.eatOuter} style={[s.btn, done && s.btnDone]}>
            {done ? <Tick on size={14} color={c.sage} /> : <Icon name="check" size={18} color={c.onRose} />}
            <Text style={[s.btnText, done && { color: c.tealInk }]}>{done ? t.eaten : t.eat}</Text>
          </PressScale>
        </View>
      )}
    </SafeAreaView>
  );
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  gap12: { gap: 12 },
  gap16: { gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 8, paddingRight: 16, paddingVertical: 8, minHeight: 64 },
  round: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: f.bold, fontSize: 22, lineHeight: 28, color: c.ink, letterSpacing: -0.4 },
  sub: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  sos: {
    height: 32, borderRadius: 16, paddingHorizontal: 12, borderWidth: 1.5, borderColor: c.red, backgroundColor: c.card,
    alignItems: 'center', justifyContent: 'center',
  },
  sosText: { fontFamily: f.bold, fontSize: 12, color: c.red, letterSpacing: 0.4 },
  body: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 },
  photo: { width: '100%', height: 210, borderRadius: 18, backgroundColor: c.sand },
  portion: { fontFamily: f.regular, fontSize: 15, lineHeight: 22, color: c.ink },
  card: { ...cardBox, padding: 16 },
  h2: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink },
  cardTitle: { fontFamily: f.semi, fontSize: 15, lineHeight: 20, color: c.ink },
  small: { fontFamily: f.medium, fontSize: 13, lineHeight: 19, color: c.muted },

  give: { gap: 8 },
  giveHead: { fontFamily: f.semi, fontSize: 16, lineHeight: 22, color: c.ink },
  giveOf: { fontFamily: f.medium, fontSize: 14, color: c.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: c.pink2, overflow: 'hidden' },
  giveText: { fontFamily: f.regular, fontSize: 13, lineHeight: 19, color: c.muted },
  sources: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  sourceLead: { fontFamily: f.medium, fontSize: 12, color: c.tealInk },
  sourceLink: { minHeight: 32, justifyContent: 'center' },
  sourceText: { fontFamily: f.semi, fontSize: 12, color: c.tealInk, textDecorationLine: 'underline' },

  tip: { backgroundColor: c.blush, borderRadius: 16, padding: 16, gap: 8 },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipTitle: { fontFamily: f.semi, fontSize: 16, lineHeight: 22, color: c.roseD },
  tipText: { fontFamily: f.regular, fontSize: 15, lineHeight: 22, color: c.ink },
  rule: { height: 1, backgroundColor: c.pink2, marginVertical: 4 },

  recipeHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  recipeIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.sand, alignItems: 'center', justifyContent: 'center' },
  flip: { transform: [{ rotate: '90deg' }] },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNo: {
    width: 22, height: 22, borderRadius: 11, overflow: 'hidden', textAlign: 'center', lineHeight: 22,
    fontFamily: f.bold, fontSize: 12, color: c.onRose, backgroundColor: c.rose,
  },
  stepText: { flex: 1, fontFamily: f.regular, fontSize: 14, lineHeight: 21, color: c.ink },

  actions: {
    flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8,
    borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg,
  },
  swapOuter: { flex: 45 },
  eatOuter: { flex: 55 },
  btn: {
    minHeight: 52, borderRadius: 999, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 16, backgroundColor: c.rose,
  },
  btnSoft: { backgroundColor: c.blush, borderRadius: 14 },
  btnLine: { backgroundColor: c.card, borderWidth: 1.5, borderColor: c.rose },
  btnDone: { backgroundColor: c.tealL },
  btnText: { fontFamily: f.semi, fontSize: 16, color: c.onRose },
  fail: { fontFamily: f.medium, fontSize: 14, color: c.redInk },
}));

// A nutrient bar's fill: absolute and childless, so its width animates (450 ms) without re-laying-out the rest.
const mo = themed(() => css.create({
  fill: {
    position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4,
    transitionProperty: 'width', transitionDuration: '450ms', transitionTimingFunction: CSS_EASE_OUT,
  },
}));
