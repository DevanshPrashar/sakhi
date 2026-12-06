import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Path } from 'react-native-svg';
import { c, f } from './theme';

export type Lang = 'hinglish' | 'hi';
export type LoginResult = { name: string; phone: string; lang: Lang };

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
    asha: 'ASHA didi ho? Yahan se',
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
    asha: 'आशा दीदी हो? यहाँ से',
  },
};

const VALID = /^[6-9]\d{9}$/; // the same rule /api/login applies (plan/05)

// "9876543210" -> "98765 43210", the way people read a number aloud.
const pretty = (d: string) => (d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d);

export default function Login({
  onNext,
  onAsha,
}: {
  onNext: (r: LoginResult) => void;
  onAsha: () => void;
}) {
  const [lang, setLang] = useState<Lang>('hinglish');
  const [name, setName] = useState('');
  const [digits, setDigits] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const t = T[lang];

  const phoneOk = VALID.test(digits);
  const ready = name.trim().length > 0 && phoneOk;
  const showErr = phoneTouched && digits.length > 0 && !phoneOk;

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={s.fill} behavior="padding">
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={s.langRow} accessibilityRole="radiogroup" accessibilityLabel="Bhasha / भाषा">
            <View style={s.seg}>
              {(['hinglish', 'hi'] as const).map((l) => (
                <Pressable
                  key={l}
                  onPress={() => setLang(l)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: lang === l }}
                  style={[s.segBtn, lang === l && s.segOn]}
                >
                  <Text style={[s.segText, lang === l && s.segTextOn]}>
                    {l === 'hinglish' ? 'Hinglish' : 'हिंदी'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={s.brand}>
            <View style={s.logoWrap}>
              <Lotus size={76} />
            </View>
            <Text style={s.brandName} accessibilityRole="header">
              {t.brand}
            </Text>
            <Text style={s.tag}>{t.tag}</Text>
          </View>

          <View style={s.card}>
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
              <PhoneIcon />
              <Text style={s.noteText}>{t.note}</Text>
            </View>
          </View>

          <Text style={s.foot}>{t.foot}</Text>
          <Pressable onPress={onAsha} accessibilityRole="link" style={s.ashaLink} hitSlop={8}>
            <Text style={s.ashaText}>{t.asha}</Text>
          </Pressable>
        </ScrollView>

        {/* Pinned, so the main action is on screen on a 640 dp phone and rides above the keyboard. */}
        <View style={s.footer}>
          <Pressable
            onPress={() => onNext({ name: name.trim(), phone: `+91${digits}`, lang })}
            disabled={!ready}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready }}
            android_ripple={{ color: 'rgba(255,255,255,0.22)' }}
            style={({ pressed }) => [
              s.cta,
              !ready && s.ctaOff,
              pressed && ready && { backgroundColor: c.roseD, transform: [{ scale: 0.985 }] },
            ]}
          >
            <Text style={[s.ctaText, !ready && s.ctaTextOff]}>{t.next}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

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

function PhoneIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={c.teal} strokeWidth={2.2}
      strokeLinecap="round" strokeLinejoin="round" style={{ marginTop: 3 }}
      aria-hidden>
      <Path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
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
  input: { fontFamily: f.semi, fontSize: 19, color: c.ink, paddingHorizontal: 14, paddingVertical: 10 },
  phoneBox: { flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden' },
  prefix: {
    fontFamily: f.semi, fontSize: 18, color: c.muted, backgroundColor: c.bg,
    paddingHorizontal: 12, textAlignVertical: 'center', lineHeight: 52,
  },
  phoneInput: { flex: 1, letterSpacing: 1 },
  ph: { fontFamily: f.regular }, // a hint must not look like an answer
  err: { fontFamily: f.medium, fontSize: 14, color: c.redInk },
  note: { flexDirection: 'row', gap: 10, backgroundColor: c.tealL, borderRadius: 12, padding: 12 },
  noteText: { flex: 1, fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.tealInk },

  footer: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 12, backgroundColor: c.bg },
  cta: {
    minHeight: 60, borderRadius: 18, backgroundColor: c.rose,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  ctaOff: { backgroundColor: c.pink2 },
  ctaText: { fontFamily: f.bold, fontSize: 19, color: '#FFFFFF' },
  ctaTextOff: { color: c.roseD },
  foot: { fontFamily: f.regular, fontSize: 14, color: c.muted, textAlign: 'center', marginTop: 18 },
  ashaLink: { alignSelf: 'center', minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  ashaText: { fontFamily: f.semi, fontSize: 15, color: c.rose, textDecorationLine: 'underline' },
});
