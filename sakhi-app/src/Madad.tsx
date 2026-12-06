import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { me, sos, status, type Me } from './api';
import NearList from './Near';
import { c, f } from './theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, useLang } from './ui';

// SOS opens this screen; nothing is sent just by opening it, so a stray tap on Ghar alerts no one.
// The big button alerts her ASHA at once. A mother who told Sakhi no ASHA visits her (first run) sees no ASHA
// promise and no ASHA line: 108 comes first, and her nearest government centres are listed with directions. Calls open the phone's dialer with the number filled in: Android and
// iOS never let an app place a call to 108 or 112 by itself, so one more tap on "Call" is the most there is.

type Sent = 'no' | 'sending' | 'yes' | 'failed';

const T = {
  hinglish: {
    title: 'Madad',
    back: 'Wapas',
    big: 'Kuch theek nahi lag raha?',
    bigSub: 'Dabao, ASHA didi ko turant khabar jaayegi',
    sending: 'Bata rahi hoon…',
    sent: (n: string) => `${n} ko bata diya`,
    sentSub: 'Unke phone pe abhi alert gaya. Zaroorat ho toh neeche se call karo.',
    failed: 'Khabar nahi bhej paaye. Seedha 108 ya ASHA didi ko call karo.',
    retry: 'Phir se bhejo',
    call: 'Call',
    lines: 'Ek tap mein call',
    ambulance: 'Ambulance',
    ambulanceSub: 'Muft, 24 ghante',
    ashaSub: 'Aapki ASHA',
    noNumber: 'Number nahi juda',
    manas: 'Tele-MANAS',
    manasSub: 'Mann ki baat, muft aur chupchaap',
    emergency: 'Emergency',
    emergencySub: 'Police, aag, sab ke liye',
    alone: 'Akeli mat raho. Ghar mein kisi ko abhi batao.',
    noAsha: 'Abhi 108 pe call karo, ya neeche diye sabse paas ke sarkari aspataal jao.',
    near: 'Paas ke sarkari kendra',
  },
  hi: {
    title: 'मदद',
    back: 'वापस',
    big: 'कुछ ठीक नहीं लग रहा?',
    bigSub: 'दबाओ, आशा दीदी को तुरंत ख़बर जाएगी',
    sending: 'बता रही हूँ…',
    sent: (n: string) => `${n} को बता दिया`,
    sentSub: 'उनके फ़ोन पर अभी अलर्ट गया। ज़रूरत हो तो नीचे से कॉल करो।',
    failed: 'ख़बर नहीं भेज पाए। सीधे 108 या आशा दीदी को कॉल करो।',
    retry: 'फिर से भेजो',
    call: 'कॉल',
    lines: 'एक टैप में कॉल',
    ambulance: 'एम्बुलेंस',
    ambulanceSub: 'मुफ़्त, 24 घंटे',
    ashaSub: 'आपकी आशा',
    noNumber: 'नंबर नहीं जुड़ा',
    manas: 'टेली-मानस',
    manasSub: 'मन की बात, मुफ़्त और चुपचाप',
    emergency: 'इमरजेंसी',
    emergencySub: 'पुलिस, आग, सबके लिए',
    alone: 'अकेली मत रहो। घर में किसी को अभी बताओ।',
    noAsha: 'अभी 108 पे कॉल करो, या नीचे दिए सबसे पास के सरकारी अस्पताल जाओ।',
    near: 'पास के सरकारी केंद्र',
  },
};

