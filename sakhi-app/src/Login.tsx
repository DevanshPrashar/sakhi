import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { css, cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { logIn } from './api';
import { WELCOME_ART } from './art';
import { c, f, themed } from './theme';
import { CSS_EASE_OUT, Glow, Icon, LangPill, NO_RING, PressScale, useLang } from './ui';

// Login (plan/03, the 9 Dec design): a short opening (the Sakhi wordmark over two soft glows, 1.8 s, once per app
// start), then the welcome, then "Get started" slides up a sheet with her name and +91 number. No OTP and no
// password: her number is her id, the same one a phone call uses, so the app and the call share one memory. A number
// Sakhi knows goes straight to Ghar.

const T = {
  en: {
    always: 'Always with you',
    footer: 'A postpartum voice companion',
    hello: 'Namaste!\nWelcome to Sakhi',
    helloSub: 'Your personal voice companion through motherhood',
    start: 'Get started',
    sheet: 'Start with your number',
    name: 'Your name',
    namePh: 'For example: Priya',
    phone: 'Mobile number',
    phoneErr: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
    note: 'Your number is your login: no password. Been here before? Enter the same number and Sakhi remembers you.',
    next: 'Continue',
    close: 'Close',
    offline: "Can't reach Sakhi's server. Check your internet and tap again.",
  },
  hi: {
    always: 'हमेशा आपके साथ',
    footer: 'माँ बनने के बाद, आपकी आवाज़ वाली सहेली',
    hello: 'नमस्ते!\nसखी में आपका स्वागत है',
    helloSub: 'माँ बनने के सफ़र में, आपकी अपनी आवाज़ वाली सहेली',
    start: 'शुरू करो',
    sheet: 'अपने नंबर से शुरू करो',
    name: 'आपका नाम',
    namePh: 'जैसे: प्रिया',
    phone: 'मोबाइल नंबर',
    phoneErr: '10 अंक का मोबाइल नंबर डालिए, 6, 7, 8 या 9 से शुरू',
    note: 'आपका नंबर ही आपकी पहचान है: कोई पासवर्ड नहीं। पहले आ चुकी हो? वही नंबर डालो, सखी आपको याद रखेगी।',
    next: 'आगे चलो',
    close: 'बंद करो',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे। इंटरनेट देखकर फिर से दबाइए।',
  },
};

const VALID = /^[6-9]\d{9}$/; // the same rule /api/login applies
const SPLASH_MS = 1800;
let splashed = false; // the opening plays once per app start, not on every visit to Login

// "9876543210" -> "98765 43210", the way people read a number aloud.
const pretty = (d: string) => (d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d);

export default function Login() {
  const lang = useLang();
  const t = T[lang];
  const still = useReducedMotion();
  const [splash, setSplash] = useState(() => !splashed && !still);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    splashed = true;
    if (!splash) return;
    const id = setTimeout(() => setSplash(false), SPLASH_MS);
    return () => clearTimeout(id);
  }, [splash]);

  return (
    <View style={s.root}>
      <SafeAreaView style={s.fill} edges={['top', 'bottom']}>
        {/* The welcome: the language, the picture, the words, and one way in */}
        <View style={s.welcome}>
          <View style={s.langRow}>
            <LangPill />
          </View>
          <Animated.View style={[s.art, !still && (splash ? mo.late0 : mo.rise0)]}>
            {WELCOME_ART ? (
              <View style={s.haloWrap}>
                <View style={StyleSheet.absoluteFill}>
                  <Glow color={c.pink3} opacity={0.35} />
                </View>
                <Image source={WELCOME_ART} style={s.artImage} resizeMode="contain" accessibilityIgnoresInvertColors />
                {/* The picture ends at her waist: it fades into the page instead of stopping on a line */}
                <View style={s.fade} pointerEvents="none">
                  <Svg width="100%" height="100%" aria-hidden>
                    <Defs>
                      <LinearGradient id="artFade" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={c.bg} stopOpacity={0} />
                        <Stop offset="1" stopColor={c.bg} stopOpacity={1} />
                      </LinearGradient>
                    </Defs>
                    <Rect width="100%" height="100%" fill="url(#artFade)" />
                  </Svg>
                </View>
              </View>
            ) : (
              <MarkInHalo />
            )}
          </Animated.View>
          <Animated.View style={[s.words, !still && (splash ? mo.late1 : mo.rise1)]}>
            <Text style={s.hello} accessibilityRole="header">{t.hello}</Text>
            <Text style={s.helloSub}>{t.helloSub}</Text>
          </Animated.View>
          <Animated.View style={[s.actions, !still && (splash ? mo.late2 : mo.rise2)]}>
            <PressScale onPress={() => setSheet(true)} style={s.cta}>
              <Text style={s.ctaText}>{t.start}</Text>
            </PressScale>
          </Animated.View>
        </View>
      </SafeAreaView>

      {sheet && <SignIn t={t} onClose={() => setSheet(false)} />}
      {splash && <Splash t={t} />}
    </View>
  );
}

