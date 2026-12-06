import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Path } from 'react-native-svg';
import { logIn } from './api';
import { c, f } from './theme';
import { CSS_EASE_OUT, Icon, NO_RING, PressScale, setLang, useLang } from './ui';

// Login (plan/03): name, +91 number, language. No OTP and no password: her number is her id, the same one a
// phone call uses, so the app and the call share one memory. A number Sakhi knows goes straight to Ghar.

const T = {
  hinglish: {
    brand: 'Sakhi',
    tag: 'Nayi maa ki saheli',
    name: 'Aapka naam',
    namePh: 'Jaise: Priya',
    phone: 'Mobile number',
    phoneErr: '10 ank ka mobile number daaliye, 6, 7, 8 ya 9 se shuru',
    note: 'Isi number pe Sakhi call bhi karegi. App ho ya call, Sakhi ko sab yaad rahega.',
    next: 'Aage chalo',
    foot: 'Koi password nahi. Pehle se hain? Wahi number daalo.',
    offline: 'Sakhi ke server se jud nahi pa rahe. Internet dekh kar phir se dabaiye.',
  },
  hi: {
    brand: 'सखी',
    tag: 'नई माँ की सहेली',
    name: 'आपका नाम',
    namePh: 'जैसे: प्रिया',
    phone: 'मोबाइल नंबर',
    phoneErr: '10 अंक का मोबाइल नंबर डालिए, 6, 7, 8 या 9 से शुरू',
    note: 'इसी नंबर पर सखी कॉल भी करेगी। ऐप हो या कॉल, सखी को सब याद रहेगा।',
    next: 'आगे चलो',
    foot: 'कोई पासवर्ड नहीं। पहले से हैं? वही नंबर डालो।',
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
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={s.fill} behavior="padding">
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          {/* Language: not animated, it is a switch (CLAUDE.md) */}
          <View style={s.langRow} accessibilityRole="radiogroup" accessibilityLabel="Bhasha / भाषा">
            <View style={s.seg}>
              {(['hinglish', 'hi'] as const).map((l) => (
                <PressScale
                  key={l}
                  onPress={() => setLang(l)}
                  label={l === 'hinglish' ? 'Hinglish' : 'हिंदी'}
                  role="checkbox"
                  checked={lang === l}
                  style={[s.segBtn, lang === l && s.segOn]}
                >
                  <Text style={[s.segText, lang === l && s.segTextOn]}>{l === 'hinglish' ? 'Hinglish' : 'हिंदी'}</Text>
                </PressScale>
              ))}
            </View>
          </View>

          <Animated.View style={[s.brand, rise(0)]}>
            <View style={s.logoWrap}>
              <Lotus size={76} />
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
                <Icon name="phone" size={18} color={c.teal} />
              </View>
              <Text style={s.noteText}>{t.note}</Text>
            </View>
          </Animated.View>

          <Text style={s.foot}>{t.foot}</Text>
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
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 20 },

  langRow: { alignItems: 'flex-end' },
  seg: { flexDirection: 'row', backgroundColor: c.blush, borderRadius: 999, padding: 3 },
  segBtn: { minHeight: 48, minWidth: 84, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: c.card },
  segText: { fontFamily: f.semi, fontSize: 15, color: c.muted },
  segTextOn: { fontFamily: f.bold, color: c.rose },

  brand: { alignItems: 'center', marginTop: 20, marginBottom: 26 },
  logoWrap: { width: 104, height: 104, borderRadius: 52, backgroundColor: c.blush, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontFamily: f.bold, fontSize: 36, lineHeight: 44, color: c.rose, marginTop: 12 },
  tag: { fontFamily: f.regular, fontSize: 18, color: c.muted },

  card: {
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 18,
    gap: 16,
    shadowColor: c.rose,
    shadowOpacity: 0.1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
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

  footer: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 12, backgroundColor: c.bg, gap: 8 },
  offline: { fontFamily: f.medium, fontSize: 15, lineHeight: 21, color: c.ink, textAlign: 'center' },
  cta: { minHeight: 60, borderRadius: 18, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { backgroundColor: c.pink2 },
  ctaText: { fontFamily: f.bold, fontSize: 19, color: '#FFFFFF' },
  ctaTextOff: { color: c.roseD },
  foot: { fontFamily: f.regular, fontSize: 14, color: c.muted, textAlign: 'center', marginTop: 18 },
});

const mo = css.create({
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 12 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '240ms',
    animationTimingFunction: CSS_EASE_OUT,
    animationFillMode: 'backwards',
  },
});