export default function Madad() {
  const lang = useLang();
  const t = T[lang];
  const [sent, setSent] = useState<Sent>('no');
  const [asha, setAsha] = useState({ name: lang === 'hi' ? 'आशा दीदी' : 'ASHA didi', phone: '' });
  const [mine, setMine] = useState<Me | null>(null);

  useEffect(() => {
    // Her own ASHA if she named one at first run; the demo ASHA (server settings) otherwise.
    Promise.all([status(), me().catch(() => null)])
      .then(([st, m]) => {
        setMine(m);
        const own = m?.asha?.has === 'yes' ? m.asha : null;
        setAsha({ name: own?.name ? `${own.name} didi` : st.asha, phone: own?.phone ?? st.asha_phone });
      })
      .catch(() => {}); // offline: the 108 and 112 buttons still work, they need no server
  }, []);
  // She said no ASHA visits her, or she doesn't know one: promise nothing about an ASHA.
  const noAsha = !!mine?.asha && mine.asha.has !== 'yes';

  const alertAsha = async (via: 'button' | '108' | '112') => {
    if (sent === 'yes' || sent === 'sending') return;
    setSent('sending');
    try {
      await sos(via);
      buzz('tick');
      setSent('yes');
    } catch {
      setSent('failed');
    }
  };

  // Calling 108 or 112 also tells the ASHA: an ambulance call is exactly when she should know.
  const call = (num: string, via?: '108' | '112') => {
    if (via) alertAsha(via);
    Linking.openURL(`tel:${num}`).catch(() => {});
  };

  const lines = [
    { key: '108', name: t.ambulance, sub: t.ambulanceSub, num: '108', via: '108' as const },
    ...(noAsha ? [] : [{ key: 'asha', name: asha.name, sub: asha.phone ? t.ashaSub : t.noNumber, num: asha.phone }]),
    { key: '14416', name: t.manas, sub: t.manasSub, num: '14416' },
    { key: '112', name: t.emergency, sub: t.emergencySub, num: '112', via: '112' as const },
  ];

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.header}>
        <PressScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t.back} style={s.round}>
          <Icon name="back" size={22} color={c.ink} />
        </PressScale>
        <Text style={s.title} accessibilityRole="header">{t.title}</Text>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {/* The one button: tell her ASHA now. No ASHA: say plainly where help is instead. */}
        {noAsha ? (
          <View style={s.noAsha} accessibilityLiveRegion="polite">
            <View style={s.bigIcon}><Icon name="alert" size={30} color="#FFFFFF" /></View>
            <View style={s.fill}>
              <Text style={s.bigTitle}>{t.big}</Text>
              <Text style={s.bigSub}>{t.noAsha}</Text>
            </View>
          </View>
        ) : sent === 'yes' ? (
          <Animated.View style={[s.done, mo.rise]} accessibilityLiveRegion="assertive">
            <View style={s.doneIcon}><Icon name="check" size={22} color="#FFFFFF" /></View>
            <View style={s.fill}>
              <Text style={s.doneTitle}>{t.sent(asha.name)}</Text>
              <Text style={s.doneSub}>{t.sentSub}</Text>
            </View>
          </Animated.View>
        ) : (
          <PressScale onPress={() => alertAsha('button')} disabled={sent === 'sending'} label={t.big} style={s.big}>
            <View style={s.bigIcon}><Icon name="alert" size={30} color="#FFFFFF" /></View>
            <View style={s.fill}>
              <Text style={s.bigTitle}>{sent === 'sending' ? t.sending : t.big}</Text>
              <Text style={s.bigSub}>{t.bigSub}</Text>
            </View>
          </PressScale>
        )}

        {sent === 'failed' && (
          <Animated.View style={[s.failed, mo.rise]} accessibilityLiveRegion="assertive">
            <Text style={s.failedText}>{t.failed}</Text>
            <PressScale onPress={() => alertAsha('button')} style={s.retry}>
              <Text style={s.retryText}>{t.retry}</Text>
            </PressScale>
          </Animated.View>
        )}

        {/* Helplines: each opens the dialer with the number filled in */}
        <Text style={s.h2}>{t.lines}</Text>
        <View style={s.list}>
          {lines.map((l, i) => (
            <View key={l.key} style={[s.row, i < lines.length - 1 && s.rowLine]}>
              <View style={s.fill}>
                <Text style={s.rowName}>{l.name}</Text>
                <Text style={s.rowSub}>{l.sub}</Text>
              </View>
              <PressScale
                onPress={() => call(l.num, l.via)}
                disabled={!l.num}
                label={`${t.call} ${l.name}`}
                style={[s.callBtn, l.key === '108' && s.callBtnRed, !l.num && s.callBtnOff]}
              >
                <Icon name="phone" size={18} color={l.key === '108' ? '#FFFFFF' : l.num ? c.tealInk : c.muted} />
                <Text style={[s.callText, l.key === '108' && { color: '#FFFFFF' }, !l.num && { color: c.muted }]}>
                  {l.key === 'asha' ? t.call : l.num}
                </Text>
              </PressScale>
            </View>
          ))}
        </View>

        {mine?.near && (
          <>
            <Text style={s.h2}>{t.near}</Text>
            <NearList near={mine.near} />
          </>
        )}

        <Text style={s.alone}>{t.alone}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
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
  noAsha: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.red, borderRadius: 20,
    paddingHorizontal: 18, paddingVertical: 20, minHeight: 104,
  },
  bigIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  bigTitle: { fontFamily: f.bold, fontSize: 21, lineHeight: 26, color: '#FFFFFF' },
  bigSub: { fontFamily: f.regular, fontSize: 15, lineHeight: 20, color: '#FFFFFF', marginTop: 2 },

  done: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.tealL, borderRadius: 20,
    paddingHorizontal: 18, paddingVertical: 18, minHeight: 104,
  },
  doneIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.teal, alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontFamily: f.bold, fontSize: 19, lineHeight: 24, color: c.tealInk },
  doneSub: { fontFamily: f.regular, fontSize: 15, lineHeight: 20, color: c.tealInk, marginTop: 2 },

  failed: { backgroundColor: '#FDE4E2', borderRadius: 14, padding: 14, gap: 10 },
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
  callBtnOff: { backgroundColor: c.line },
  callText: { fontFamily: f.bold, fontSize: 16, color: c.tealInk },

  alone: { fontFamily: f.semi, fontSize: 15, lineHeight: 21, color: c.roseD, textAlign: 'center', marginTop: 4 },
});

const mo = css.create({
  // The confirmation replaces the button with a short rise, so the change is seen, not just swapped.
  rise: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '220ms',
    animationTimingFunction: CSS_EASE_OUT,
  },
});
