// "Today's energy" on Nutrition (12 Dec, Divya): what she told Sakhi she ate, its calories so far, and her daily need.
// Every number comes from the server (INDB / IFCT 2017 for food, ICMR-NIN and FAO/WHO for her need): this screen
// works out nothing itself. A calm sage bar, never red, never "over": it is about eating enough while she feeds.
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { forgetFood, type FoodEntry, type FoodItem } from './api';
import { eatMeal, setFoodDay, useFoodDay } from './food';
import { c, cardBox, f, themed } from './theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, Rise, useLang } from './ui';

const UNIT: Record<string, [string, string]> = {
  katori: ['katori', 'कटोरी'], small_katori: ['small katori', 'छोटी कटोरी'], big_katori: ['big katori', 'बड़ी कटोरी'],
  plate: ['plate', 'प्लेट'], glass: ['glass', 'गिलास'], cup: ['cup', 'कप'], tsp: ['tsp', 'चम्मच'], tbsp: ['tbsp', 'बड़ा चम्मच'],
};
const n1 = (n: number | null) => String(Math.round((n ?? 0) * 10) / 10);
const n0 = (n: number | null) => String(Math.round(n ?? 0));
const clock = (at: string) => at.slice(11, 16); // "16:25"
const T = {
  en: {
    title: "Today's log",
    nutr: (e: { protein_g: number | null; iron_mg: number | null; calcium_mg: number | null }) =>
      `Protein ${n1(e.protein_g)} g · Iron ${n1(e.iron_mg)} mg · Calcium ${n0(e.calcium_mg)} mg`,
    sofar: (n: number) => `About ${n.toLocaleString('en-IN')} calories so far`,
    need: (n: number) => `You need about ${n.toLocaleString('en-IN')} a day`,
    empty: 'Tell Sakhi what you ate, like "two rotis and a katori of dal". She counts it for you.',
    tell: 'Tell Sakhi what I ate',
    how: 'How Sakhi worked this out',
    weight: 'Tell Sakhi your weight for your own number.',
    water: (n: number) => `Water: ${n} glass${n === 1 ? '' : 'es'} today`,
    forget: (x: string) => `Remove ${x}`,
    from: 'From',
    item: (it: FoodItem) => (it.measure === 'g' ? `${it.qty} g ${it.en}` : it.measure === 'piece' ? `${it.qty} ${it.en}` : `${it.qty} ${UNIT[it.measure]?.[0] ?? ''} ${it.en}`),
  },
  hi: {
    title: 'आज क्या खाया',
    nutr: (e: { protein_g: number | null; iron_mg: number | null; calcium_mg: number | null }) =>
      `प्रोटीन ${n1(e.protein_g)} ग्राम · आयरन ${n1(e.iron_mg)} मि.ग्रा. · कैल्शियम ${n0(e.calcium_mg)} मि.ग्रा.`,
    sofar: (n: number) => `अब तक लगभग ${n.toLocaleString('en-IN')} कैलोरी`,
    need: (n: number) => `आपको रोज़ लगभग ${n.toLocaleString('en-IN')} चाहिए`,
    empty: 'सखी को बताइए आपने क्या खाया, जैसे "दो रोटी और एक कटोरी दाल"। वो आपके लिए गिन लेगी।',
    tell: 'सखी को बताओ क्या खाया',
    how: 'सखी ने यह कैसे निकाला',
    weight: 'अपना वज़न सखी को बताइए, तो यह आपका अपना हिसाब होगा।',
    water: (n: number) => `पानी: आज ${n} गिलास`,
    forget: (x: string) => `${x} हटाओ`,
    from: 'स्रोत',
    item: (it: FoodItem) => (it.measure === 'g' ? `${it.qty} ग्राम ${it.hi}` : it.measure === 'piece' ? `${it.qty} ${it.hi}` : `${it.qty} ${UNIT[it.measure]?.[1] ?? ''} ${it.hi}`),
  },
};

