import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Path } from 'react-native-svg';
import { logIn } from './api';
import { c, f } from './theme';
import { CSS_EASE_OUT, HeroGradient, Icon, NO_RING, PressScale, setLang, useLang, useLightStatusBar } from './ui';

// Login (plan/03): name, +91 number, language. No OTP and no password: her number is her id, the same one a
// phone call uses, so the app and the call share one memory. A number Sakhi knows goes straight to Ghar.

const T = {
  en: {
    brand: 'Sakhi',
    tag: "A new mother's friend",
    name: 'Your name',
    namePh: 'For example: Priya',
    phone: 'Mobile number',
    phoneErr: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
    note: 'Your number is your login: no password. Been here before? Enter the same number and Sakhi remembers you.',
    next: 'Continue',
    offline: "Can't reach Sakhi's server. Check your internet and tap again.",
  },
  hi: {
    brand: 'सखी',
    tag: 'नई माँ की सहेली',
    name: 'आपका नाम',
    namePh: 'जैसे: प्रिया',
    phone: 'मोबाइल नंबर',
    phoneErr: '10 अंक का मोबाइल नंबर डालिए, 6, 7, 8 या 9 से शुरू',
    note: 'आपका नंबर ही आपकी पहचान है: कोई पासवर्ड नहीं। पहले आ चुकी हो? वही नंबर डालो, सखी आपको याद रखेगी।',
    next: 'आगे चलो',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे। इंटरनेट देखकर फिर से दबाइए।',
  },
};

const VALID = /^[6-9]\d{9}$/; // the same rule /api/login applies

// "9876543210" -> "98765 43210", the way people read a number aloud.
const pretty = (d: string) => (d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d);

export default function Login() {
  const lang = useLang();
  const t = T[lang];
  const still = useReducedMotion();
  useLightStatusBar();
  const [name, setName] = useState('');
  const [digits, setDigits] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const phoneOk = VALID.test(digits);
  const ready = name.trim().length > 0 && phoneOk && !busy;
  const showErr = phoneTouched && digits.length > 0 && !phoneOk;
  const rise = (i: number) => (still ? null : [mo.rise, { animationDelay: `${i * 40}ms` as const }]);

  const next = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await logIn(`+91${digits}`, name.trim(), lang); // the layout moves on to the first run or Ghar
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    // The whole screen is the rose gradient; the form floats on a white card.
    <View style={s.root}>
      <HeroGradient />
      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={s.fill} behavior="padding">
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          {/* Language: not animated, it is a switch (CLAUDE.md) */}
          <View style={s.langRow} accessibilityRole="radiogroup" accessibilityLabel="Bhasha / भाषा">
            <View style={s.seg}>
              {(['hi', 'en'] as const).map((l) => (
                <PressScale
                  key={l}
                  onPress={() => setLang(l)}
                  label={l === 'en' ? 'English' : 'हिंदी'}
                  role="checkbox"
                  checked={lang === l}
                  style={[s.segBtn, lang === l && s.segOn]}
                >
                  <Text style={[s.segText, lang === l && s.segTextOn]}>{l === 'en' ? 'English' : 'हिंदी'}</Text>
                </PressScale>
              ))}
            </View>
          </View>

          <Animated.View style={[s.brand, rise(0)]}>
            {/* The lotus on a white disc, with two soft halo rings */}
            <View style={s.halo2}>
              <View style={s.halo1}>
                <View style={s.logoWrap}>
                  <Lotus size={80} />
                </View>
              </View>
            </View>
            <Text style={s.brandName} accessibilityRole="header">
              {t.brand}
            </Text>
            <Text style={s.tag}>{t.tag}</Text>
          </Animated.View>

          <Animated.View style={[s.card, rise(1)]}>
            <View style={s.field}>
              <Text style={s.label}>{t.name}</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t.namePh}
                placeholderTextColor={c.muted}
                accessibilityLabel={t.name}
                autoCapitalize="words"
                autoComplete="name"
                returnKeyType="next"
                maxLength={40}
                selectionColor={c.pink3}
                cursorColor={c.rose}
                style={[s.input, s.box, !name && s.ph]}
              />
            </View>

            <View style={s.field}>
              <Text style={s.label}>{t.phone}</Text>
              <View style={[s.box, s.phoneBox, showErr && s.boxErr]}>
                <Text style={s.prefix}>+91</Text>
                <TextInput
                  value={pretty(digits)}
                  onChangeText={(v) => setDigits(v.replace(/\D/g, '').slice(0, 10))}
                  onBlur={() => setPhoneTouched(true)}
                  onSubmitEditing={() => ready && next()}
                  placeholder="98765 43210"
                  placeholderTextColor={c.muted}
                  accessibilityLabel={t.phone}
                  keyboardType="number-pad"
                  autoComplete="tel"
                  maxLength={11}
                  selectionColor={c.pink3}
                  cursorColor={c.rose}
                  style={[s.input, s.phoneInput, !digits && s.ph]}
                />
              </View>
              {showErr && (
                <Text style={s.err} accessibilityLiveRegion="polite">
                  {t.phoneErr}
                </Text>
              )}
            </View>

            <View style={s.note}>
              <View style={s.noteIcon}>
                <Icon name="shield" size={18} color={c.teal} />
              </View>
              <Text style={s.noteText}>{t.note}</Text>
            </View>
          </Animated.View>

        </ScrollView>

        {/* Pinned, so the main action is on screen on a small phone and rides above the keyboard. */}
        <View style={s.footer}>
          {failed && (
            <Text style={s.offline} accessibilityLiveRegion="polite">
              {t.offline}
            </Text>
          )}
          <PressScale onPress={next} disabled={!ready} label={t.next} style={[s.cta, !ready && s.ctaOff]}>
            {busy ? (
              <ActivityIndicator color={c.roseD} />
            ) : (
              <Text style={[s.ctaText, !ready && s.ctaTextOff]}>{t.next}</Text>
            )}
          </PressScale>
        </View>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