// The opening, frame by frame (the design spec): 0–900 ms two soft glows grow and drift; 250–850 ms the wordmark
// fades in and rises; 500–1000 ms "Always with you"; 1600–1800 ms the whole canvas dissolves into the welcome.
function Splash({ t }: { t: (typeof T)['en'] }) {
  return (
    <Animated.View style={[s.splash, mo.dissolve]} pointerEvents="none" accessibilityLabel={`Sakhi. ${t.always}`}>
      <Animated.View style={[s.glowA, mo.driftA]}>
        <Glow color={c.heroB} opacity={0.42} />
      </Animated.View>
      <Animated.View style={[s.glowB, mo.driftB]}>
        <Glow color={c.heroC} opacity={0.4} />
      </Animated.View>
      <View style={s.splashMid}>
        <Animated.View style={mo.mark}>
          <Wordmark size={64} />
        </Animated.View>
        <Animated.Text style={[s.always, moText.always]}>{t.always}</Animated.Text>
      </View>
      <Text style={s.footer}>{t.footer}</Text>
    </Animated.View>
  );
}

// "Sakhi" in the serif, with a small heart for the dot of the i.
function Wordmark({ size }: { size: number }) {
  return (
    <View style={s.markRow} accessibilityRole="header">
      <Text style={[s.mark, { fontSize: size, lineHeight: size * 1.2 }]}>Sakh</Text>
      <View>
        <Text style={[s.mark, { fontSize: size, lineHeight: size * 1.2 }]}>ı</Text>
        <View style={[s.heart, { top: size * 0.12, left: size * 0.02 }]}>
          <Svg width={size * 0.26} height={size * 0.26} viewBox="0 0 24 24">
            <Path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.2 0 3.6 1.3 5.3 3.2 1.7-1.9 3.1-3.2 5.3-3.2 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill={c.heroB} />
          </Svg>
        </View>
      </View>
    </View>
  );
}

// Until the welcome illustration arrives: the Sakhi lotus on a white disc, in a blush halo.
function MarkInHalo() {
  return (
    <View style={s.haloWrap}>
      <View style={StyleSheet.absoluteFill}>
        <Glow color={c.pink3} opacity={0.45} />
      </View>
      <View style={s.disc}>
        <Lotus size={84} />
      </View>
    </View>
  );
}

