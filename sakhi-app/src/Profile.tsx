import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deleteEverything, forgetPref, getProfile, logOut, setBabyName, setConsent, setActivity, setPerson, setSupplements, type Activity, supplementOrder, SUPPLEMENTS, type PrefKind, type Profile as P, type Relation } from './api';
import { loadFoodDay } from './food';
import { c, cardBox, f, themed } from './theme';
import { buzz, capital, CSS_EASE_OUT, Icon, type IconName, LangPill, monthOfLife, NightToggle, NO_RING, PressScale, useLang, useScheme } from './ui';

// Her profile (11 Dec, Divya: the avatar opened only "log out"; it opens her page now). Everything here is what Sakhi
// keeps about her: from the first run, and from what she has told Sakhi since (her conditions, her baby's name, her
// food). To change her details she tells Sakhi in Talk, which keeps them; her food memory and her one privacy choice
// change here. Help, delete everything, and log out at the bottom.

const T = {
  en: {
    title: 'Profile',
    back: 'Back',
    day: (d: number) => `Day ${d} since delivery`,
    baby: 'Your baby',
    boy: 'Boy',
    girl: 'Girl',
    kg: (k: number) => `${k} kg at birth`,
    born: (d: string) => `Born ${d}`,
    notTold: 'Not told yet',
    health: 'Your health',
    delivery: 'Delivery',
    normal: 'Normal',
    operation: 'Operation (C-section)',
    first: 'First baby',
    yes: 'Yes',
    no: 'No',
    conditions: 'Health conditions',
    none: 'None told',
    feeding: 'Feeding',
    supplements: 'Supplements I take',
    weight: 'Your weight',
    myDay: 'How your day goes',
    myDays: { light: 'Mostly resting or sitting', moderate: 'On my feet a fair bit', vigorous: 'Very active' } as Record<Activity, string>,
    myNeed: (n: number) => `About ${n.toLocaleString('en-IN')} calories a day for you (WHO method)`,
    tablets: { iron: 'Iron', calcium: 'Calcium', vitamin_d: 'Vitamin D', multi: 'Multivitamin' },
    modes: { breast_only: 'Only my milk', expressed: 'My milk, from a bottle or spoon', formula_too: 'My milk and formula', mostly_formula: 'Mostly formula' },
    problems: { bp: 'High BP', low_blood: 'Low blood (anaemia)', sugar: 'High sugar', tear: 'Stitches below',
      bleeding: 'Heavy bleeding at delivery', thyroid: 'Thyroid', other: 'Something else' } as Record<string, string>,
    tell: 'Tell Sakhi to change any of these',
    tellSub: 'Say it in Talk, like “I had a C-section” or “my baby’s name is Aarav”.',
    person: 'Your trusted person',
    personSub: 'In an emergency you get a ready message for them. You send it yourself.',
    noPerson: 'No one chosen',
    rel: { husband: 'Husband', mother: 'Mother', mother_in_law: 'Mother-in-law', sister: 'Sister', friend: 'Friend',
      doctor: 'Doctor', asha: 'ASHA didi', other: 'Someone else' } as Record<string, string>,
    food: 'What Sakhi remembers',
    foodSub: 'From what you told Sakhi. Tap × to take anything away.',
    noFood: 'Nothing yet. Tell Sakhi in Talk, like “no eggs on Tuesday”.',
    diet: { veg: 'Vegetarian', egg: 'Eggs, no meat', nonveg: 'Eggs, meat and fish' } as Record<string, string>,
    prefKind: { no_egg_days: 'No eggs', no_meat_days: 'No meat', fast_days: 'Fast', avoid: "Doesn't eat", allergies: 'Allergic to', likes: 'Likes', has: 'Has at home' },
    days: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' },
    forget: (x: string) => `Forget: ${x}`,
    settings: 'Settings',
    language: 'Language',
    dark: 'Dark screen',
    share: 'After a hard mood check, offer a message to my person',
    help: 'Help and privacy',
    numbers: 'Emergency numbers',
    numbersSub: '108, 102, Tele-MANAS 14416, 181, 112',
    del: 'Delete everything',
    delSub: 'All Sakhi keeps about you and your baby. This cannot be undone.',
    delQ: 'Delete everything Sakhi keeps about you and your baby? Your answers, your talks and your food plan will be gone. This cannot be undone.',
    delYes: 'Delete',
    cancel: 'Cancel',
    out: 'Log out',
    outQ: 'Log out of Sakhi on this phone? Nothing is deleted: log in with the same number to come back.',
    loadFail: "Can't load your profile now. Check your internet.",
    retry: 'Try again',
    failed: "Couldn't save that. Try again.",
    edit: 'Edit',
    save: 'Save',
    remove: 'Remove',
    babyName: "Baby's name",
    babyPh: 'For example: Aarav',
    who: 'Who is it?',
    theirName: 'Their name',
    theirPh: 'For example: Ravi',
    theirPhone: 'Their mobile number',
    badPhone: 'A 10-digit number starting with 6, 7, 8 or 9',
    addPerson: 'Choose someone',
  },
  hi: {
    title: 'प्रोफ़ाइल',
    back: 'वापस',
    day: (d: number) => `डिलीवरी को ${d} दिन`,
    baby: 'आपका बच्चा',
    boy: 'लड़का',
    girl: 'लड़की',
    kg: (k: number) => `जन्म पर ${k} किलो`,
    born: (d: string) => `जन्म ${d}`,
    notTold: 'अभी नहीं बताया',
    health: 'आपकी सेहत',
    delivery: 'डिलीवरी',
    normal: 'नॉर्मल',
    operation: 'ऑपरेशन से',
    first: 'पहला बच्चा',
    yes: 'हाँ',
    no: 'नहीं',
    conditions: 'सेहत की बातें',
    none: 'कुछ नहीं बताया',
    feeding: 'दूध पिलाना',
    supplements: 'मैं ये सप्लीमेंट लेती हूँ',
    weight: 'आपका वज़न',
    myDay: 'आपका दिन कैसा जाता है',
    myDays: { light: 'ज़्यादातर आराम या बैठे रहना', moderate: 'काफ़ी चलना-फिरना', vigorous: 'बहुत ज़्यादा मेहनत' } as Record<Activity, string>,
    myNeed: (n: number) => `आपके लिए रोज़ लगभग ${n.toLocaleString('en-IN')} कैलोरी (WHO का तरीका)`,
    tablets: { iron: 'आयरन', calcium: 'कैल्शियम', vitamin_d: 'विटामिन डी', multi: 'मल्टीविटामिन' },
    modes: { breast_only: 'सिर्फ़ मेरा दूध', expressed: 'मेरा दूध, बोतल या चम्मच से', formula_too: 'मेरा दूध और फ़ॉर्मूला', mostly_formula: 'ज़्यादातर फ़ॉर्मूला' },
    problems: { bp: 'हाई बीपी', low_blood: 'ख़ून की कमी', sugar: 'शुगर', tear: 'नीचे टाँके', bleeding: 'डिलीवरी पर ज़्यादा ख़ून',
      thyroid: 'थायरॉइड', other: 'कुछ और' } as Record<string, string>,
    tell: 'इनमें कुछ बदलना हो तो सखी को बताइए',
    tellSub: 'बात वाली स्क्रीन पर बोलिए, जैसे “मेरा ऑपरेशन हुआ था” या “बच्चे का नाम आरव है”।',
    person: 'आपके भरोसे के व्यक्ति',
    personSub: 'मुश्किल में उनके लिए संदेश तैयार मिलता है। भेजती आप ख़ुद हैं।',
    noPerson: 'कोई नहीं चुना',
    rel: { husband: 'पति', mother: 'माँ', mother_in_law: 'सास', sister: 'बहन', friend: 'सहेली', doctor: 'डॉक्टर',
      asha: 'आशा दीदी', other: 'कोई और' } as Record<string, string>,
    food: 'सखी को याद है',
    foodSub: 'जो आपने सखी को बताया। कुछ हटाना हो तो × दबाइए।',
    noFood: 'अभी कुछ नहीं। सखी को बताइए, जैसे “मंगलवार को अंडा नहीं”।',
    diet: { veg: 'शाकाहारी', egg: 'अंडा, मांस नहीं', nonveg: 'अंडा, मांस और मछली' } as Record<string, string>,
    prefKind: { no_egg_days: 'अंडा नहीं', no_meat_days: 'मांस नहीं', fast_days: 'व्रत', avoid: 'नहीं खातीं', allergies: 'एलर्जी', likes: 'पसंद', has: 'घर में है' },
    days: { mon: 'सोम', tue: 'मंगल', wed: 'बुध', thu: 'गुरु', fri: 'शुक्र', sat: 'शनि', sun: 'रवि' },
    forget: (x: string) => `भूल जाओ: ${x}`,
    settings: 'सेटिंग',
    language: 'भाषा',
    dark: 'गहरी स्क्रीन',
    share: 'मन की जाँच भारी हो, तो मेरे व्यक्ति के लिए संदेश दिखाओ',
    help: 'मदद और निजता',
    numbers: 'इमरजेंसी नंबर',
    numbersSub: '108, 102, टेली-मानस 14416, 181, 112',
    del: 'सब कुछ मिटाओ',
    delSub: 'सखी आपके और बच्चे के बारे में जो रखती है, सब। ये वापस नहीं आएगा।',
    delQ: 'सखी आपके और बच्चे के बारे में जो कुछ रखती है, सब मिटा दें? आपके जवाब, बातें और खाने का प्लान चले जाएँगे। ये वापस नहीं आएगा।',
    delYes: 'मिटाओ',
    cancel: 'रहने दो',
    out: 'लॉग आउट',
    outQ: 'इस फ़ोन पर सखी से लॉग आउट करें? कुछ नहीं मिटेगा: उसी नंबर से फिर लॉग इन कर सकती हैं।',
    loadFail: 'अभी प्रोफ़ाइल नहीं दिख रही। इंटरनेट देखिए।',
    retry: 'फिर से',
    failed: 'सेव नहीं हुआ। फिर से दबाइए।',
    edit: 'बदलो',
    save: 'सेव करो',
    remove: 'हटाओ',
    babyName: 'बच्चे का नाम',
    babyPh: 'जैसे: आरव',
    who: 'कौन हैं?',
    theirName: 'उनका नाम',
    theirPh: 'जैसे: रवि',
    theirPhone: 'उनका मोबाइल नंबर',
    badPhone: '10 अंक का नंबर, 6, 7, 8 या 9 से शुरू',
    addPerson: 'किसी को चुनिए',
  },
};

