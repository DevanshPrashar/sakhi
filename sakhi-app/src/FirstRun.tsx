import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { currentLogin, logOut, nearby, saveFirstRun, type FirstRun as Answers, type Near } from './api';
import NearList from './Near';
import { c, f } from './theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, useLang, type Lang } from './ui';

// The first run (plan/03): nine questions, one per screen (* = she may skip), then her consent, then
// "Sab taiyaar" with "Badlo" on each answer. Back works on every step and keeps her answers.
// Her answers give Sakhi context (plan/01): they reach the prompts that write words, never safety or the mood score.
// ponytail: tap only. Sakhi reading each question aloud and answering by voice come next.

type Problem = 'bp' | 'low_blood' | 'sugar';
type Step = 'days' | 'birth' | 'first' | 'problems' | 'baby' | 'weight' | 'feeding' | 'place' | 'asha' | 'consent' | 'summary';
// 8 and 9: where she lives (her nearest government centres) and whether an ASHA visits her, so Sakhi only ever
// promises help that exists.
const QUESTIONS: Step[] = ['days', 'birth', 'first', 'problems', 'baby', 'weight', 'feeding', 'place', 'asha'];
const STEPS: Step[] = [...QUESTIONS, 'consent', 'summary'];
const SKIPPABLE: Step[] = ['problems', 'baby', 'weight', 'place'];
type Unit = 'din' | 'hafte' | 'mahine';
const PER: Record<Unit, number> = { din: 1, hafte: 7, mahine: 30 };
const MAX_DAYS = 1100; // the server's limit: three years
const PIN = /^[1-9]\d{5}$/;
const MOBILE = /^[6-9]\d{9}$/;