// The sheet "Get started" slides up: her name and number (the same form as before), over a dimmed welcome.
function SignIn({ t, onClose }: { t: (typeof T)['en']; onClose: () => void }) {
  const lang = useLang();
  const [name, setName] = useState('');
  const [digits, setDigits] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const phoneOk = VALID.test(digits);
  const ready = name.trim().length > 0 && phoneOk && !busy;
  const showErr = phoneTouched && digits.length > 0 && !phoneOk;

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
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, mo.fadeIn]}>
        <Pressable style={s.fill} onPress={onClose} accessibilityLabel={t.close} />
      </Animated.View>
      <KeyboardAvoidingView style={s.sheetWrap} behavior="padding" pointerEvents="box-none">
        <Animated.View style={[s.sheet, mo.slideUp]}>
          <SafeAreaView edges={['bottom']}>
            <ScrollView contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled">
              <View style={s.handle} />
              <View style={s.sheetHead}>
                <Text style={s.sheetTitle} accessibilityRole="header">{t.sheet}</Text>
                <PressScale onPress={onClose} label={t.close} style={s.close}>
                  <Icon name="close" size={20} color={c.muted} />
                </PressScale>
              </View>

              <View style={s.field}>
                <Text style={s.label}>{t.name}</Text>
                <TextInput value={name} onChangeText={setName} placeholder={t.namePh} placeholderTextColor={c.faint}
                  accessibilityLabel={t.name} autoCapitalize="words" autoComplete="name" returnKeyType="next" maxLength={40}
                  selectionColor={c.pink3} cursorColor={c.rose} style={[s.input, s.box, !name && s.ph]} />
              </View>

              <View style={s.field}>
                <Text style={s.label}>{t.phone}</Text>
                <View style={[s.box, s.phoneBox, showErr && s.boxErr]}>
                  <Text style={s.prefix}>+91</Text>
                  <TextInput value={pretty(digits)} onChangeText={(v) => setDigits(v.replace(/\D/g, '').slice(0, 10))}
                    onBlur={() => setPhoneTouched(true)} onSubmitEditing={() => ready && next()} placeholder="98765 43210"
                    placeholderTextColor={c.faint} accessibilityLabel={t.phone} keyboardType="number-pad" autoComplete="tel"
                    maxLength={11} selectionColor={c.pink3} cursorColor={c.rose} style={[s.input, s.phoneInput, !digits && s.ph]} />
                </View>
                {showErr && <Text style={s.err} accessibilityLiveRegion="polite">{t.phoneErr}</Text>}
              </View>

              <View style={s.note}>
                <Icon name="shield" size={18} color={c.teal} />
                <Text style={s.noteText}>{t.note}</Text>
              </View>

              {failed && <Text style={s.err} accessibilityLiveRegion="polite">{t.offline}</Text>}
              <PressScale onPress={next} disabled={!ready} label={t.next} style={[s.cta, !ready && s.ctaOff]}>
                {busy ? <ActivityIndicator color={c.onRose} /> : <Text style={s.ctaText}>{t.next}</Text>}
              </PressScale>
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </KeyboardAvoidingView>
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

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },

  // The welcome
  welcome: { flex: 1, paddingHorizontal: 24, paddingBottom: 16 },
  langRow: { alignItems: 'flex-end', paddingTop: 12 },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 260 },
  artImage: { width: 340, height: 340 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80 },
  haloWrap: { width: 340, height: 340, alignItems: 'center', justifyContent: 'center' },
  disc: {
    width: 140, height: 140, borderRadius: 70, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center',
    shadowColor: c.ink, shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 4,
  },
  words: { alignItems: 'center', gap: 10, marginBottom: 28 },
  hello: { fontFamily: f.bold, fontSize: 28, lineHeight: 36, color: c.ink, textAlign: 'center', letterSpacing: -0.5 },
  helloSub: { fontFamily: f.regular, fontSize: 16, lineHeight: 24, color: c.muted, textAlign: 'center', maxWidth: 300 },
  actions: { gap: 12 },
  cta: { minHeight: 54, borderRadius: 999, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center' },
  ctaOff: { opacity: 0.45 },
  ctaText: { fontFamily: f.semi, fontSize: 17, color: c.onRose },

  // The opening
  splash: { ...StyleSheet.absoluteFill, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  glowA: { position: 'absolute', top: -180, left: -160, width: 560, height: 560 },
  glowB: { position: 'absolute', bottom: -200, right: -180, width: 520, height: 520 },
  splashMid: { alignItems: 'center', gap: 6 },
  markRow: { flexDirection: 'row', alignItems: 'flex-end' },
  mark: { fontFamily: f.mark, color: c.heroB, letterSpacing: -1.5 },
  heart: { position: 'absolute' },
  always: { fontFamily: f.regular, fontSize: 16, color: c.muted },
  footer: { position: 'absolute', bottom: 48, fontFamily: f.regular, fontSize: 13, color: c.faint },

  // The sheet
  backdrop: { backgroundColor: 'rgba(38,30,30,0.25)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '92%',
    shadowColor: c.ink, shadowOpacity: 0.08, shadowRadius: 32, shadowOffset: { width: 0, height: -8 }, elevation: 12,
  },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 16, gap: 16 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, marginTop: 10 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetTitle: { flex: 1, fontFamily: f.bold, fontSize: 20, lineHeight: 26, color: c.ink },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.sand, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 6 },
  label: { fontFamily: f.semi, fontSize: 14, color: c.ink },
  box: { borderWidth: 1, borderColor: c.border, borderRadius: 14, minHeight: 52, backgroundColor: c.card },
  boxErr: { borderColor: c.red },
  input: { fontFamily: f.semi, fontSize: 18, color: c.ink, paddingHorizontal: 14, paddingVertical: 10, ...NO_RING },
  phoneBox: { flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden' },
  prefix: {
    fontFamily: f.semi, fontSize: 17, color: c.muted, backgroundColor: c.sand,
    paddingHorizontal: 12, textAlignVertical: 'center', lineHeight: 50,
  },
  phoneInput: { flex: 1, letterSpacing: 1 },
  ph: { fontFamily: f.regular }, // a hint must not look like an answer
  err: { fontFamily: f.medium, fontSize: 14, color: c.redInk },
  note: { flexDirection: 'row', gap: 10, backgroundColor: c.tealL, borderRadius: 14, padding: 12 },
  noteText: { flex: 1, fontFamily: f.regular, fontSize: 14, lineHeight: 20, color: c.tealInk },
}));