// "Are you sure?": the browser's own confirm on the web, an Alert on a phone.
function confirm(title: string, q: string, yes: string, no: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(q)) onYes();
    return;
  }
  Alert.alert(title, q, [{ text: no, style: 'cancel' }, { text: yes, style: 'destructive', onPress: onYes }]);
}

// "+919876543210" -> "+91 98765 43210"
const pretty = (p?: string | null) => (p && p.length === 13 ? `${p.slice(0, 3)} ${p.slice(3, 8)} ${p.slice(8)}` : p ?? '');

export default function Profile() {
  const lang = useLang();
  useScheme(); // light / dark: this page draws itself again in place, so she stays where she was (the root waits)
  const t = T[lang];
  const hi = lang === 'hi';
  const still = useReducedMotion();
  const [p, setP] = useState<P | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [editing, setEditing] = useState<'baby' | 'person' | null>(null);
  // A change saved on the server comes back as her whole profile; a failed one keeps the form open to try again.
  const save = (call: Promise<P>) => {
    setSaveFailed(false);
    call.then((np) => {
      setP(np);
      setEditing(null);
      buzz('tick');
    }).catch(() => setSaveFailed(true));
  };
  const load = useCallback(() => {
    setFailed(false);
    getProfile().then(setP).catch(() => setFailed(true));
  }, []);
  useFocusEffect(load); // back from Talk: what she told Sakhi shows at once

  const rise = (i: number) => (still ? null : [enter.rise, { animationDelay: `${i * 50}ms` as const }]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const share = (on: boolean) => {
    if (!p) return;
    setSaveFailed(false);
    setP({ ...p, tell_mood: on });
    buzz('step');
    setConsent(on).then(setP).catch(() => {
      setP(p);
      setSaveFailed(true);
    });
  };
  const moving = (x: Activity) => {
    if (!p || p.activity === x) return;
    setSaveFailed(false);
    setP({ ...p, activity: x });
    buzz('step');
    setActivity(x).then((np) => { setP(np); loadFoodDay(); }).catch(() => {
      setP(p);
      setSaveFailed(true);
    });
  };
  // Her supplements: a tap saves at once; Ghar's Today's care shows a tick for each.
  const tablet = (x: string) => {
    if (!p) return;
    const now = p.supplements ?? [];
    const next = supplementOrder(now.includes(x) ? now.filter((y) => y !== x) : [...now, x]);
    setSaveFailed(false);
    setP({ ...p, supplements: next });
    buzz('step');
    setSupplements(next).then(setP).catch(() => {
      setP(p);
      setSaveFailed(true);
    });
  };
  const forget = (kind: PrefKind, item: string) =>
    forgetPref(kind, item).then(load).catch(() => setSaveFailed(true));

  const prefs = p?.prefs ?? {};
  const remembered = [
    ...(['no_egg_days', 'no_meat_days', 'fast_days'] as const).flatMap((k) =>
      (prefs[k] ?? []).map((d) => ({ kind: k as PrefKind, item: d as string, label: `${t.prefKind[k]} · ${t.days[d]}` }))),
    ...(['avoid', 'allergies', 'likes', 'has'] as const).flatMap((k) =>
      (prefs[k] ?? []).map((x) => ({ kind: k as PrefKind, item: x.en, label: `${t.prefKind[k]} · ${hi ? x.hi : x.en}` }))),
  ];
  const name = p?.name ? capital(p.name) : '';
  const day = p?.day ?? null;
  const conditions = (p?.problems ?? []).map((k) => t.problems[k] ?? k);

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.header}>
        <PressScale onPress={back} label={t.back} style={s.round}>
          <Icon name="back" size={22} color={c.ink} />
        </PressScale>
        <Text style={s.title} accessibilityRole="header">{t.title}</Text>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {failed && !p ? (
          <View style={[s.card, s.gap10]}>
            <Text style={s.fail}>{t.loadFail}</Text>
            <PressScale onPress={load} style={s.softBtn}>
              <Text style={s.softText}>{t.retry}</Text>
            </PressScale>
          </View>
        ) : null}

        {p && (
          <>
            {/* Who she is */}
            <Animated.View style={[s.me, rise(0)]}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{name.slice(0, 1)}</Text>
              </View>
              <Text style={s.name} numberOfLines={2}>{name}</Text>
              {!!p.phone && <Text style={s.sub}>{pretty(p.phone)}</Text>}
              {day !== null && <Text style={s.sub}>{`${t.day(day)} · ${monthOfLife(day, lang).name}`}</Text>}
            </Animated.View>

            {/* Her baby */}
            <Section i={1} icon="baby" tint={c.blush} ink={c.roseD} title={t.baby} rise={rise}
              action={editing === 'baby' ? undefined : { label: t.edit, onPress: () => setEditing('baby') }}>
              {editing === 'baby' ? (
                <BabyForm t={t} start={p.baby?.name ?? ''} onCancel={() => setEditing(null)}
                  onSave={(n) => save(setBabyName(n))} />
              ) : (
                <Row label={hi ? 'नाम' : 'Name'} value={p.baby?.name ? capital(p.baby.name) : t.notTold} />
              )}
              {p.baby?.sex && <Row label={hi ? 'लड़का या लड़की' : 'Boy or girl'} value={p.baby.sex === 'girl' ? t.girl : t.boy} />}
              {p.baby?.birth_kg ? <Row label={hi ? 'वज़न' : 'Weight'} value={t.kg(p.baby.birth_kg)} /> : null}
            </Section>

            {/* Her health: the first run, and what she has told Sakhi since */}
            <Section i={2} icon="heart" tint={c.tealL} ink={c.tealInk} title={t.health} rise={rise}>
              <Row label={t.delivery} value={p.birth === 'operation' ? t.operation : p.birth === 'normal' ? t.normal : t.notTold} />
              <Row label={t.first} value={p.first_baby == null ? t.notTold : p.first_baby ? t.yes : t.no} />
              <Row label={t.conditions} value={conditions.length ? conditions.join(', ') : t.none} />
              <Row label={t.feeding} value={p.feeding ? t.modes[p.feeding] : t.notTold} />
              {p.weight ? <Row label={t.weight} value={`${p.weight} kg`} /> : null}
              {/* How her day goes: the WHO activity level behind her daily calories; a tap saves at once */}
              <View style={s.gap10}>
                <Text style={s.rowLabel}>{t.myDay}</Text>
                <View style={s.chips}>
                  {(['light', 'moderate', 'vigorous'] as const).map((x) => (
                    <PressScale key={x} onPress={() => moving(x)} role="checkbox" checked={p.activity === x} label={t.myDays[x]}
                      style={[s.chip, p.activity === x && s.chipOn]}>
                      {p.activity === x && <Icon name="check" size={14} color={c.roseD} />}
                      <Text style={[s.chipText, p.activity === x && s.chipTextOn]}>{t.myDays[x]}</Text>
                    </PressScale>
                  ))}
                </View>
                {p.need ? <Text style={s.hint}>{t.myNeed(p.need)}</Text> : null}
              </View>
              <View style={s.gap10}>
                <Text style={s.rowLabel}>{t.supplements}</Text>
                <View style={s.chips}>
                  {/* Hers (folic acid, vitamin E…) show too: a tap removes one; she adds her own on Ghar */}
                  {supplementOrder([...SUPPLEMENTS, ...(p.supplements ?? [])]).map((x) => {
                    const on = !!p.supplements?.includes(x);
                    const label = (t.tablets as Record<string, string>)[x] ?? capital(x);
                    return (
                      <PressScale key={x} onPress={() => tablet(x)} role="checkbox" checked={on} label={label} style={[s.chip, on && s.chipOn]}>
                        {on && <Icon name="check" size={14} color={c.roseD} />}
                        <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
                      </PressScale>
                    );
                  })}
                </View>
              </View>
              <PressScale onPress={() => router.push('/talk')} style={s.linkRow} label={t.tell}>
                <Icon name="mic" size={18} color={c.roseD} />
                <View style={s.fill}>
                  <Text style={s.linkText}>{t.tell}</Text>
                  <Text style={s.hint}>{t.tellSub}</Text>
                </View>
                <Icon name="chevron" size={18} color={c.muted} />
              </PressScale>
            </Section>

            {/* Her trusted person */}
            <Section i={3} icon="phone" tint={c.sand} ink={c.muted} title={t.person} rise={rise}
              action={editing === 'person' ? undefined : { label: p.person ? t.edit : t.addPerson, onPress: () => setEditing('person') }}>
              {editing === 'person' ? (
                <PersonForm t={t} start={p.person ?? null} onCancel={() => setEditing(null)}
                  onSave={(r, n, ph) => save(setPerson(r, n, ph))} onRemove={p.person ? () => save(setPerson('', '', '')) : undefined} />
              ) : p.person ? (
                <>
                  <Row label={t.rel[p.person.relation] ?? t.rel.other} value={p.person.name ? capital(p.person.name) : '—'} />
                  <Row label={hi ? 'नंबर' : 'Number'} value={pretty(p.person.phone)} />
                </>
              ) : (
                <Text style={s.value}>{t.noPerson}</Text>
              )}
              <Text style={s.hint}>{t.personSub}</Text>
            </Section>

            {/* What Sakhi remembers about her food */}
            <Section i={4} icon="bowl" tint={c.noteYellow} ink={c.goldInk} title={t.food} rise={rise}>
              {p.diet && <Row label={hi ? 'खाना' : 'Diet'} value={t.diet[p.diet] ?? p.diet} />}
              {remembered.length ? (
                <>
                  <Text style={s.hint}>{t.foodSub}</Text>
                  <View style={s.chips}>
                    {remembered.map((x) => (
                      <PressScale key={`${x.kind}:${x.item}`} label={t.forget(x.label)} onPress={() => forget(x.kind, x.item)}
                        style={s.chip}>
                        <Text style={s.chipText}>{x.label}</Text>
                        <Icon name="close" size={14} color={c.muted} />
                      </PressScale>
                    ))}
                  </View>
                </>
              ) : (
                <Text style={s.hint}>{t.noFood}</Text>
              )}
            </Section>

            {/* Settings */}
            <Section i={5} icon="sparkle" tint={c.sand} ink={c.muted} title={t.settings} rise={rise}>
              <View style={s.setting}>
                <Text style={[s.label, s.fill]}>{t.language}</Text>
                <LangPill />
              </View>
              <View style={s.setting}>
                <Text style={[s.label, s.fill]}>{t.dark}</Text>
                <NightToggle />
              </View>
              <PressScale onPress={() => share(!p.tell_mood)} role="switch" checked={!!p.tell_mood} label={t.share} style={s.setting}>
                <Text style={[s.label, s.fill]}>{t.share}</Text>
                <Toggle on={!!p.tell_mood} />
              </PressScale>
              {saveFailed && <Text style={s.fail}>{t.failed}</Text>}
            </Section>

            {/* Help and privacy */}
            <Section i={6} icon="shield" tint={c.redL} ink={c.redInk} title={t.help} rise={rise}>
              <PressScale onPress={() => router.push('/madad')} style={s.linkRow} label={t.numbers}>
                <Icon name="phone" size={18} color={c.redInk} />
                <View style={s.fill}>
                  <Text style={s.label}>{t.numbers}</Text>
                  <Text style={s.hint}>{t.numbersSub}</Text>
                </View>
                <Icon name="chevron" size={18} color={c.muted} />
              </PressScale>
              <PressScale onPress={() => confirm(t.del, t.delQ, t.delYes, t.cancel, () => { deleteEverything().catch(() => setSaveFailed(true)); })}
                style={s.linkRow} label={t.del}>
                <Icon name="close" size={18} color={c.red} />
                <View style={s.fill}>
                  <Text style={[s.label, { color: c.redInk }]}>{t.del}</Text>
                  <Text style={s.hint}>{t.delSub}</Text>
                </View>
              </PressScale>
            </Section>

            {/* Log out, last */}
            <Animated.View style={rise(7)}>
              <PressScale onPress={() => confirm(t.out, t.outQ, t.out, t.cancel, () => { logOut(); })} style={s.outBtn} label={t.out}>
                <Text style={s.outText}>{t.out}</Text>
              </PressScale>
            </Animated.View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// One card on her profile: an icon in a soft circle, a heading, and its rows.
function Section({ i, icon, tint, ink, title, rise, action, children }: {
  i: number; icon: IconName; tint: string; ink: string; title: string;
  rise: (i: number) => unknown; action?: { label: string; onPress: () => void }; children: React.ReactNode;
}) {
  return (
    <Animated.View style={[s.card, s.gap10, rise(i) as object]}>
      <View style={s.sectionHead}>
        <View style={[s.sectionIcon, { backgroundColor: tint }]}>
          <Icon name={icon} size={18} color={ink} />
        </View>
        <Text style={[s.h2, s.fill]} accessibilityRole="header">{title}</Text>
        {action && (
          <PressScale onPress={action.onPress} label={`${action.label}: ${title}`} style={s.editBtn}>
            <Text style={s.editText}>{action.label}</Text>
          </PressScale>
        )}
      </View>
      {children}
    </Animated.View>
  );
}

type Words = (typeof T)['en'];

// Her baby's name: one box, Save and Cancel.
function BabyForm({ t, start, onSave, onCancel }: { t: Words; start: string; onSave: (n: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(start);
  const ok = name.trim().length > 0;
  return (
    <View style={s.gap10}>
      <Text style={s.rowLabel}>{t.babyName}</Text>
      <TextInput value={name} onChangeText={setName} placeholder={t.babyPh} placeholderTextColor={c.faint} maxLength={40}
        autoCapitalize="words" accessibilityLabel={t.babyName} selectionColor={c.pink3} cursorColor={c.rose} style={s.input}
        onSubmitEditing={() => ok && onSave(name.trim())} />
      <FormButtons t={t} ok={ok} onSave={() => onSave(name.trim())} onCancel={onCancel} />
    </View>
  );
}

// Her trusted person: who they are, their name, their +91 number (the same rule as the first run and the server).
const RELATIONS: Relation[] = ['husband', 'mother', 'mother_in_law', 'sister', 'friend', 'doctor', 'other'];
const MOBILE = /^[6-9]\d{9}$/;
function PersonForm({ t, start, onSave, onCancel, onRemove }: {
  t: Words; start: P['person'] | null; onSave: (r: Relation, n: string, phone: string) => void; onCancel: () => void;
  onRemove?: () => void;
}) {
  const [rel, setRel] = useState<Relation | null>(start?.relation ?? null);
  const [name, setName] = useState(start?.name ?? '');
  const [digits, setDigits] = useState(start?.phone?.replace(/^\+91/, '') ?? '');
  const [touched, setTouched] = useState(false);
  const phoneOk = MOBILE.test(digits);
  const ok = !!rel && phoneOk;
  return (
    <View style={s.gap10}>
      <Text style={s.rowLabel}>{t.who}</Text>
      <View style={s.chips}>
        {RELATIONS.map((r) => (
          <PressScale key={r} onPress={() => setRel(r)} role="checkbox" checked={rel === r} style={[s.chip, rel === r && s.chipOn]}>
            {rel === r && <Icon name="check" size={14} color={c.roseD} />}
            <Text style={[s.chipText, rel === r && s.chipTextOn]}>{t.rel[r]}</Text>
          </PressScale>
        ))}
      </View>
      <Text style={s.rowLabel}>{t.theirName}</Text>
      <TextInput value={name} onChangeText={setName} placeholder={t.theirPh} placeholderTextColor={c.faint} maxLength={40}
        autoCapitalize="words" accessibilityLabel={t.theirName} selectionColor={c.pink3} cursorColor={c.rose} style={s.input} />
      <Text style={s.rowLabel}>{t.theirPhone}</Text>
      <View style={[s.phoneBox, touched && digits.length > 0 && !phoneOk && s.boxErr]}>
        <Text style={s.prefix}>+91</Text>
        <TextInput value={digits} onChangeText={(v) => setDigits(v.replace(/\D/g, '').slice(0, 10))} onBlur={() => setTouched(true)}
          placeholder="98765 43210" placeholderTextColor={c.faint} keyboardType="number-pad" maxLength={10}
          accessibilityLabel={t.theirPhone} selectionColor={c.pink3} cursorColor={c.rose} style={[s.input, s.phoneInput]} />
      </View>
      {touched && digits.length > 0 && !phoneOk && <Text style={s.fail}>{t.badPhone}</Text>}
      <FormButtons t={t} ok={ok} onSave={() => rel && onSave(rel, name.trim(), `+91${digits}`)} onCancel={onCancel} />
      {onRemove && (
        <PressScale onPress={onRemove} style={s.removeBtn}>
          <Text style={[s.hint, { color: c.redInk }]}>{t.remove}</Text>
        </PressScale>
      )}
    </View>
  );
}

function FormButtons({ t, ok, onSave, onCancel }: { t: Words; ok: boolean; onSave: () => void; onCancel: () => void }) {
  return (
    <View style={s.formButtons}>
      <PressScale onPress={onCancel} style={[s.formBtn, s.formQuiet]} outer={s.fill}>
        <Text style={s.formQuietText}>{t.cancel}</Text>
      </PressScale>
      <PressScale onPress={onSave} disabled={!ok} style={[s.formBtn, s.formMain, !ok && s.off]} outer={s.fill}>
        <Text style={s.formMainText}>{t.save}</Text>
      </PressScale>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.value}>{value}</Text>
    </View>
  );
}

// An on/off switch: sage when on. The colour and the knob move over 180 ms.
function Toggle({ on }: { on: boolean }) {
  return (
    <View style={[mo.track, on && mo.trackOn]} aria-hidden>
      <View style={[mo.knob, on && mo.knobOn]} />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 56 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sand },
  title: { fontFamily: f.bold, fontSize: 22, color: c.ink },
  body: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  me: { alignItems: 'center', gap: 4, paddingVertical: 12 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  avatarText: { fontFamily: f.bold, fontSize: 30, color: c.roseD },
  name: { fontFamily: f.bold, fontSize: 22, lineHeight: 28, color: c.ink, textAlign: 'center' },
  sub: { fontFamily: f.medium, fontSize: 14, color: c.muted },
  card: { ...cardBox, padding: 16 },
  gap10: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  h2: { fontFamily: f.semi, fontSize: 17, color: c.ink },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 28 },
  rowLabel: { width: 130, fontFamily: f.medium, fontSize: 14, color: c.muted },
  value: { flex: 1, fontFamily: f.semi, fontSize: 14, lineHeight: 20, color: c.ink },
  label: { fontFamily: f.semi, fontSize: 15, color: c.ink },
  hint: { fontFamily: f.regular, fontSize: 13, lineHeight: 18, color: c.muted },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10 },
  linkText: { fontFamily: f.semi, fontSize: 15, color: c.roseD },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: 999,
    backgroundColor: c.sand, borderWidth: 1, borderColor: c.border,
  },
  chipText: { fontFamily: f.medium, fontSize: 14, color: c.ink },
  fail: { fontFamily: f.medium, fontSize: 14, color: c.redInk },
  softBtn: { minHeight: 48, borderRadius: 14, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  softText: { fontFamily: f.semi, fontSize: 15, color: c.roseD },
  editBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: c.blush, justifyContent: 'center' },
  editText: { fontFamily: f.semi, fontSize: 13, color: c.roseD },
  input: {
    minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingHorizontal: 12,
    fontFamily: f.semi, fontSize: 16, color: c.ink, ...NO_RING,
  },
  phoneBox: { flexDirection: 'row', alignItems: 'stretch', borderRadius: 12, borderWidth: 1, borderColor: c.border, overflow: 'hidden' },
  boxErr: { borderColor: c.red },
  prefix: { fontFamily: f.semi, fontSize: 16, color: c.muted, backgroundColor: c.sand, paddingHorizontal: 12, textAlignVertical: 'center', lineHeight: 46 },
  phoneInput: { flex: 1, borderWidth: 0, borderRadius: 0, letterSpacing: 1 },
  chipOn: { backgroundColor: c.blush, borderColor: c.roseD },
  chipTextOn: { color: c.roseD },
  formButtons: { flexDirection: 'row', gap: 10 },
  formBtn: { minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  formQuiet: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
  formQuietText: { fontFamily: f.semi, fontSize: 15, color: c.muted },
  formMain: { backgroundColor: c.rose },
  formMainText: { fontFamily: f.semi, fontSize: 15, color: c.onRose },
  off: { opacity: 0.45 },
  removeBtn: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  outBtn: {
    minHeight: 54, borderRadius: 999, borderWidth: 1.5, borderColor: c.roseD, alignItems: 'center', justifyContent: 'center',
    marginTop: 4,
  },
  outText: { fontFamily: f.semi, fontSize: 16, color: c.roseD },
}));

// Not themed: one entrance for both schemes, so switching light / dark doesn't play it again.
const enter = css.create({
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards',
  },
});
const mo = themed(() => css.create({
  track: {
    width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: c.switchOff, justifyContent: 'center',
    transitionProperty: 'backgroundColor', transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  trackOn: { backgroundColor: c.sage },
  knob: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: c.card, transform: [{ translateX: 0 }],
    transitionProperty: 'transform', transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  knobOn: { transform: [{ translateX: 20 }] },
}));