export default function Energy({ i = 1 }: { i?: number }) {
  const lang = useLang();
  const hi = lang === 'hi';
  const t = T[lang];
  const day = useFoodDay(); // loaded by the Nutrition tab each time it opens (Planner)
  const [open, setOpen] = useState(false);
  if (!day) return null;
  const share = Math.min(1, day.kcal / Math.max(1, day.need.kcal));
  // × on a plan meal unticks it; on a dish she told Sakhi, removes it
  const remove = (e: FoodEntry) => {
    buzz('tick');
    if (e.kind === 'meal') eatMeal(e.slot, null);
    else forgetFood(e.id).then(setFoodDay).catch(() => {});
  };
  const name = (e: FoodEntry) =>
    e.kind === 'meal' ? `${hi ? e.when_hi : e.when_en} · ${hi ? e.hi : e.en}` : t.item(e as FoodItem);
  return (
    <Rise i={i} style={s.card}>
      <View style={s.head}>
        <Icon name="bowl" size={22} color={c.tealInk} />
        <Text style={s.h2} accessibilityRole="header">{t.title}</Text>
      </View>
      <View style={s.gap4} accessible accessibilityLabel={`${t.sofar(day.kcal)}. ${t.need(day.need.kcal)}`}>
        <Text style={s.big}>{t.sofar(day.kcal)}</Text>
        <Text style={s.sub}>{t.need(day.need.kcal)}</Text>
      </View>
      <View style={s.track}>
        <Animated.View style={[mo.fill, { width: `${share * 100}%` as `${number}%` }]} />
      </View>

      {/* Each thing she ate today, as it came in: its time, calories and protein, iron, calcium */}
      {day.entries.length ? (
        <View style={s.list}>
          {day.entries.map((e) => (
            <View key={e.kind === 'meal' ? `m-${e.slot}` : e.id} style={s.row}>
              <Text style={s.time}>{clock(e.at)}</Text>
              <View style={s.fill}>
                <Text style={s.itemText} numberOfLines={2}>{name(e)}</Text>
                {e.kcal != null && <Text style={s.small}>{t.nutr(e)}</Text>}
              </View>
              <Text style={s.kcal}>{e.kcal ?? '–'}</Text>
              <PressScale onPress={() => remove(e)} style={s.x} label={t.forget(name(e))}>
                <Icon name="close" size={16} color={c.muted} />
              </PressScale>
            </View>
          ))}
        </View>
      ) : (
        <Text style={s.body}>{t.empty}</Text>
      )}
      {day.water > 0 && <Text style={s.sub}>{t.water(day.water)}</Text>}

      <PressScale onPress={() => router.navigate('/talk')} style={s.tell}>
        <Icon name="mic" size={18} color={c.onRose} />
        <Text style={s.tellText}>{t.tell}</Text>
      </PressScale>

      <PressScale onPress={() => setOpen(!open)} style={s.howRow} label={t.how}>
        <Text style={s.howText}>{t.how}</Text>
        <View style={open ? s.up : s.down}>
          <Icon name="chevron" size={18} color={c.roseD} />
        </View>
      </PressScale>
      {open && (
        <View style={s.howBox}>
          <Text style={s.body}>{hi ? day.need.how_hi : day.need.how_en}</Text>
          {!day.need.own && <Text style={s.body}>{t.weight}</Text>}
          <View style={s.from}>
            <Text style={s.small}>{t.from}</Text>
            {[...day.need.sources, ...day.source].map((x) => (
              <PressScale key={x.name} onPress={() => Linking.openURL(x.url)} role="link" style={s.link}>
                <Text style={s.linkText}>{x.name}</Text>
              </PressScale>
            ))}
          </View>
        </View>
      )}
    </Rise>
  );
}

const s = themed(() => StyleSheet.create({
  card: { ...cardBox, padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  h2: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink },
  gap4: { gap: 4 },
  big: { fontFamily: f.bold, fontSize: 20, lineHeight: 26, color: c.ink, fontVariant: ['tabular-nums'] },
  sub: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  body: { fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.ink },
  small: { fontFamily: f.medium, fontSize: 12, lineHeight: 16, color: c.muted },
  track: { height: 6, borderRadius: 3, backgroundColor: c.sand, overflow: 'hidden' },
  list: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  fill: { flex: 1, gap: 2 },
  time: { width: 40, fontFamily: f.medium, fontSize: 12, color: c.muted, fontVariant: ['tabular-nums'] },
  itemText: { fontFamily: f.medium, fontSize: 15, lineHeight: 20, color: c.ink },
  kcal: { fontFamily: f.semi, fontSize: 14, color: c.muted, fontVariant: ['tabular-nums'] },
  x: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tell: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 14,
    backgroundColor: c.rose, paddingHorizontal: 16,
  },
  tellText: { fontFamily: f.semi, fontSize: 15, color: c.onRose },
  howRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  howText: { fontFamily: f.semi, fontSize: 14, color: c.roseD },
  down: { transform: [{ rotate: '90deg' }] },
  up: { transform: [{ rotate: '-90deg' }] },
  howBox: { backgroundColor: c.sand, borderRadius: 12, padding: 12, gap: 8 },
  from: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  link: { minHeight: 32, justifyContent: 'center' },
  linkText: { fontFamily: f.semi, fontSize: 12, color: c.roseD, textDecorationLine: 'underline' },
}));

// The bar's width eases to her total (450 ms, the progress-bar rule); absolute, so nothing else re-lays out.
const mo = themed(() => css.create({
  fill: {
    position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3, backgroundColor: c.sage,
    transitionProperty: 'width', transitionDuration: '450ms', transitionTimingFunction: CSS_EASE_OUT,
  },
}));