const EASE_SINE = cubicBezier(0.45, 0, 0.55, 1);
const mo = themed(() => css.create({
  // The two glows: grow 0.85 → 1.1 and drift 12 px diagonally over the first 900 ms
  driftA: {
    animationName: { from: { transform: [{ scale: 0.85 }, { translateX: 0 }, { translateY: 0 }] }, to: { transform: [{ scale: 1.1 }, { translateX: 12 }, { translateY: 12 }] } },
    animationDuration: '900ms', animationTimingFunction: EASE_SINE, animationFillMode: 'forwards',
  },
  driftB: {
    animationName: { from: { transform: [{ scale: 0.85 }, { translateX: 0 }, { translateY: 0 }] }, to: { transform: [{ scale: 1.1 }, { translateX: -12 }, { translateY: -12 }] } },
    animationDuration: '900ms', animationTimingFunction: EASE_SINE, animationFillMode: 'forwards',
  },
  // The wordmark: 250–850 ms, fades in and rises 14 px
  mark: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '600ms', animationDelay: '250ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards',
  },
  // 1600–1800 ms: the whole opening dissolves (and grows 3%) into the welcome
  dissolve: {
    animationName: { from: { opacity: 1, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: 1.03 }] } },
    animationDuration: '200ms', animationDelay: '1600ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'forwards',
  },
  // The welcome's blocks: rise 14 px and fade in, 70 ms apart (after the opening, when it played)
  rise0: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards', animationDelay: '0ms',
  },
  rise1: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards', animationDelay: '70ms',
  },
  rise2: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards', animationDelay: '140ms',
  },
  late0: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards', animationDelay: '1650ms',
  },
  late1: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards', animationDelay: '1720ms',
  },
  late2: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards', animationDelay: '1790ms',
  },
  // The sheet: the backdrop fades in while the sheet slides up from below (320 ms)
  fadeIn: { animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: '240ms', animationTimingFunction: CSS_EASE_OUT },
  slideUp: {
    animationName: { from: { transform: [{ translateY: 480 }] }, to: { transform: [{ translateY: 0 }] } },
    animationDuration: '320ms', animationTimingFunction: CSS_EASE_OUT,
  },
}));

// Text animations live apart: css.create types every entry by its widest member.
const moText = themed(() => css.create({
  // "Always with you": 500–1000 ms
  always: {
    animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
    animationDuration: '500ms', animationDelay: '500ms', animationTimingFunction: CSS_EASE_OUT, animationFillMode: 'backwards',
  },
}));
