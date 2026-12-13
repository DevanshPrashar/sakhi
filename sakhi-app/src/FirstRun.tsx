import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { currentLogin, logOut, saveFirstRun, type FirstRun as Answers, type Relation } from './api';
import { c, f, themed } from './theme';
import { buzz, CSS_EASE_OUT, Icon, type IconName, type Lang, NO_RING, PressScale, Tick, useLang } from './ui';

// The first run (plan/03): eight questions, one per screen (* = she may skip), then her consent, then
// "Sab taiyaar" with "Badlo" on each answer. Back works on every step and keeps her answers.
// Her answers give Sakhi context (plan/01): they reach the prompts that write words, never safety or the mood score.
// ponytail: tap only. Sakhi reading each question aloud and answering by voice come next.

type Problem = 'bp' | 'low_blood' | 'sugar' | 'tear' | 'bleeding' | 'thyroid' | 'other';
const PROBLEMS = ['bp', 'low_blood', 'sugar', 'tear', 'bleeding', 'thyroid', 'other', 'none'] as const;
type Step = 'days' | 'birth' | 'first' | 'problems' | 'baby' | 'weight' | 'move' | 'feeding' | 'person' | 'consent' | 'summary';
// 8: her trusted person, who Sakhi helps her tell when it is serious. Anyone she chooses (husband, family, a friend,
// her doctor, an ASHA if one visits): there is no ASHA directory for India, and most city mothers have none.
// 13 Dec, Divya: six pages, not nine (little time to show it): "first baby?" and the trusted person are gone (her person
// is added or changed on her profile), and how her day goes sits under her weight and age. 'first', 'move' and 'person'
// stay as types for the summary and old drafts, but are never shown.
const QUESTIONS: Step[] = ['days', 'birth', 'problems', 'baby', 'weight', 'feeding'];
const STEPS: Step[] = [...QUESTIONS, 'consent', 'summary'];
const SKIPPABLE: Step[] = ['problems', 'baby', 'weight'];
// What "skip" clears on each skippable step.
const CLEAR: Partial<Record<Step, Partial<Draft>>> = {
  problems: { problems: [], problemsOther: '' }, baby: { sex: null, babyName: '' }, weight: { kg: '', momKg: '', momAge: '', move: null }, move: { move: null },
  person: { relation: null, personName: '', personPhone: '' },
};
// The picture for each step, on a white disc in the rose header.
const STEP_ICON: Record<Step, IconName> = {
  days: 'calendar', birth: 'heart', first: 'baby', problems: 'shield', baby: 'baby', weight: 'plus', move: 'clock', feeding: 'heart',
  person: 'phone', consent: 'shield', summary: 'check',
};
const RELATIONS: Relation[] = ['husband', 'mother', 'mother_in_law', 'sister', 'friend', 'doctor', 'asha', 'other'];
type Unit = 'din' | 'hafte' | 'mahine';
const PER: Record<Unit, number> = { din: 1, hafte: 7, mahine: 30 };
const MAX_DAYS = 1100; // the server's limit: three years
const MOBILE = /^[6-9]\d{9}$/;