const T = {
  hinglish: {
    back: 'Peeche',
    of: (i: number, n: number) => `${i} / ${n}`,
    next: 'Aage chalo',
    skip: 'Chhod do',
    days: {
      q: 'Delivery kab hui?',
      why: 'Isse Sakhi aapka din ginegi, aur ASHA didi ki visit aur teeke yaad dilayegi.',
      label: 'Kitne pehle?',
      units: { din: 'din', hafte: 'hafte', mahine: 'mahine' },
      today: 'Yaani aaj',
      on: (d: string) => `Yaani ${d} ko`,
      tooOld: 'Teen saal se zyada nahi',
      less: 'Kam karo',
      more: 'Badhao',
    },
    birth: {
      q: 'Delivery kaise hui?',
      why: 'Operation hua ho toh Sakhi tankon aur aaram ki baat pehle karegi.',
      normal: ['Normal', 'Bina operation ke'],
      operation: ['Operation se', 'Bada operation, C-section'],
    },
    first: {
      q: 'Kya yeh aapka pehla baccha hai?',
      why: 'Pehli baar ho toh Sakhi har baat shuru se samjhayegi.',
      yes: ['Haan, pehla baccha', ''],
      no: ['Nahi, pehle bhi hai', ''],
    },
    problems: {
      q: 'Pregnancy ya delivery mein koi dikkat hui?',
      why: 'Isse Sakhi ki salah aapke hisaab se hogi. Ek se zyada chun sakti ho.',
      bp: ['BP zyada', 'High blood pressure'],
      low_blood: ['Khoon ki kami', 'Anaemia, Hb kam'],
      sugar: ['Sugar', 'Diabetes'],
      none: ['Inme se koi nahi', ''],
    },
    baby: {
      q: 'Ladki hai ya ladka?',
      why: 'Sakhi aapke bacche ki baat uske naam se karegi.',
      girl: ['Ladki', ''],
      boy: ['Ladka', ''],
      name: 'Bacche ka naam',
      namePh: 'Agar rakha hai',
    },
    weight: {
      q: 'Janm ke samay baby ka vazan?',
      why: 'Discharge card ya ASHA didi ke register mein likha hota hai.',
      label: 'Vazan',
      bad: '0.5 se 6 kg ke beech likhiye',
    },
    feeding: {
      q: 'Baby ko kya pila rahi ho?',
      why: 'Isse Sakhi doodh pilane ki baat aapke hisaab se karegi.',
      breast_only: ['Sirf maa ka doodh', ''],
      formula_too: ['Upar ka doodh bhi', 'Formula, gaay ya dabbe ka doodh'],
    },
    place: {
      q: 'Aap kahan rehti ho?',
      why: 'Isse Sakhi aapke sabse paas ke sarkari aspataal aur PHC bata payegi.',
      pin: 'Pincode',
      village: 'Gaon ya mohalla',
      villagePh: 'Agar batana chaho',
      pinPh: '6 ank',
      near: 'Aapke sabse paas',
      outside: 'Is pincode ke kendra abhi Sakhi ke paas nahi hain. Abhi sirf Uttar Pradesh ke hain.',
      badPin: '6 ank ka pincode, jaise 261001',
    },
    asha: {
      q: 'Kya ASHA didi aapke ghar aati hain?',
      why: 'Khatre ke waqt Sakhi unhe bata sake. Na aati hon toh Sakhi aapko paas ke aspataal ka raasta degi.',
      yes: ['Haan, aati hain', ''],
      no: ['Nahi aati', ''],
      unknown: ['Pata nahi', 'Kaun hain, nahi maloom'],
      name: 'Unka naam',
      namePh: 'Jaise: Sunita',
      phone: 'Unka number',
      phoneHint: 'MCP card (mamta card) pe likha hota hai',
      badPhone: '10 ank ka number, 6, 7, 8 ya 9 se shuru',
    },
    consent: {
      q: 'Aapki ijaazat',
      why: 'Sakhi aapki jaankari sirf aapki dekhbhaal ke liye rakhti hai.',
      must: 'Zaroori',
      remember: ['Sakhi aapko yaad rakhe', 'Taaki har baar sab dobara na poochhe.'],
      danger: ['Khatre ka nishaan ho toh ASHA didi ko batana', 'Aapki hifazat ke liye. Yeh hamesha hota hai.'],
      mood: ['Mann ki jaanch ka nateeja ASHA didi ko', 'Aapki marzi. Par khud ko chot pahunchane ki baat ho, toh ASHA didi ko hamesha bataya jaata hai.'],
      dangerNoAsha: ['Khatre ka nishaan ho toh Sakhi turant 108 aur paas ka sarkari aspataal batayegi', 'Aapki hifazat ke liye. Yeh hamesha hota hai.'],
      promises: ['Aapka number kisi aur ko nahi diya jaata.', 'Sakhi doctor nahi hai. Dawai ya dose nahi batati.'],
      ok: 'Haan, theek hai',
    },
    summary: {
      q: 'Sab taiyaar',
      why: 'Sakhi aapke baare mein yeh jaanti hai. Kuch galat ho toh badlo.',
      change: 'Badlo',
      name: 'Naam',
      days: 'Delivery',
      birth: 'Kaise hui',
      first: 'Pehla baccha',
      problems: 'Dikkat',
      baby: 'Baccha',
      weight: 'Janm ka vazan',
      feeding: 'Doodh',
      place: 'Jagah',
      asha: 'ASHA didi',
      mood: 'Mann ki jaanch ASHA ko',
      yes: 'Haan',
      no: 'Nahi',
      skipped: 'Nahi bataya',
      noneOf: 'Koi nahi',
      ago: (d: number) => (d === 0 ? 'Aaj' : d === 1 ? 'Kal' : `${d} din pehle`),
      go: 'Shuru karo',
      offline: 'Sakhi ke server se jud nahi pa rahe. Internet dekh kar phir se dabaiye.',
    },
  },
  hi: {
    back: 'पीछे',
    of: (i: number, n: number) => `${i} / ${n}`,
    next: 'आगे चलो',
    skip: 'छोड़ दो',
    days: {
      q: 'डिलीवरी कब हुई?',
      why: 'इससे सखी आपका दिन गिनेगी, और आशा दीदी की विज़िट और टीके याद दिलाएगी।',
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
      none: ['इनमें से कोई नहीं', ''],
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
      q: 'जन्म के समय बच्चे का वज़न?',
      why: 'डिस्चार्ज कार्ड या आशा दीदी के रजिस्टर में लिखा होता है।',
      label: 'वज़न',
      bad: '0.5 से 6 किलो के बीच लिखिए',
    },
    feeding: {
      q: 'बच्चे को क्या पिला रही हो?',
      why: 'इससे सखी दूध पिलाने की बात आपके हिसाब से करेगी।',
      breast_only: ['सिर्फ़ माँ का दूध', ''],
      formula_too: ['ऊपर का दूध भी', 'फ़ॉर्मूला, गाय या डिब्बे का दूध'],
    },
    place: {
      q: 'आप कहाँ रहती हो?',
      why: 'इससे सखी आपके सबसे पास का सरकारी अस्पताल और पीएचसी बता पाएगी।',
      pin: 'पिनकोड',
      village: 'गाँव या मोहल्ला',
      villagePh: 'अगर बताना चाहो',
      pinPh: '6 अंक',
      near: 'आपके सबसे पास',
      outside: 'इस पिनकोड के केंद्र अभी सखी के पास नहीं हैं। अभी सिर्फ़ उत्तर प्रदेश के हैं।',
      badPin: '6 अंक का पिनकोड, जैसे 261001',
    },
    asha: {
      q: 'क्या आशा दीदी आपके घर आती हैं?',
      why: 'ख़तरे के वक़्त सखी उन्हें बता सके। न आती हों तो सखी आपको पास के अस्पताल का रास्ता देगी।',
      yes: ['हाँ, आती हैं', ''],
      no: ['नहीं आतीं', ''],
      unknown: ['पता नहीं', 'कौन हैं, नहीं मालूम'],
      name: 'उनका नाम',
      namePh: 'जैसे: सुनीता',
      phone: 'उनका नंबर',
      phoneHint: 'एमसीपी कार्ड (ममता कार्ड) पर लिखा होता है',
      badPhone: '10 अंक का नंबर, 6, 7, 8 या 9 से शुरू',
    },
    consent: {
      q: 'आपकी इजाज़त',
      why: 'सखी आपकी जानकारी सिर्फ़ आपकी देखभाल के लिए रखती है।',
      must: 'ज़रूरी',
      remember: ['सखी आपको याद रखे', 'ताकि हर बार सब दोबारा न पूछे।'],
      danger: ['ख़तरे का निशान हो तो आशा दीदी को बताना', 'आपकी हिफ़ाज़त के लिए। यह हमेशा होता है।'],
      mood: ['मन की जाँच का नतीजा आशा दीदी को', 'आपकी मर्ज़ी। पर ख़ुद को चोट पहुँचाने की बात हो, तो आशा दीदी को हमेशा बताया जाता है।'],
      dangerNoAsha: ['ख़तरे का निशान हो तो सखी तुरंत 108 और पास का सरकारी अस्पताल बताएगी', 'आपकी हिफ़ाज़त के लिए। यह हमेशा होता है।'],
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
      feeding: 'दूध',
      place: 'जगह',
      asha: 'आशा दीदी',
      mood: 'मन की जाँच आशा को',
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
  sex: 'girl' | 'boy' | null;
  babyName: string;
  kg: string;
  feeding: Answers['feeding'] | null;
  pin: string;
  village: string;
  asha: Answers['asha'] | null;
  ashaName: string;
  ashaPhone: string; // 10 digits, without +91
  moodToAsha: boolean;
};

const daysOf = (d: Draft) => {
  const n = parseInt(d.n, 10);
  return Number.isFinite(n) && n >= 0 ? n * PER[d.unit] : null;
};
const kgOf = (d: Draft) => {
  if (!d.kg.trim()) return null;
  const k = parseFloat(d.kg.replace(',', '.'));
  return Number.isFinite(k) ? k : NaN; // NaN: typed but not a number
};
const kgOk = (k: number | null) => k === null || (k >= 0.5 && k <= 6);

function answered(step: Step, d: Draft) {
  const days = daysOf(d);
  switch (step) {
    case 'days': return days !== null && days <= MAX_DAYS;
    case 'birth': return d.birth !== null;
    case 'first': return d.first !== null;
    case 'feeding': return d.feeding !== null;
    case 'weight': return kgOk(kgOf(d));
    case 'place': return d.pin === '' || PIN.test(d.pin);
    case 'asha': return d.asha !== null && (d.asha !== 'yes' || d.ashaPhone === '' || MOBILE.test(d.ashaPhone));
    default: return true; // the skippable ones, consent and the summary
  }
}

function toAnswers(d: Draft): Answers {
  const kg = kgOf(d);
  return {
    days: daysOf(d)!,
    birth: d.birth!,
    first_baby: d.first!,
    problems: d.problems.length === 0 ? null : d.problems.includes('none') ? [] : (d.problems as Problem[]),
    baby_sex: d.sex,
    baby_name: d.babyName.trim() || null,
    birth_kg: kg !== null && kgOk(kg) ? Math.round(kg * 100) / 100 : null,
    feeding: d.feeding!,
    pincode: PIN.test(d.pin) ? d.pin : null,
    village: (PIN.test(d.pin) && d.village.trim()) || null,
    asha: d.asha ?? 'unknown',
    asha_name: (d.asha === 'yes' && d.ashaName.trim()) || null,
    asha_phone: d.asha === 'yes' && MOBILE.test(d.ashaPhone) ? `+91${d.ashaPhone}` : null,
    consent: { remember: true, danger_to_asha: true, mood_to_asha: d.asha === 'yes' && d.moodToAsha },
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
  const login = currentLogin();
  const [d, setD] = useState<Draft>(() => ({
    n: login?.day != null ? String(login.day) : '', // Sakhi knows her days from a phone call
    unit: 'din',
    birth: null, first: null, problems: [], sex: null, babyName: '', kg: '', feeding: null,
    pin: '', village: '', asha: null, ashaName: '', ashaPhone: '',
    moodToAsha: true,
  }));
  const [i, setI] = useState(0);
  const [fromSummary, setFromSummary] = useState(false); // "Badlo": come back to the summary after one answer
  const [busy, setBusy] = useState(false);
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
    if (step === 'problems') set({ problems: [] });
    if (step === 'baby') set({ sex: null, babyName: '' });
    if (step === 'weight') set({ kg: '' });
    if (step === 'place') set({ pin: '', village: '' });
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
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.top}>
        <PressScale onPress={back} label={t.back} style={s.backBtn}>
          <Icon name="back" size={24} color={c.ink} />
        </PressScale>
        {q >= 0 && (
          <View style={s.progress} accessible accessibilityLabel={t.of(q + 1, QUESTIONS.length)}>
            <View style={s.segs}>
              {QUESTIONS.map((_, k) => (
                <Animated.View key={k} style={[mo.seg, k < q ? mo.segDone : k === q ? mo.segNow : null]} />
              ))}
            </View>
            <Text style={s.count}>{t.of(q + 1, QUESTIONS.length)}</Text>
          </View>
        )}
      </View>

      <KeyboardAvoidingView style={s.fill} behavior="padding">
        <ScrollView key={step} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Animated.View style={still ? null : mo.rise}>
            <Text style={s.q} accessibilityRole="header">{head.q}</Text>
            <Text style={s.why}>{head.why}</Text>
          </Animated.View>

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
              (['bp', 'low_blood', 'sugar', 'none'] as const).map((v) => {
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

            {step === 'weight' && (
              <View style={s.field}>
                <Text style={s.label}>{t.weight.label}</Text>
                <View style={[s.unitBox, !ok && s.boxErr]}>
                  <TextInput
                    value={d.kg}
                    onChangeText={(v) => set({ kg: v.replace(/[^\d.,]/g, '').slice(0, 4) })}
                    placeholder="2.8"
                    placeholderTextColor={c.muted}
                    accessibilityLabel={`${t.weight.label}, kg`}
                    keyboardType="decimal-pad"
                    selectionColor={c.pink3}
                    cursorColor={c.rose}
                    style={[s.input, s.unitInput, !d.kg && s.ph]}
                  />
                  <Text style={s.unit}>kg</Text>
                </View>
                {!ok && (
                  <Text style={s.err} accessibilityLiveRegion="polite">
                    {t.weight.bad}
                  </Text>
                )}
              </View>
            )}

            {step === 'feeding' &&
              (['breast_only', 'formula_too'] as const).map((v) => (
                <Option key={v} text={t.feeding[v]} on={d.feeding === v} onPress={() => set({ feeding: v })} />
              ))}

            {step === 'place' && <Place d={d} set={set} lang={lang} />}

            {step === 'asha' && (
              <>
                {(['yes', 'no', 'unknown'] as const).map((v) => (
                  <Option key={v} text={t.asha[v]} on={d.asha === v} onPress={() => set({ asha: v })} />
                ))}
                {d.asha === 'yes' && (
                  <>
                    <View style={s.field}>
                      <Text style={s.label}>{t.asha.name}</Text>
                      <TextInput
                        value={d.ashaName}
                        onChangeText={(v) => set({ ashaName: v })}
                        placeholder={t.asha.namePh}
                        placeholderTextColor={c.muted}
                        accessibilityLabel={t.asha.name}
                        autoCapitalize="words"
                        maxLength={40}
                        selectionColor={c.pink3}
                        cursorColor={c.rose}
                        style={[s.input, !d.ashaName && s.ph]}
                      />
                    </View>
                    <View style={s.field}>
                      <Text style={s.label}>{t.asha.phone}</Text>
                      <View style={[s.unitBox, !ok && s.boxErr]}>
                        <Text style={s.prefix}>+91</Text>
                        <TextInput
                          value={d.ashaPhone}
                          onChangeText={(v) => set({ ashaPhone: v.replace(/\D/g, '').slice(0, 10) })}
                          placeholder="98765 43210"
                          placeholderTextColor={c.muted}
                          accessibilityLabel={t.asha.phone}
                          keyboardType="number-pad"
                          selectionColor={c.pink3}
                          cursorColor={c.rose}
                          style={[s.input, s.unitInput, s.phoneInput, !d.ashaPhone && s.ph]}
                        />
                      </View>
                      <Text style={!ok ? s.err : s.hint} accessibilityLiveRegion="polite">
                        {!ok ? t.asha.badPhone : t.asha.phoneHint}
                      </Text>
                    </View>
                  </>
                )}
              </>
            )}

            {step === 'consent' && <Consent d={d} set={set} lang={lang} />}

            {step === 'summary' && <Summary d={d} lang={lang} name={login?.name ?? ''} onChange={change} />}
          </Animated.View>
        </ScrollView>

        <View style={s.footer}>
          {failed && step === 'summary' && (
            <Text style={s.offline} accessibilityLiveRegion="polite">
              {t.summary.offline}
            </Text>
          )}
          {skippable && (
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

// ---- 8 · Aap kahan rehti ho? Pincode, and her nearest government centres as soon as it's complete ----
function Place({ d, set, lang }: { d: Draft; set: (p: Partial<Draft>) => void; lang: Lang }) {
  const t = T[lang].place;
  // Each answer is kept with the pincode it is for, so a newer pincode never shows an older answer.
  const [found, setFound] = useState<{ pin: string; near: Near | 'none' | null }>({ pin: '', near: null });
  const valid = PIN.test(d.pin);
  useEffect(() => {
    if (!valid) return;
    let live = true;
    nearby(d.pin)
      .then((n) => live && setFound({ pin: d.pin, near: n ?? 'none' }))
      .catch(() => live && setFound({ pin: d.pin, near: null })); // offline: she can go on; the server looks it up later
    return () => {
      live = false;
    };
  }, [d.pin, valid]);
  const near = !valid ? null : found.pin === d.pin ? found.near : 'loading';
  return (
    <>
      <View style={s.field}>
        <Text style={s.label}>{t.pin}</Text>
        <TextInput
          value={d.pin}
          onChangeText={(v) => set({ pin: v.replace(/\D/g, '').slice(0, 6) })}
          placeholder={t.pinPh}
          placeholderTextColor={c.muted}
          accessibilityLabel={t.pin}
          keyboardType="number-pad"
          autoComplete="postal-code"
          selectionColor={c.pink3}
          cursorColor={c.rose}
          style={[s.input, s.pinInput, !d.pin && s.ph, d.pin.length === 6 && !valid && s.boxErr]}
        />
        {d.pin.length === 6 && !valid && <Text style={s.err}>{t.badPin}</Text>}
      </View>
      <View style={s.field}>
        <Text style={s.label}>{t.village}</Text>
        <TextInput
          value={d.village}
          onChangeText={(v) => set({ village: v })}
          placeholder={t.villagePh}
          placeholderTextColor={c.muted}
          accessibilityLabel={t.village}
          autoCapitalize="words"
          maxLength={60}
          selectionColor={c.pink3}
          cursorColor={c.rose}
          style={[s.input, !d.village && s.ph]}
        />
      </View>
      {near === 'loading' && <ActivityIndicator color={c.rose} style={s.spinner} />}
      {near === 'none' && (
        <Text style={s.outside} accessibilityLiveRegion="polite">
          {t.outside}
        </Text>
      )}
      {near && typeof near === 'object' && (
        <View style={s.field} accessibilityLiveRegion="polite">
          <Text style={s.label}>{t.near}</Text>
          <NearList near={near} />
        </View>
      )}
    </>
  );
}

// ---- Ijaazat: two required, one her choice. With no ASHA to tell, only what is true for her: no switch. ----
function Consent({ d, set, lang }: { d: Draft; set: (p: Partial<Draft>) => void; lang: Lang }) {
  const t = T[lang].consent;
  const asha = d.asha === 'yes';
  return (
    <>
      <View style={s.card}>
        {[t.remember, asha ? t.danger : t.dangerNoAsha].map(([title, why], k) => (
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
        {asha && <View style={[s.row, s.rowLine]}>
          <View style={s.fill}>
            <Text style={s.rowTitle}>{t.mood[0]}</Text>
            <Text style={s.rowWhy}>{t.mood[1]}</Text>
          </View>
          <PressScale
            onPress={() => {
              buzz('tick');
              set({ moodToAsha: !d.moodToAsha });
            }}
            role="switch"
            checked={d.moodToAsha}
            label={t.mood[0]}
            style={s.switchHit}
          >
            <Animated.View style={[mo.track, d.moodToAsha && mo.trackOn]}>
              <Animated.View style={[mo.knob, d.moodToAsha && mo.knobOn]} />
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
  const pick = (pair: string[]) => pair[0];
  const rows: [string, string, Step | null][] = [
    [t.name, name, null],
    [t.days, t.ago(a.days), 'days'],
    [t.birth, pick(T_.birth[a.birth]), 'birth'],
    [t.first, a.first_baby ? t.yes : t.no, 'first'],
    [t.problems, a.problems === null ? t.skipped : a.problems.length === 0 ? t.noneOf
      : a.problems.map((p) => pick(T_.problems[p])).join(', '), 'problems'],
    [t.baby, [a.baby_sex && pick(T_.baby[a.baby_sex]), a.baby_name].filter(Boolean).join(', ') || t.skipped, 'baby'],
    [t.weight, a.birth_kg ? `${a.birth_kg} kg` : t.skipped, 'weight'],
    [t.feeding, pick(T_.feeding[a.feeding]), 'feeding'],
    [t.place, [a.pincode, a.village].filter(Boolean).join(', ') || t.skipped, 'place'],
    [t.asha, a.asha === 'yes' ? [pick(T_.asha.yes), a.asha_name].filter(Boolean).join(', ') : pick(T_.asha[a.asha]), 'asha'],
    ...(a.asha === 'yes' ? [[t.mood, d.moodToAsha ? t.yes : t.no, 'consent'] as [string, string, Step]] : []),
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
      <Animated.View style={[mo.tick, on && mo.tickOn]}>
        <Animated.View style={[mo.check, on && mo.checkOn]}>
          <Icon name="check" size={16} color="#FFFFFF" />
        </Animated.View>
      </Animated.View>
    </PressScale>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 6, minHeight: 60 },
  backBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 8 },
  segs: { flex: 1, flexDirection: 'row', gap: 5 },
  count: { fontFamily: f.semi, fontSize: 15, color: c.muted, minWidth: 36, textAlign: 'right' },

  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 20 },
  q: { fontFamily: f.bold, fontSize: 28, lineHeight: 36, color: c.ink },
  why: { fontFamily: f.regular, fontSize: 16, lineHeight: 23, color: c.muted, marginTop: 6 },
  body: { marginTop: 22, gap: 12 },
  pair: { flexDirection: 'row', gap: 12 },

  field: { gap: 8 },
  label: { fontFamily: f.semi, fontSize: 15, color: c.ink },
  input: {
    fontFamily: f.bold, fontSize: 19, color: c.ink, paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1.5, borderColor: c.border, borderRadius: 16, minHeight: 56, backgroundColor: c.card,
  },
  ph: { fontFamily: f.regular },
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
  pinInput: { fontSize: 24, letterSpacing: 3 },
  hint: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  spinner: { marginTop: 6 },
  outside: { fontFamily: f.medium, fontSize: 15, lineHeight: 21, color: c.ink, backgroundColor: c.blush, borderRadius: 12, padding: 12 },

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
});

// Reanimated CSS: the step's entrance, the option and switch state changes, the progress segments.
const mo = css.create({
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 10 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '240ms',
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'backwards',
  },
  seg: {
    flex: 1, height: 8, borderRadius: 4, backgroundColor: c.pink2,
    transitionProperty: 'backgroundColor', transitionDuration: '200ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  segDone: { backgroundColor: c.rose },
  segNow: { backgroundColor: c.pink3 },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingHorizontal: 18, paddingVertical: 14,
    borderRadius: 16, borderWidth: 2, borderColor: c.border, backgroundColor: c.card,
    transitionProperty: ['borderColor', 'backgroundColor'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  optionOn: { borderColor: c.rose, backgroundColor: c.blush },
  tick: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: c.pink3, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'transparent',
    transitionProperty: ['backgroundColor', 'borderColor'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  tickOn: { backgroundColor: c.rose, borderColor: c.rose },
  check: {
    opacity: 0, transform: [{ scale: 0.6 }],
    transitionProperty: ['opacity', 'transform'], transitionDuration: '180ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  checkOn: { opacity: 1, transform: [{ scale: 1 }] },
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
});
