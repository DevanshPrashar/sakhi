import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { me, sos, type Me, type Tell } from './api';
import { HospitalLink, TellRow } from './Help';
import { c, f, themed } from './theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, useLang } from './ui';

// SOS opens this screen; nothing happens just by opening it, so a stray tap on Ghar starts nothing.
// The big button records the SOS and gets a message ready for her trusted person (she sends it herself, on WhatsApp
// or SMS). No trusted person: 108 and her nearest hospital, plainly. Every number is national, so this
// works anywhere in India. Calls open the dialer with the number filled in: Android and iOS never let an app call
// 108 or 112 by itself, so one more tap on "Call" is the most there is.

type Sent = 'no' | 'sending' | 'yes' | 'failed';

const T = {
  en: {
    title: 'Help',
    back: 'Back',
    big: "Something doesn't feel right?",
    bigSub: (who?: string) => (who ? `Press it, and Sakhi gets a message ready for ${who}` : 'Press it for help right now'),
    sending: 'One moment…',
    ready: 'Send this message now',
    noOne: 'Call 108 now, or go to the nearest hospital.',
    failed: "Couldn't reach Sakhi. Call 108 directly.",
    retry: 'Try again',
    call: 'Call',
    lines: 'Call in one tap',
    yours: 'Your person',
    ambulance: 'Ambulance',
    ambulanceSub: 'Free, 24 hours',
    transport: 'Mother & baby',
    transportSub: 'Free ride to and from the hospital',
    manas: 'Tele-MANAS',
    manasSub: 'For your feelings, free and private',
    women: 'Women helpline',
    womenSub: 'If you are not safe at home',
    emergency: 'Emergency',
    emergencySub: 'Police, fire, everything',
    alone: "Don't stay alone. Tell someone at home right now.",
  },
  hi: {
    title: 'मदद',
    back: 'वापस',
    big: 'कुछ ठीक नहीं लग रहा?',
    bigSub: (who?: string) => (who ? `दबाओ, सखी ${who} के लिए संदेश तैयार कर देगी` : 'दबाओ, अभी मदद के लिए'),
    sending: 'एक पल…',
    ready: 'ये संदेश अभी भेजो',
    noOne: 'अभी 108 पे कॉल करो, या सबसे पास के अस्पताल जाओ।',
    failed: 'सखी से जुड़ नहीं पाए। सीधे 108 पे कॉल करो।',
    retry: 'फिर से',
    call: 'कॉल',
    lines: 'एक टैप में कॉल',
    yours: 'आपके अपने',
    ambulance: 'एम्बुलेंस',
    ambulanceSub: 'मुफ़्त, 24 घंटे',
    transport: 'माँ और बच्चा',
    transportSub: 'अस्पताल आने-जाने की मुफ़्त गाड़ी',
    manas: 'टेली-मानस',
    manasSub: 'मन की बात, मुफ़्त और चुपचाप',
    women: 'महिला हेल्पलाइन',
    womenSub: 'अगर घर में सुरक्षित नहीं हो',
    emergency: 'इमरजेंसी',
    emergencySub: 'पुलिस, आग, सबके लिए',
    alone: 'अकेली मत रहो। घर में किसी को अभी बताओ।',
  },
};