const T = {
  en: {
    back: 'Back',
    of: (i: number, n: number) => `Step ${i} of ${n}`,
    next: 'Continue',
    skip: 'Skip',
    days: {
      q: 'When was your delivery?',
      why: "Sakhi will count your days, and remind you of your baby's vaccines.",
      label: 'How long ago?',
      units: { din: 'days', hafte: 'weeks', mahine: 'months' },
      today: 'That is today',
      on: (d: string) => `That is ${d}`,
      tooOld: 'Not more than three years',
      less: 'Less',
      more: 'More',
    },
    birth: {
      q: 'How was your delivery?',
      why: 'If you had an operation, Sakhi will talk about stitches and rest first.',
      normal: ['Normal', 'Without an operation'],
      operation: ['By operation', 'A major operation, C-section'],
    },
    first: {
      q: 'Is this your first baby?',
      why: 'If it is your first time, Sakhi will explain everything from the start.',
      yes: ['Yes, my first baby', ''],
      no: ['No, I have had a baby before', ''],
    },
    problems: {
      q: 'Did you have any problem in pregnancy or delivery?',
      why: 'Sakhi will fit her advice to you. You can choose more than one.',
      bp: ['High BP', 'High blood pressure'],
      low_blood: ['Low blood', 'Anaemia, low Hb'],
      sugar: ['Sugar', 'Diabetes'],
      tear: ['Stitches below', 'An episiotomy cut or a tear in a normal delivery'],
      bleeding: ['Heavy bleeding after delivery', 'Needed a drip, medicine or blood'],
      thyroid: ['Thyroid', 'A thyroid problem or thyroid tablets'],
      other: ['Something else', 'Something rare? Write it in your own words'],
      none: ['None of these', ''],
      otherLabel: 'What happened?',
      otherPh: 'In your own words',
    },
    baby: {
      q: 'Is it a girl or a boy?',
      why: 'Sakhi will talk about your baby by name.',
      girl: ['Girl', ''],
      boy: ['Boy', ''],
      name: "Baby's name",
      namePh: 'If you have chosen one',
    },
    weight: {
      q: 'Weight and age',
      why: 'Yours set how much you need to eat each day (WHO method).',
      age: 'Your age',
      ageUnit: 'years',
      ageBad: 'Enter your age in years, between 14 and 55',
      mom: 'Your weight',
      momBad: 'Enter between 30 and 150 kg',
      momSwap: "This looks like your baby's weight: put it in the baby's box below",
      label: "Baby's weight at birth",
      bad: 'Enter between 0.5 and 6 kg',
      swap: 'This looks like your own weight: put it in your box above',
    },
    move: {
      q: 'How does your day usually go?',
      why: 'With your weight, this works out how much you need to eat (the WHO method). You can change it later.',
      light: ['Mostly resting or sitting', 'Most new mothers, in the first weeks'],
      moderate: ['On my feet a fair bit', 'Housework, walking, going out'],
      vigorous: ['Very active', 'Heavy work for much of the day'],
    },
    feeding: {
      q: 'How are you feeding your baby?',
      why: "Every mother's milk and every baby is different. There's no right answer, and you can change it later.",
      breast_only: ['Only my milk', ''],
      expressed: ['My milk, from a bottle or spoon', 'I express my milk'],
      formula_too: ['My milk and formula', 'Some of each'],
      mostly_formula: ['Mostly formula', ''],
    },
    person: {
      q: 'Who should Sakhi tell if you need help?',
      why: 'If there is a danger sign, Sakhi gets a message ready for them. You send it yourself, on WhatsApp or SMS.',
      rel: {
        husband: 'Husband', mother: 'Mother', mother_in_law: 'Mother-in-law', sister: 'Sister', friend: 'Friend',
        doctor: 'My doctor', asha: 'ASHA didi', other: 'Someone else',
      },
      name: 'Their name',
      namePh: 'For example: Ravi',
      phone: 'Their number',
      phoneHint: 'Their WhatsApp or mobile number',
      badPhone: 'A 10-digit number starting with 6, 7, 8 or 9',
    },
    consent: {
      q: 'Your permission',
      why: 'Sakhi keeps your information only to look after you.',
      must: 'Required',
      remember: ['Sakhi remembers you', "So she doesn't ask everything again each time."],
      danger: ['If there is a danger sign, Sakhi gives you 108, the nearest hospital, and a message for your person', 'For your safety. This always happens.'],
      mood: ['After a hard check-in, offer to tell my person', 'Your choice. You always see the message and send it yourself.'],
      promises: ['Your number is never given to anyone else.', 'Sakhi is not a doctor. She does not give medicines or doses.'],
      ok: 'Yes, okay',
    },
    summary: {
      q: 'All set',
      why: 'This is what Sakhi knows about you. If anything is wrong, change it.',
      change: 'Change',
      name: 'Name',
      days: 'Delivery',
      birth: 'How',
      first: 'First baby',
      problems: 'Problems',
      baby: 'Baby',
      weight: 'Birth weight',
      momWeight: 'Your weight',
      move: 'Your day',
      feeding: 'Feeding',
      person: 'Tell in an emergency',
      mood: 'Check-in shared with them',
      yes: 'Yes',
      no: 'No',
      skipped: 'Not given',
      noneOf: 'None',
      ago: (d: number) => (d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`),
      go: 'Start',
      offline: "Can't reach Sakhi's server. Check your internet and tap again.",
    },
  },
  hi: {
    back: 'पीछे',
    of: (i: number, n: number) => `${n} में से ${i}`,
    next: 'आगे चलो',
    skip: 'छोड़ दो',
    days: {
      q: 'डिलीवरी कब हुई?',
      why: 'इससे सखी आपका दिन गिनेगी, और बच्चे के टीके याद दिलाएगी।',
      label: 'कितने पहले?',
      units: { din: 'दिन', hafte: 'हफ़्ते', mahine: 'महीने' },
      today: 'यानी आज',
      on: (d: string) => `यानी ${d} को`,
      tooOld: 'तीन साल से ज़्यादा नहीं',
      less: 'कम करो',
      more: 'बढ़ाओ',
    },
    birth: {
      q: 'डिलीवरी कैसे हुई?',
      why: 'ऑपरेशन हुआ हो तो सखी टाँकों और आराम की बात पहले करेगी।',
      normal: ['नॉर्मल', 'बिना ऑपरेशन के'],
      operation: ['ऑपरेशन से', 'बड़ा ऑपरेशन, सी-सेक्शन'],
    },
    first: {
      q: 'क्या यह आपका पहला बच्चा है?',
      why: 'पहली बार हो तो सखी हर बात शुरू से समझाएगी।',
      yes: ['हाँ, पहला बच्चा', ''],
      no: ['नहीं, पहले भी है', ''],
    },
    problems: {
      q: 'प्रेग्नेंसी या डिलीवरी में कोई दिक्कत हुई?',
      why: 'इससे सखी की सलाह आपके हिसाब से होगी। एक से ज़्यादा चुन सकती हो।',
      bp: ['बीपी ज़्यादा', 'हाई ब्लड प्रेशर'],
      low_blood: ['खून की कमी', 'एनीमिया, एचबी कम'],
      sugar: ['शुगर', 'डायबिटीज़'],
      tear: ['नीचे टाँके', 'नॉर्मल डिलीवरी में चीरा (एपिसियोटॉमी) या फटना'],
      bleeding: ['डिलीवरी के बाद बहुत ख़ून बहा', 'ड्रिप, दवा या ख़ून चढ़ाना पड़ा'],
      thyroid: ['थायरॉइड', 'थायरॉइड की दिक्कत या थायरॉइड की गोली'],
      other: ['कुछ और', 'कुछ अलग हुआ? अपने शब्दों में लिखो'],
      none: ['इनमें से कोई नहीं', ''],
      otherLabel: 'क्या हुआ था?',
      otherPh: 'अपने शब्दों में',
    },
    baby: {
      q: 'लड़की है या लड़का?',
      why: 'सखी आपके बच्चे की बात उसके नाम से करेगी।',
      girl: ['लड़की', ''],
      boy: ['लड़का', ''],
      name: 'बच्चे का नाम',
      namePh: 'अगर रखा है',
    },
    weight: {
      q: 'वज़न और उम्र',
      why: 'इनसे पता चलता है कि आपको रोज़ कितना खाना चाहिए (WHO का तरीका)।',
      age: 'आपकी उम्र',
      ageUnit: 'साल',
      ageBad: 'अपनी उम्र सालों में लिखिए, 14 से 55 के बीच',
      mom: 'आपका वज़न',
      momBad: '30 से 150 किलो के बीच लिखिए',
      momSwap: 'ये बच्चे का वज़न लगता है: इसे नीचे बच्चे वाले खाने में लिखिए',
      label: 'जन्म के समय बच्चे का वज़न',
      bad: '0.5 से 6 किलो के बीच लिखिए',
      swap: 'ये आपका वज़न लगता है: इसे ऊपर अपने खाने में लिखिए',
    },
    move: {
      q: 'आपका दिन आमतौर पर कैसा जाता है?',
      why: 'आपके वज़न के साथ, इससे पता चलता है कि आपको रोज़ कितना खाना चाहिए (WHO का तरीका)। बाद में बदल भी सकती हो।',
      light: ['ज़्यादातर आराम या बैठे रहना', 'पहले हफ़्तों में ज़्यादातर माँओं का'],
      moderate: ['काफ़ी चलना-फिरना', 'घर का काम, चलना, बाहर जाना'],
      vigorous: ['बहुत ज़्यादा मेहनत', 'दिन के ज़्यादातर हिस्से भारी काम'],
    },
    feeding: {
      q: 'बच्चे को कैसे पिला रही हो?',
      why: 'हर माँ का दूध और हर बच्चा अलग होता है। कोई जवाब गलत नहीं, और बाद में बदल भी सकती हो।',
      breast_only: ['सिर्फ़ मेरा दूध', ''],
      expressed: ['मेरा दूध, बोतल या चम्मच से', 'मैं दूध निकालकर देती हूँ'],
      formula_too: ['मेरा दूध और फ़ॉर्मूला', 'दोनों थोड़ा-थोड़ा'],
      mostly_formula: ['ज़्यादातर फ़ॉर्मूला', ''],
    },
    person: {
      q: 'मदद की ज़रूरत हो तो सखी किसे बताए?',
      why: 'ख़तरे का निशान हो तो सखी उनके लिए संदेश तैयार कर देगी। भेजोगी आप ख़ुद, WhatsApp या SMS से।',
      rel: {
        husband: 'पति', mother: 'माँ', mother_in_law: 'सास', sister: 'बहन', friend: 'सहेली',
        doctor: 'मेरे डॉक्टर', asha: 'आशा दीदी', other: 'कोई और',
      },
      name: 'उनका नाम',
      namePh: 'जैसे: रवि',
      phone: 'उनका नंबर',
      phoneHint: 'उनका WhatsApp या मोबाइल नंबर',
      badPhone: '10 अंक का नंबर, 6, 7, 8 या 9 से शुरू',
    },
    consent: {
      q: 'आपकी इजाज़त',
      why: 'सखी आपकी जानकारी सिर्फ़ आपकी देखभाल के लिए रखती है।',
      must: 'ज़रूरी',
      remember: ['सखी आपको याद रखे', 'ताकि हर बार सब दोबारा न पूछे।'],
      danger: ['ख़तरे का निशान हो तो सखी 108, पास का अस्पताल, और आपके अपने के लिए संदेश देगी', 'आपकी हिफ़ाज़त के लिए। यह हमेशा होता है।'],
      mood: ['मन की जाँच भारी निकले तो उन्हें बताने का पूछना', 'आपकी मर्ज़ी। संदेश आप हमेशा देखोगी और ख़ुद भेजोगी।'],
      promises: ['आपका नंबर किसी और को नहीं दिया जाता।', 'सखी डॉक्टर नहीं है। दवाई या डोज़ नहीं बताती।'],
      ok: 'हाँ, ठीक है',
    },
    summary: {
      q: 'सब तैयार',
      why: 'सखी आपके बारे में यह जानती है। कुछ ग़लत हो तो बदलो।',
      change: 'बदलो',
      name: 'नाम',
      days: 'डिलीवरी',
      birth: 'कैसे हुई',
      first: 'पहला बच्चा',
      problems: 'दिक्कत',
      baby: 'बच्चा',
      weight: 'जन्म का वज़न',
      momWeight: 'आपका वज़न',
      move: 'आपका दिन',
      feeding: 'दूध',
      person: 'ज़रूरत में किसे बताएँ',
      mood: 'मन की जाँच उन्हें',
      yes: 'हाँ',
      no: 'नहीं',
      skipped: 'नहीं बताया',
      noneOf: 'कोई नहीं',
      ago: (d: number) => (d === 0 ? 'आज' : d === 1 ? 'कल' : `${d} दिन पहले`),
      go: 'शुरू करो',
      offline: 'सखी के सर्वर से जुड़ नहीं पा रहे। इंटरनेट देखकर फिर से दबाइए।',
    },
  },
};

type Draft = {
  n: string; // how long ago, as she typed it, in `unit`s
  unit: Unit;
  birth: Answers['birth'] | null;
  first: boolean | null;
  problems: (Problem | 'none')[]; // empty: not answered (skipped)
  problemsOther: string; // "Something else", in her own words
  sex: 'girl' | 'boy' | null;
  babyName: string;
  kg: string;
  momKg: string; // hers, for her daily calories (energy.py); the baby's is kg
  momAge: string;
  move: 'light' | 'moderate' | 'vigorous' | null;
  feeding: Answers['feeding'] | null;
  relation: Relation | null;
  personName: string;
  personPhone: string; // 10 digits, without +91
  tellMood: boolean;
};

const daysOf = (d: Draft) => {
  const n = parseInt(d.n, 10);
  return Number.isFinite(n) && n >= 0 ? n * PER[d.unit] : null;
};
const num = (v: string) => {
  if (!v.trim()) return null;
  const k = parseFloat(v.replace(',', '.'));
  return Number.isFinite(k) ? k : NaN; // NaN: typed but not a number
};
const kgOf = (d: Draft) => num(d.kg);
const kgOk = (k: number | null) => k === null || (k >= 0.5 && k <= 6);
// Hers: the ranges don't overlap, so a swapped pair (her 58 in the baby's box) can't be saved
const momOf = (d: Draft) => num(d.momKg);
const momOk = (k: number | null) => k === null || (k >= 30 && k <= 150);
const ageOf = (d: Draft) => num(d.momAge);
const ageOk = (k: number | null) => k === null || (Number.isInteger(k) && k >= 14 && k <= 55);

function answered(step: Step, d: Draft) {
  const days = daysOf(d);
  switch (step) {
    case 'days': return days !== null && days <= MAX_DAYS;
    case 'birth': return d.birth !== null;
    case 'first': return d.first !== null;
    case 'feeding': return d.feeding !== null;
    case 'problems': return !d.problems.includes('other') || d.problemsOther.trim() !== '';
    case 'weight': return kgOk(kgOf(d)) && momOk(momOf(d)) && ageOk(ageOf(d));
    case 'person': return d.relation === null || MOBILE.test(d.personPhone); // a person needs a number to message
    default: return true; // the skippable ones, consent and the summary
  }
}

function toAnswers(d: Draft): Answers {
  const kg = kgOf(d);
  return {
    days: daysOf(d)!,
    birth: d.birth!,
    first_baby: d.first, // not asked any more (13 Dec): null
    problems: d.problems.length === 0 ? null : d.problems.includes('none') ? [] : (d.problems as Problem[]),
    problems_other: (d.problems.includes('other') && d.problemsOther.trim()) || null,
    baby_sex: d.sex,
    baby_name: d.babyName.trim() || null,
    birth_kg: kg !== null && kgOk(kg) ? Math.round(kg * 100) / 100 : null,
    mother_kg: momOf(d) !== null && momOk(momOf(d)) ? Math.round(momOf(d)! * 10) / 10 : null,
    mother_age: ageOf(d) !== null && ageOk(ageOf(d)) ? ageOf(d) : null,
    activity: d.move,
    feeding: d.feeding!,
    person_relation: d.relation,
    person_name: (d.relation && d.personName.trim()) || null,
    person_phone: d.relation && MOBILE.test(d.personPhone) ? `+91${d.personPhone}` : null,
    consent: { remember: true, tell_mood: d.relation !== null && d.tellMood },
  };
}

// "16 November" (or "16 नवंबर"): the day the delivery was, so she can check the number she typed.
function dateAgo(days: number, l: Lang) {
  const at = new Date();
  at.setDate(at.getDate() - days);
  return at.toLocaleDateString(l === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

export default function FirstRun() {
  const lang = useLang();
  const t = T[lang];
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const login = currentLogin();
  const [d, setD] = useState<Draft>(() => ({
    n: login?.day != null ? String(login.day) : '', // Sakhi knows her days from a phone call
    unit: 'din',
    birth: null, first: null, problems: [], problemsOther: '', sex: null, babyName: '', kg: '', momKg: '', momAge: '', move: null, feeding: null,
    relation: null, personName: '', personPhone: '',
    tellMood: true,
  }));
  const [i, setI] = useState(0);
  const [fromSummary, setFromSummary] = useState(false); // "Badlo": come back to the summary after one answer
  const [busy, setBusy] = useState(false);
  // The keyboard up (13 Dec: on a phone it covered the boxes for names and numbers): the icon, the line under the
  // question and Skip step aside, and the box she tapped scrolls into view.
  const [kb, setKb] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const up = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setKb(true));
    const down = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(false));
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      const box = TextInput.State.currentlyFocusedInput();
      if (box && content.current)
        box.measureLayout(content.current, (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - 48), animated: true }), () => {});
    });
    return () => {
      up.remove();
      down.remove();
      shown.remove();
    };
  }, []);
  const [failed, setFailed] = useState(false);
  const step = STEPS[i];
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  const back = () => {
    if (fromSummary) {
      setFromSummary(false);
      setI(STEPS.indexOf('summary'));
    } else if (i === 0) logOut(); // a wrong number: back to Login, nothing saved yet
    else setI(i - 1);
  };
  const next = () => {
    buzz('step');
    if (fromSummary) {
      setFromSummary(false);
      setI(STEPS.indexOf('summary'));
    } else setI(i + 1);
  };
  const skip = () => {
    set(CLEAR[step] ?? {});
    next();
  };
  const change = (s: Step) => {
    setFromSummary(true);
    setI(STEPS.indexOf(s));
  };
  const save = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await saveFirstRun(toAnswers(d), lang); // the layout moves on to Ghar
      buzz('tick');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  // Android's back button walks back through the steps, the same as the arrow.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  });

  const q = QUESTIONS.indexOf(step); // -1 on consent and summary
  const ok = answered(step, d);
  const skippable = SKIPPABLE.includes(step) && !fromSummary;
  const head = step === 'summary' ? t.summary : step === 'consent' ? t.consent : t[step as Exclude<Step, 'consent' | 'summary'>];

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      {/* The header (the onboarding design): back, "Step 3 of 8" over a segmented bar, then the question, centred */}
      <View style={[s.head, { paddingTop: insets.top + 8 }]}>
        <View style={s.top}>
          <PressScale onPress={back} label={t.back} style={s.backBtn}>
            <Icon name="back" size={22} color={c.ink} />
          </PressScale>
          <Text style={s.count} accessibilityLiveRegion="polite">{q >= 0 ? t.of(q + 1, QUESTIONS.length) : ''}</Text>
          <View style={s.spacer} />
        </View>
        {q >= 0 && (
          <View style={s.segments} accessible accessibilityLabel={t.of(q + 1, QUESTIONS.length)}>
            {QUESTIONS.map((_, i) => (
              <Animated.View key={i} style={[mo.seg, i <= q && mo.segOn]} />
            ))}
          </View>
        )}
        <Animated.View key={step} style={[s.qBlock, still ? null : mo.rise]}>
          {!kb && (
            <View style={s.badge}>
              <Icon name={STEP_ICON[step]} size={28} color={c.rose} />
            </View>
          )}
          <Text style={[s.q, kb && s.qSmall]} accessibilityRole="header">{head.q}</Text>
          {!kb && <Text style={s.why}>{head.why}</Text>}
        </Animated.View>
      </View>

      <KeyboardAvoidingView style={s.fill} behavior="padding">
        <ScrollView ref={scroll} key={step} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View ref={content}>

          <Animated.View style={[s.body, still ? null : [mo.rise, { animationDelay: '40ms' }]]}>
            {step === 'days' && <Days d={d} set={set} lang={lang} />}

            {step === 'birth' &&
              (['normal', 'operation'] as const).map((v) => (
                <Option key={v} text={t.birth[v]} on={d.birth === v} onPress={() => set({ birth: v })} />
              ))}

            {step === 'first' && (
              <>
                <Option text={t.first.yes} on={d.first === true} onPress={() => set({ first: true })} />
                <Option text={t.first.no} on={d.first === false} onPress={() => set({ first: false })} />
              </>
            )}

            {step === 'problems' &&
              PROBLEMS.map((v) => {
                const on = d.problems.includes(v);
                const toggle = () =>
                  set({
                    problems:
                      v === 'none'
                        ? on ? [] : ['none']
                        : on
                          ? d.problems.filter((x) => x !== v)
                          : [...d.problems.filter((x) => x !== 'none'), v],
                  });
                return <Option key={v} text={t.problems[v]} on={on} onPress={toggle} />;
              })}
            {step === 'problems' && d.problems.includes('other') && (
              <View style={s.field}>
                <Text style={s.label}>{t.problems.otherLabel}</Text>
                <TextInput
                  value={d.problemsOther}
                  onChangeText={(v) => set({ problemsOther: v })}
                  placeholder={t.problems.otherPh}
                  placeholderTextColor={c.muted}
                  accessibilityLabel={t.problems.otherLabel}
                  multiline
                  maxLength={120}
                  selectionColor={c.pink3}
                  cursorColor={c.rose}
                  style={[s.input, s.multi, !d.problemsOther && s.ph]}
                />
              </View>
            )}

            {step === 'baby' && (
              <>
                <View style={s.pair}>
                  {(['girl', 'boy'] as const).map((v) => (
                    <View key={v} style={s.fill}>
                      <Option text={t.baby[v]} on={d.sex === v} onPress={() => set({ sex: d.sex === v ? null : v })} />
                    </View>
                  ))}
                </View>
                <View style={s.field}>
                  <Text style={s.label}>{t.baby.name}</Text>
                  <TextInput
                    value={d.babyName}
                    onChangeText={(v) => set({ babyName: v })}
                    placeholder={t.baby.namePh}
                    placeholderTextColor={c.muted}
                    accessibilityLabel={t.baby.name}
                    autoCapitalize="words"
                    maxLength={40}
                    selectionColor={c.pink3}
                    cursorColor={c.rose}
                    style={[s.input, !d.babyName && s.ph]}
                  />
                </View>
              </>
            )}

            {/* Two boxes, hers first: each with its own picture, words and range, so the two are never swapped */}
            {step === 'weight' && (
              <>
                {/* Hers side by side, the baby's below: three boxes on one screen, and not swapped */}
                <View style={s.pair}>
                  <WeightBox icon="heart" label={t.weight.mom} value={d.momKg} placeholder="58"
                    onChange={(v) => set({ momKg: v })}
                    error={momOk(momOf(d)) ? null : kgOk(momOf(d)) ? t.weight.momSwap : t.weight.momBad} />
                  <WeightBox icon="calendar" label={t.weight.age} value={d.momAge} placeholder="28" unit={t.weight.ageUnit}
                    onChange={(v) => set({ momAge: v.replace(/\D/g, '').slice(0, 2) })}
                    error={ageOk(ageOf(d)) ? null : t.weight.ageBad} />
                </View>
                <WeightBox icon="baby" label={t.weight.label} value={d.kg} placeholder="2.8" onChange={(v) => set({ kg: v })}
                  error={kgOk(kgOf(d)) ? null : momOk(kgOf(d)) ? t.weight.swap : t.weight.bad} />
                {/* How her day goes, on the same page (13 Dec): with her weight it sets her daily need */}
                <Text style={s.subQ}>{t.move.q}</Text>
                {(['light', 'moderate', 'vigorous'] as const).map((v) => (
                  <Option key={v} text={t.move[v]} on={d.move === v} onPress={() => set({ move: d.move === v ? null : v })} />
                ))}
              </>
            )}

            {step === 'feeding' &&
              (['breast_only', 'expressed', 'formula_too', 'mostly_formula'] as const).map((v) => (
                <Option key={v} text={t.feeding[v]} on={d.feeding === v} onPress={() => set({ feeding: v })} />
              ))}

            {step === 'person' && (
              <>
                <View style={s.rels} accessibilityRole="radiogroup">
                  {RELATIONS.map((r) => (
                    <PressScale key={r} onPress={() => { if (d.relation !== r) buzz('tick'); set({ relation: r }); }}
                      role="checkbox" checked={d.relation === r} label={t.person.rel[r]}
                      style={[s.rel, d.relation === r && s.relOn]}>
                      <Text style={[s.relText, d.relation === r && s.relTextOn]}>{t.person.rel[r]}</Text>
                    </PressScale>
                  ))}
                </View>
                {d.relation && (
                  <>
                    <View style={s.field}>
                      <Text style={s.label}>{t.person.name}</Text>
                      <TextInput
                        value={d.personName}
                        onChangeText={(v) => set({ personName: v })}
                        placeholder={t.person.namePh}
                        placeholderTextColor={c.muted}
                        accessibilityLabel={t.person.name}
                        autoCapitalize="words"
                        maxLength={40}
                        selectionColor={c.pink3}
                        cursorColor={c.rose}
                        style={[s.input, !d.personName && s.ph]}
                      />
                    </View>
                    <View style={s.field}>
                      <Text style={s.label}>{t.person.phone}</Text>
                      <View style={[s.unitBox, d.personPhone.length === 10 && !ok && s.boxErr]}>
                        <Text style={s.prefix}>+91</Text>
                        <TextInput
                          value={d.personPhone}
                          onChangeText={(v) => set({ personPhone: v.replace(/\D/g, '').slice(0, 10) })}
                          placeholder="98765 43210"
                          placeholderTextColor={c.muted}
                          accessibilityLabel={t.person.phone}
                          keyboardType="number-pad"
                          autoComplete="tel"
                          selectionColor={c.pink3}
                          cursorColor={c.rose}
                          style={[s.input, s.unitInput, s.phoneInput, !d.personPhone && s.ph]}
                        />
                      </View>
                      <Text style={d.personPhone.length === 10 && !ok ? s.err : s.hint} accessibilityLiveRegion="polite">
                        {d.personPhone.length === 10 && !ok ? t.person.badPhone : t.person.phoneHint}
                      </Text>
                    </View>
                  </>
                )}
              </>
            )}

            {step === 'consent' && <Consent d={d} set={set} lang={lang} />}

            {step === 'summary' && <Summary d={d} lang={lang} name={login?.name ?? ''} onChange={change} />}
          </Animated.View>
          </View>
        </ScrollView>

        <View style={s.footer}>
          {failed && step === 'summary' && (
            <Text style={s.offline} accessibilityLiveRegion="polite">
              {t.summary.offline}
            </Text>
          )}
          {skippable && !kb && (
            <PressScale onPress={skip} label={t.skip} style={s.skip}>
              <Text style={s.skipText}>{t.skip}</Text>
            </PressScale>
          )}
          {step === 'summary' ? (
            <PressScale onPress={save} disabled={busy} label={t.summary.go} style={[s.cta, busy && s.ctaOff]}>
              {busy ? <ActivityIndicator color={c.roseD} /> : <Text style={s.ctaText}>{t.summary.go}</Text>}
            </PressScale>
          ) : (
            <PressScale
              onPress={next}
              disabled={!ok}
              label={step === 'consent' ? t.consent.ok : t.next}
              style={[s.cta, !ok && s.ctaOff]}
            >
              <Text style={[s.ctaText, !ok && s.ctaTextOff]}>{step === 'consent' ? t.consent.ok : t.next}</Text>
            </PressScale>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ---- 1 · Delivery kab hui? A number and a unit, and the date it works out to ----
function Days({ d, set, lang }: { d: Draft; set: (p: Partial<Draft>) => void; lang: Lang }) {
  const t = T[lang].days;
  const n = parseInt(d.n, 10);
  const days = daysOf(d);
  const bump = (by: number) => {
    buzz('step');
    set({ n: String(Math.max(0, (Number.isFinite(n) ? n : 0) + by)) });
  };
  return (
    <View style={s.field}>
      <Text style={s.label}>{t.label}</Text>
      <View style={s.stepper}>
        <PressScale onPress={() => bump(-1)} disabled={!(n > 0)} label={t.less} style={[s.round, !(n > 0) && s.roundOff]}>
          <Icon name="minus" size={24} color={c.rose} />
        </PressScale>
        <TextInput
          value={d.n}
          onChangeText={(v) => set({ n: v.replace(/\D/g, '').slice(0, 4) })}
          placeholder="0"
          placeholderTextColor={c.muted}
          accessibilityLabel={`${t.label} ${t.units[d.unit]}`}
          keyboardType="number-pad"
          selectionColor={c.pink3}
          cursorColor={c.rose}
          style={[s.input, s.bigNum, !d.n && s.ph]}
        />
        <PressScale onPress={() => bump(1)} label={t.more} style={s.round}>
          <Icon name="plus" size={24} color={c.rose} />
        </PressScale>
      </View>
      {/* Units are a switch: not animated */}
      <View style={s.units} accessibilityRole="radiogroup">
        {(['din', 'hafte', 'mahine'] as const).map((u) => (
          <PressScale
            key={u}
            onPress={() => set({ unit: u })}
            role="checkbox"
            checked={d.unit === u}
            label={t.units[u]}
            outer={s.fill}
            style={[s.unitChip, d.unit === u && s.unitChipOn]}
          >
            <Text style={[s.unitText, d.unit === u && s.unitTextOn]}>{t.units[u]}</Text>
          </PressScale>
        ))}
      </View>
      {days !== null && (
        <Text style={[s.dateLine, days > MAX_DAYS && s.err]} accessibilityLiveRegion="polite">
          {days > MAX_DAYS ? t.tooOld : days === 0 ? t.today : t.on(dateAgo(days, lang))}
        </Text>
      )}
    </View>
  );
}

// ---- Ijaazat: two always, one her choice (only when she named someone: nothing to share otherwise) ----
function Consent({ d, set, lang }: { d: Draft; set: (p: Partial<Draft>) => void; lang: Lang }) {
  const t = T[lang].consent;
  const named = d.relation !== null;
  return (
    <>
      <View style={s.card}>
        {[t.remember, t.danger].map(([title, why], k) => (
          <View key={k} style={[s.row, k > 0 && s.rowLine]}>
            <View style={s.fill}>
              <Text style={s.rowTitle}>{title}</Text>
              <Text style={s.rowWhy}>{why}</Text>
            </View>
            <View style={s.must}>
              <Text style={s.mustText}>{t.must}</Text>
            </View>
          </View>
        ))}
        {named && <View style={[s.row, s.rowLine]}>
          <View style={s.fill}>
            <Text style={s.rowTitle}>{t.mood[0]}</Text>
            <Text style={s.rowWhy}>{t.mood[1]}</Text>
          </View>
          <PressScale
            onPress={() => {
              buzz('tick');
              set({ tellMood: !d.tellMood });
            }}
            role="switch"
            checked={d.tellMood}
            label={t.mood[0]}
            style={s.switchHit}
          >
            <Animated.View style={[mo.track, d.tellMood && mo.trackOn]}>
              <Animated.View style={[mo.knob, d.tellMood && mo.knobOn]} />
            </Animated.View>
          </PressScale>
        </View>}
      </View>
      <View style={s.promises}>
        {t.promises.map((p) => (
          <View key={p} style={s.promise}>
            <Icon name="shield" size={20} color={c.teal} />
            <Text style={s.promiseText}>{p}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

// ---- Sab taiyaar: what Sakhi knows, "Badlo" on each ----
function Summary({ d, lang, name, onChange }: { d: Draft; lang: Lang; name: string; onChange: (s: Step) => void }) {
  const T_ = T[lang];
  const t = T_.summary;
  const a = toAnswers(d);
  const rows: [string, string, Step | null][] = [
    [t.name, name, null],
    [t.days, t.ago(a.days), 'days'],
    [t.birth, T_.birth[a.birth][0], 'birth'],
    [t.problems, a.problems === null ? t.skipped : a.problems.length === 0 ? t.noneOf
      : a.problems.map((p) => (p === 'other' && a.problems_other) || T_.problems[p][0]).join(', '), 'problems'],
    [t.baby, [a.baby_sex && T_.baby[a.baby_sex][0], a.baby_name].filter(Boolean).join(', ') || t.skipped, 'baby'],
    [t.momWeight, [a.mother_kg && `${a.mother_kg} kg`, a.mother_age && `${a.mother_age} ${T_.weight.ageUnit}`].filter(Boolean).join(', ') || t.skipped, 'weight'],
    [t.move, a.activity ? T_.move[a.activity][0] : t.skipped, 'weight'],
    [t.weight, a.birth_kg ? `${a.birth_kg} kg` : t.skipped, 'weight'],
    [t.feeding, T_.feeding[a.feeding][0], 'feeding'],
  ];
  return (
    <View style={s.card}>
      {rows.map(([label, value, to], k) => (
        <View key={label} style={[s.row, k > 0 && s.rowLine]}>
          <View style={s.fill}>
            <Text style={s.sumLabel}>{label}</Text>
            <Text style={s.sumValue}>{value}</Text>
          </View>
          {to && (
            <PressScale onPress={() => onChange(to)} label={`${t.change}: ${label}`} style={s.change}>
              <Text style={s.changeText}>{t.change}</Text>
            </PressScale>
          )}
        </View>
      ))}
    </View>
  );
}

// ---- Option card (plan/04): ≥ 76 px, title + one muted line; chosen = rose border on blush + rose tick ----
function Option({ text: [title, sub], on, onPress }: { text: string[]; on: boolean; onPress: () => void }) {
  return (
    <PressScale
      onPress={() => {
        if (!on) buzz('tick');
        onPress();
      }}
      role="checkbox"
      checked={on}
      label={sub ? `${title}, ${sub}` : title}
      style={[mo.option, on && mo.optionOn]}
    >
      <View style={s.fill}>
        <Text style={s.optTitle}>{title}</Text>
        {!!sub && <Text style={s.optSub}>{sub}</Text>}
      </View>
      <Tick on={on} color={c.rose} size={16} />
    </PressScale>
  );
}

// One weight box on the weight step: a picture and a label saying whose weight it is, the kg box, and what's wrong.
function WeightBox({ icon, label, value, placeholder, onChange, error, unit = 'kg' }: {
  icon: IconName; label: string; value: string; placeholder: string; onChange: (v: string) => void;
  error: string | null; unit?: string;
}) {
  return (
    <View style={[s.field, s.fill]}>
      <View style={s.whoRow}>
        <View style={s.whoIcon}>
          <Icon name={icon} size={18} color={c.roseD} />
        </View>
        <Text style={[s.label, s.fill]}>{label}</Text>
      </View>
      <View style={[s.unitBox, !!error && s.boxErr]}>
        <TextInput
          value={value}
          onChangeText={(v) => onChange(v.replace(/[^\d.,]/g, '').slice(0, 5))}
          placeholder={placeholder}
          placeholderTextColor={c.muted}
          accessibilityLabel={`${label}, ${unit}`}
          keyboardType="decimal-pad"
          selectionColor={c.pink3}
          cursorColor={c.rose}
          style={[s.input, s.unitInput, !value && s.ph]}
        />
        <Text style={s.unit}>{unit}</Text>
      </View>
      {error && (
        <Text style={s.err} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  head: { paddingHorizontal: 16, paddingBottom: 8, gap: 14, backgroundColor: c.bg },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sand },
  count: { flex: 1, fontFamily: f.semi, fontSize: 14, color: c.muted, textAlign: 'center' },
  spacer: { width: 44 },
  segments: { flexDirection: 'row', gap: 6, paddingHorizontal: 4 },
  qBlock: { alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 6 },
  badge: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },

  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20 },
  q: { fontFamily: f.bold, fontSize: 24, lineHeight: 32, color: c.ink, letterSpacing: -0.3, textAlign: 'center' },
  qSmall: { fontSize: 18, lineHeight: 24 }, // the keyboard is up: the boxes need the room
  subQ: { fontFamily: f.semi, fontSize: 18, lineHeight: 24, color: c.ink, marginTop: 14 }, // a second question on a page
  why: { fontFamily: f.regular, fontSize: 15, lineHeight: 22, color: c.muted, textAlign: 'center' },
  body: { gap: 12 },
  pair: { flexDirection: 'row', gap: 12 },

  field: { gap: 8 },
  whoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  whoIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: f.semi, fontSize: 15, color: c.ink },
  input: {
    fontFamily: f.bold, fontSize: 19, color: c.ink, paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1.5, borderColor: c.border, borderRadius: 16, minHeight: 56, backgroundColor: c.card,
    ...NO_RING,
  },
  ph: { fontFamily: f.regular },
  multi: { minHeight: 88, textAlignVertical: 'top', fontSize: 17, fontFamily: f.medium },
  boxErr: { borderColor: c.red },
  err: { fontFamily: f.medium, fontSize: 14, color: c.redInk },

  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  round: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center',
  },
  roundOff: { opacity: 0.45 },
  bigNum: { flex: 1, minWidth: 0, fontSize: 34, textAlign: 'center', minHeight: 64 }, // minWidth: the web input's own width otherwise pushes + off screen
  units: { flexDirection: 'row', gap: 8, backgroundColor: c.blush, borderRadius: 999, padding: 4 },
  unitChip: { minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  unitChipOn: { backgroundColor: c.card },
  unitText: { fontFamily: f.semi, fontSize: 16, color: c.muted },
  unitTextOn: { fontFamily: f.bold, color: c.rose },
  dateLine: { fontFamily: f.semi, fontSize: 17, color: c.roseD, textAlign: 'center', marginTop: 4 },

  unitBox: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: c.border, borderRadius: 16,
    backgroundColor: c.card, overflow: 'hidden',
  },
  unitInput: { flex: 1, minWidth: 0, borderWidth: 0, fontSize: 28 },
  unit: { fontFamily: f.semi, fontSize: 18, color: c.muted, paddingHorizontal: 16 },
  prefix: { fontFamily: f.semi, fontSize: 18, color: c.muted, paddingLeft: 14 },
  phoneInput: { fontSize: 19, letterSpacing: 1 },
  hint: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  spinner: { marginTop: 6 },
  rels: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rel: { minHeight: 48, borderRadius: 24, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: c.blush },
  relOn: { backgroundColor: c.rose },
  relText: { fontFamily: f.semi, fontSize: 16, color: c.roseD },
  relTextOn: { color: '#FFFFFF' },

  card: {
    backgroundColor: c.card, borderRadius: 16, paddingHorizontal: 16,
    shadowColor: c.rose, shadowOpacity: 0.1, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 3,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowLine: { borderTopWidth: 1, borderTopColor: c.line },
  rowTitle: { fontFamily: f.bold, fontSize: 17, lineHeight: 23, color: c.ink },
  rowWhy: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.muted, marginTop: 2 },
  must: { backgroundColor: c.tealL, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  mustText: { fontFamily: f.bold, fontSize: 14, color: c.tealInk },
  switchHit: { minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  promises: { gap: 10, marginTop: 6, paddingHorizontal: 4 },
  promise: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  promiseText: { flex: 1, fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.ink },

  sumLabel: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  sumValue: { fontFamily: f.bold, fontSize: 17, lineHeight: 23, color: c.ink },
  change: { minHeight: 48, minWidth: 64, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: c.blush },
  changeText: { fontFamily: f.bold, fontSize: 15, color: c.roseD },

  optTitle: { fontFamily: f.bold, fontSize: 20, lineHeight: 26, color: c.ink },
  optSub: { fontFamily: f.regular, fontSize: 15, lineHeight: 20, color: c.muted, marginTop: 2 },

  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, backgroundColor: c.bg, gap: 6 },
  offline: { fontFamily: f.medium, fontSize: 15, lineHeight: 21, color: c.ink, textAlign: 'center' },
  skip: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  skipText: { fontFamily: f.semi, fontSize: 17, color: c.roseD },
  cta: { minHeight: 60, borderRadius: 18, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { backgroundColor: c.pink2 },
  ctaText: { fontFamily: f.bold, fontSize: 19, color: '#FFFFFF' },
  ctaTextOff: { color: c.roseD },
}));

// Reanimated CSS: the step's entrance, the option and switch state changes, the progress segments.
const mo = themed(() => css.create({
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 10 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '240ms',
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'backwards',
  },
  // The progress: one segment per question, each turning rose as she reaches it (200 ms).
  seg: {
    flex: 1, height: 6, borderRadius: 3, backgroundColor: c.border,
    transitionProperty: 'backgroundColor', transitionDuration: '200ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  segOn: { backgroundColor: c.rose },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingHorizontal: 18, paddingVertical: 14,
    borderRadius: 16, borderWidth: 2, borderColor: c.border, backgroundColor: c.card,
    transitionProperty: ['borderColor', 'backgroundColor'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  optionOn: { borderColor: c.rose, backgroundColor: c.blush },
  track: {
    width: 52, height: 30, borderRadius: 15, padding: 3, backgroundColor: c.switchOff,
    transitionProperty: 'backgroundColor', transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  trackOn: { backgroundColor: c.rose },
  knob: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: c.card, transform: [{ translateX: 0 }],
    transitionProperty: 'transform', transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  knobOn: { transform: [{ translateX: 22 }] },
}));