// The brand mark (not an icon: the Icon set stays line-only).
function Lotus({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <G fill={c.rose}>
        <Path d="M24 9c4 5 4 11 0 16-4-5-4-11 0-16z" />
        <Path d="M11 18c6 0 10 4 12 9-6 1-11-3-12-9z" opacity={0.75} />
        <Path d="M37 18c-6 0-10 4-12 9 6 1 11-3 12-9z" opacity={0.75} />
      </G>
      <Path d="M12 31c4 5 20 5 24 0" stroke={c.pink3} strokeWidth={2.6} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, zIndex: 0 },
  safe: { flex: 1 },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 20 },

  langRow: { alignItems: 'flex-end' },
  seg: { flexDirection: 'row', backgroundColor: c.heroChip, borderRadius: 999, padding: 3 },
  segBtn: { minHeight: 44, minWidth: 84, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: c.card },
  segText: { fontFamily: f.semi, fontSize: 15, color: '#FFFFFF' },
  segTextOn: { fontFamily: f.bold, color: c.rose },

  brand: { alignItems: 'center', marginTop: 8, marginBottom: 24 },
  halo2: { width: 172, height: 172, borderRadius: 86, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  halo1: { width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  logoWrap: {
    width: 108, height: 108, borderRadius: 54, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center',
    shadowColor: c.roseD, shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  brandName: { fontFamily: f.bold, fontSize: 44, lineHeight: 52, color: '#FFFFFF', marginTop: 10, letterSpacing: -0.5 },
  tag: { fontFamily: f.medium, fontSize: 18, color: c.onHero },

  card: {
    backgroundColor: c.card,
    borderRadius: 28,
    padding: 20,
    gap: 16,
    shadowColor: c.roseD,
    shadowOpacity: 0.3,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 14 },
    elevation: 8,
  },
  field: { gap: 6 },
  label: { fontFamily: f.semi, fontSize: 15, color: c.ink },
  box: { borderWidth: 1.5, borderColor: c.border, borderRadius: 14, minHeight: 54 },
  boxErr: { borderColor: c.red },
  input: { fontFamily: f.semi, fontSize: 19, color: c.ink, paddingHorizontal: 14, paddingVertical: 10, ...NO_RING },
  phoneBox: { flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden' },
  prefix: {
    fontFamily: f.semi, fontSize: 18, color: c.muted, backgroundColor: c.bg,
    paddingHorizontal: 12, textAlignVertical: 'center', lineHeight: 52,
  },
  phoneInput: { flex: 1, letterSpacing: 1 },
  ph: { fontFamily: f.regular }, // a hint must not look like an answer
  err: { fontFamily: f.medium, fontSize: 14, color: c.redInk },
  note: { flexDirection: 'row', gap: 10, backgroundColor: c.tealL, borderRadius: 12, padding: 12 },
  noteIcon: { marginTop: 2 },
  noteText: { flex: 1, fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.tealInk },

  // On the gradient: the action is white with rose text; until the form is complete, a soft white glass.
  footer: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 12, gap: 8 },
  offline: { fontFamily: f.medium, fontSize: 15, lineHeight: 21, color: '#FFFFFF', textAlign: 'center' },
  cta: {
    minHeight: 60, borderRadius: 20, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center',
    shadowColor: c.roseD, shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  ctaOff: { backgroundColor: c.heroChip, shadowOpacity: 0, elevation: 0 },
  ctaText: { fontFamily: f.bold, fontSize: 19, color: c.rose },
  ctaTextOff: { color: c.onHero },
});

const mo = css.create({
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 12 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '240ms',
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'backwards',
  },
});