export default function Madad() {
  const lang = useLang();
  const t = T[lang];
  const [sent, setSent] = useState<Sent>('no');
  const [tell, setTell] = useState<Tell | null>(null);
  const [mine, setMine] = useState<Me | null>(null);

  useEffect(() => {
    me().then(setMine).catch(() => {}); // offline: every number below still works, they need no server
  }, []);
  const person = mine?.person;

  const press = async (via: 'button' | '108' | '112') => {
    if (sent === 'yes' || sent === 'sending') return;
    setSent('sending');
    try {
      setTell((await sos(via)).tell);
      buzz('tick');
      setSent('yes');
    } catch {
      setSent('failed');
    }
  };

  // Calling 108 or 112 counts as an SOS too: an ambulance call is exactly when her person should know.
  const call = (num: string, via?: '108' | '112') => {
    if (via) press(via);
    Linking.openURL(`tel:${num}`).catch(() => {});
  };

  const lines = [
    { key: '108', name: t.ambulance, sub: t.ambulanceSub, num: '108', via: '108' as const },
    ...(person ? [{ key: 'person', name: person.name ?? t.yours, sub: t.yours, num: person.phone }] : []),
    { key: '102', name: t.transport, sub: t.transportSub, num: '102' },
    { key: '14416', name: t.manas, sub: t.manasSub, num: '14416' },
    { key: '181', name: t.women, sub: t.womenSub, num: '181' },
    { key: '112', name: t.emergency, sub: t.emergencySub, num: '112', via: '112' as const },
  ];

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.header}>
        <PressScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t.back} style={s.round} glass>
          <Icon name="back" size={22} color={c.ink} />
        </PressScale>
        <Text style={s.title} accessibilityRole="header">{t.title}</Text>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {/* The one button. Pressed: the message to her person, ready to send; or, with no one, where help is. */}
        {sent === 'yes' ? (
          <Animated.View style={[s.done, mo.rise]} accessibilityLiveRegion="assertive">
            {tell ? (
              <>
                <Text style={s.doneTitle}>{t.ready}</Text>
                <Text style={s.doneSub}>“{tell.text}”</Text>
                <TellRow tell={tell} />
              </>
            ) : (
              <Text style={s.doneTitle}>{t.noOne}</Text>
            )}
          </Animated.View>
        ) : (
          <PressScale onPress={() => press('button')} disabled={sent === 'sending'} label={t.big} style={s.big}>
            <View style={s.bigIcon}><Icon name="alert" size={30} color="#FFFFFF" /></View>
            <View style={s.fill}>
              <Text style={s.bigTitle}>{sent === 'sending' ? t.sending : t.big}</Text>
              <Text style={s.bigSub}>{t.bigSub(person ? (person.name ?? undefined) || t.yours : undefined)}</Text>
            </View>
          </PressScale>
        )}

        {sent === 'failed' && (
          <Animated.View style={[s.failed, mo.rise]} accessibilityLiveRegion="assertive">
            <Text style={s.failedText}>{t.failed}</Text>
            <PressScale onPress={() => press('button')} style={s.retry}>
              <Text style={s.retryText}>{t.retry}</Text>
            </PressScale>
          </Animated.View>
        )}

        <HospitalLink />

        {/* Helplines, the same anywhere in India: each opens the dialer with the number filled in */}
        <Text style={s.h2}>{t.lines}</Text>
        <View style={s.list}>
          {lines.map((l, i) => (
            <View key={l.key} style={[s.row, i < lines.length - 1 && s.rowLine]}>
              <View style={s.fill}>
                <Text style={s.rowName}>{l.name}</Text>
                <Text style={s.rowSub}>{l.sub}</Text>
              </View>
              <PressScale onPress={() => call(l.num, l.via)} label={`${t.call} ${l.name}`}
                style={[s.callBtn, l.key === '108' && s.callBtnRed]}>
                <Icon name="phone" size={18} color={l.key === '108' ? '#FFFFFF' : c.tealInk} />
                <Text style={[s.callText, l.key === '108' && { color: '#FFFFFF' }]}>
                  {l.key === 'person' ? t.call : l.num}
                </Text>
              </PressScale>
            </View>
          ))}
        </View>

        <Text style={s.alone}>{t.alone}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: f.bold, fontSize: 24, lineHeight: 30, color: c.ink },
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 24, gap: 14 },

  big: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.red, borderRadius: 20,
    paddingHorizontal: 18, paddingVertical: 20, minHeight: 104,
  },
  bigIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  bigTitle: { fontFamily: f.bold, fontSize: 21, lineHeight: 26, color: '#FFFFFF' },
  bigSub: { fontFamily: f.regular, fontSize: 15, lineHeight: 20, color: '#FFFFFF', marginTop: 2 },

  done: { gap: 10, backgroundColor: c.card, borderRadius: 20, borderWidth: 2, borderColor: c.teal, padding: 18 },
  doneTitle: { fontFamily: f.bold, fontSize: 19, lineHeight: 24, color: c.tealInk },
  doneSub: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.ink },

  failed: { backgroundColor: c.redL, borderRadius: 14, padding: 14, gap: 10 },
  failedText: { fontFamily: f.semi, fontSize: 15, lineHeight: 21, color: c.redInk },
  retry: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1.5, borderColor: c.redInk, justifyContent: 'center' },
  retryText: { fontFamily: f.bold, fontSize: 15, color: c.redInk },

  h2: { fontFamily: f.bold, fontSize: 17, color: c.ink, marginTop: 6 },
  list: {
    backgroundColor: c.card, borderRadius: 16, paddingHorizontal: 16,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.line },
  rowName: { fontFamily: f.bold, fontSize: 17, color: c.ink },
  rowSub: { fontFamily: f.regular, fontSize: 14, color: c.muted },
  callBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, minWidth: 92, paddingHorizontal: 14,
    borderRadius: 999, backgroundColor: c.tealL, justifyContent: 'center',
  },
  callBtnRed: { backgroundColor: c.red },
  callText: { fontFamily: f.bold, fontSize: 16, color: c.tealInk },

  alone: { fontFamily: f.semi, fontSize: 15, lineHeight: 21, color: c.roseD, textAlign: 'center', marginTop: 4 },
}));

const mo = themed(() => css.create({
  // The confirmation replaces the button with a short rise, so the change is seen, not just swapped.
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '220ms',
    animationTimingFunction: CSS_EASE_OUT,
  },
}));
