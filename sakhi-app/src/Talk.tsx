import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
} from 'expo-audio';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hello, say, turn, voiceUrl, type Reply } from './api';
import { c, f } from './theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, useLang } from './ui';

// Everything Sakhi says comes from the server: cards, danger help and mood questions are fixed text there.
type Msg =
  | { id: number; who: 'maa'; text: string }
  | { id: number; who: 'sakhi'; text: string; kind: Reply['kind']; source?: Reply['source']; call?: Reply['call']; progress?: string }
  | { id: number; who: 'note'; text: string };

type DistOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
type NewMsg = DistOmit<Msg, 'id'>; // Omit that keeps the union apart
type Mode = 'idle' | 'listening' | 'thinking' | 'speaking';

// Real questions sent to the server as typed text; the server routes them like speech.
const CHIPS = ['Kya khaun ki khoon badhe?', 'Pehla peela doodh phenk doon?', 'Mera haal poochho'];

const T = {
  hinglish: {
    status: { idle: 'Aapki baari', listening: 'Sun rahi hai', thinking: 'Soch rahi hai', speaking: 'Bol rahi hai' },
    youSaid: 'Aapne kaha',
    filler: 'Hmm, achha…',
    next: 'Ya ye poochho',
    save: 'Save karo',
    saved: 'Save ho gaya',
    hint: { idle: 'Dabao aur bolo', listening: 'Bol do, phir dabao', thinking: 'Ek pal…', speaking: 'Rok kar bolo' },
    back: 'Wapas',
    big: 'Bade akshar',
    offline: 'Sakhi ke server se jud nahi pa rahe. Laptop pe server chal raha hai?',
    silence: 'Kuch sunaai nahi diya. Dabao, bolo, phir dabao.',
    noMic: 'Mic ki ijaazat nahi mili. Settings mein mic chalu karo.',
    call: 'Call karo',
  },
  hi: {
    status: { idle: 'आपकी बारी', listening: 'सुन रही है', thinking: 'सोच रही है', speaking: 'बोल रही है' },
    youSaid: 'आपने कहा',
    filler: 'हम्म, अच्छा…',
    next: 'या ये पूछो',
    save: 'सेव करो',
    saved: 'सेव हो गया',
    hint: { idle: 'दबाओ और बोलो', listening: 'बोल दो, फिर दबाओ', thinking: 'एक पल…', speaking: 'रोक कर बोलो' },
    back: 'वापस',
    big: 'बड़े अक्षर',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे। लैपटॉप पर सर्वर चल रहा है?',
    silence: 'कुछ सुनाई नहीं दिया। दबाओ, बोलो, फिर दबाओ।',
    noMic: 'माइक की इजाज़त नहीं मिली। सेटिंग्स में माइक चालू करो।',
    call: 'कॉल करो',
  },
};

// The sentence being spoken first (the voice streams sentence by sentence).
const firstSentence = (t: string) => t.match(/^.*?[.।?](\s|$)/)?.[0] ?? t;
const telFor: Record<string, string> = { '108': '108', '14416': '14416', '112': '112' };

export default function Talk() {
  const lang = useLang();
  const t = T[lang];
  const reduced = useReducedMotion();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chips, setChips] = useState(CHIPS);
  const [mode, setMode] = useState<Mode>('thinking');
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [big, setBig] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const nextId = useRef(1);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const player = useAudioPlayer();

  const add = (m: NewMsg) => setMsgs((all) => [...all, { ...m, id: nextId.current++ } as Msg]);
  const note = (text: string) => {
    add({ who: 'note', text });
    setMode('idle');
  };

  // Put a server reply on screen and speak it.
  const show = (r: Reply, speak = true) => {
    if (r.error) return note(r.error);
    if (r.kind === 'silence' || !r.say) return note(t.silence);
    if (r.heard) add({ who: 'maa', text: r.heard });
    add({ who: 'sakhi', text: r.say, kind: r.kind, source: r.source, call: r.call, progress: r.progress });
    if (r.kind === 'danger') buzz('tick');
    const url = voiceUrl(r.audio);
    if (speak && url) {
      player.replace({ uri: url });
      player.play();
      setMode('speaking');
    } else setMode('idle');
  };

  // Sakhi speaks first. A browser won't play sound before the first tap, so the web shows the greeting as text.
  useEffect(() => {
    hello()
      .then((r) => show(r, Platform.OS !== 'web'))
      .catch(() => note(t.offline));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When Sakhi's voice ends, it's her turn again.
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (st) => {
      if (st.didJustFinish) setMode((m) => (m === 'speaking' ? 'idle' : m));
    });
    return () => sub.remove();
  }, [player]);

  const mic = async () => {
    try {
      if (mode === 'speaking') {
        player.pause(); // "Rok kar bolo": she can always cut Sakhi off
        setMode('idle');
        return;
      }
      if (mode === 'idle') {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) return note(t.noMic);
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        buzz('step');
        setMode('listening');
        return;
      }
      if (mode === 'listening') {
        await recorder.stop();
        setMode('thinking');
        // Back to the loudspeaker for Sakhi's answer (recording mode routes iOS audio to the earpiece).
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        if (!recorder.uri) return note(t.silence);
        show(await turn(recorder.uri));
      }
    } catch (e) {
      console.warn('[talk] mic turn failed:', e); // the real cause, in the dev log
      setMode('idle');
      note(t.offline);
    }
  };

  const ask = async (q: string) => {
    setChips((all) => all.filter((x) => x !== q));
    add({ who: 'maa', text: q });
    setMode('thinking');
    try {
      show(await say(q));
    } catch (e) {
      console.warn('[talk] typed turn failed:', e);
      note(t.offline);
    }
  };

  const lastSakhi = [...msgs].reverse().find((m) => m.who === 'sakhi')?.id;
  const size = big ? 21 : 18;
  const active = mode === 'listening' || mode === 'speaking';

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={s.header}>
        <PressScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t.back} style={s.round}>
          <Icon name="back" size={22} color={c.ink} />
        </PressScale>
        <View style={s.fill}>
          <Text style={s.title} accessibilityRole="header">Sakhi</Text>
          <View style={s.statusRow} accessibilityLiveRegion="polite">
            <View style={[s.dot, { backgroundColor: mode === 'idle' ? c.muted : c.teal }]} />
            <Text style={[s.status, mode !== 'idle' && { color: c.tealInk }]}>{t.status[mode]}</Text>
          </View>
        </View>
        <PressScale onPress={() => setBig(!big)} role="checkbox" checked={big} label={t.big}
          style={[s.round, s.bigBtn, big && { backgroundColor: c.blush, borderColor: c.pink3 }]}>
          <Text style={[s.bigA, big && { color: c.roseD }]}>A<Text style={s.bigAPlus}>A</Text></Text>
        </PressScale>
      </View>

      {/* Conversation */}
      <ScrollView
        ref={scroll}
        style={s.fill}
        contentContainerStyle={s.thread}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !reduced })}
      >
        {msgs.map((m) => {
          if (m.who === 'note')
            return (
              <Animated.View key={m.id} style={[s.noteWrap, mo.arrive]}>
                <Text style={s.note}>{m.text}</Text>
              </Animated.View>
            );
          if (m.who === 'maa')
            return (
              <Animated.View key={m.id} style={[s.maaWrap, mo.arrive]}>
                <View style={[s.bubble, s.maa]}>
                  <Text style={[s.text, s.maaText, { fontSize: size, lineHeight: size * 1.4 }]}>{m.text}</Text>
                </View>
                <Text style={s.caption}>{t.youSaid}</Text>
              </Animated.View>
            );
          const speaking = mode === 'speaking' && m.id === lastSakhi;
          const first = firstSentence(m.text);
          const body = (
            <Text style={[s.text, { fontSize: size, lineHeight: size * 1.45 }, m.kind === 'danger' && s.dangerText]}>
              <Text style={speaking ? (m.kind === 'danger' ? s.spokenDanger : s.spoken) : undefined}>{first}</Text>
              {m.text.slice(first.length)}
            </Text>
          );
          if (m.kind === 'danger')
            return (
              <Animated.View key={m.id} style={[s.card, s.danger, mo.arrive]}>
                {body}
                <View style={s.calls}>
                  {(m.call ?? []).filter(([k]) => telFor[k]).map(([k, label]) => (
                    <PressScale key={k} onPress={() => Linking.openURL(`tel:${telFor[k]}`)} label={`${t.call} ${label}`} style={s.callPill}>
                      <Icon name="phone" size={16} color="#FFFFFF" />
                      <Text style={s.callText}>{label}</Text>
                    </PressScale>
                  ))}
                </View>
              </Animated.View>
            );
          const sourced = m.kind === 'card' || m.kind === 'elders';
          return (
            <Animated.View key={m.id} style={[sourced ? s.card : [s.bubble, s.sakhi], mo.arrive]}>
              {m.progress && <Text style={s.caption}>{m.progress}</Text>}
              {body}
              {sourced && m.source && (
                <View style={s.cardFoot}>
                  <PressScale onPress={() => Linking.openURL(m.source!.url)} role="link" style={s.source} outer={s.fill}>
                    <Icon name="shield" size={16} color={c.teal} />
                    <Text style={s.sourceText} numberOfLines={1}>{m.source.name}</Text>
                  </PressScale>
                  <PressScale
                    onPress={() => {
                      const n = new Set(saved);
                      if (n.has(m.id)) n.delete(m.id);
                      else { n.add(m.id); buzz('tick'); }
                      setSaved(n);
                    }}
                    role="checkbox" checked={saved.has(m.id)} label={saved.has(m.id) ? t.saved : t.save}
                    style={[s.save, saved.has(m.id) && { backgroundColor: c.blush }]}>
                    <Icon name="bookmark" size={18} color={c.rose} fill={saved.has(m.id) ? c.rose : undefined} />
                  </PressScale>
                </View>
              )}
            </Animated.View>
          );
        })}

        {mode === 'thinking' && (
          <Animated.View style={[s.bubble, s.sakhi, s.thinking, mo.arrive]}>
            <Text style={[s.text, { fontSize: size }]}>{t.filler}</Text>
            <Dots reduced={reduced} />
          </Animated.View>
        )}

        {chips.length > 0 && mode === 'idle' && (
          <Animated.View style={[s.suggest, mo.arrive]}>
            <Text style={s.caption}>{t.next}</Text>
            <View style={s.chips}>
              {chips.map((q) => (
                <PressScale key={q} onPress={() => ask(q)} style={s.chip}>
                  <Text style={s.chipText}>{q}</Text>
                </PressScale>
              ))}
            </View>
          </Animated.View>
        )}
      </ScrollView>

      {/* Dock: what Sakhi is doing, and the one button */}
      <View style={s.dock}>
        <Wave active={active && !reduced} tone={mode === 'speaking' ? c.rose : c.teal} />
        <View style={s.micWrap}>
          {mode === 'listening' && !reduced && <Animated.View style={[s.halo, mo.halo]} pointerEvents="none" />}
          <PressScale
            onPress={mic}
            disabled={mode === 'thinking'}
            label={t.hint[mode]}
            style={[s.mic, mode === 'listening' && { backgroundColor: c.teal }, mode === 'thinking' && { opacity: 0.6 }]}
          >
            <Icon name={mode === 'idle' || mode === 'thinking' ? 'mic' : 'pause'} size={30} color="#FFFFFF" />
          </PressScale>
        </View>
        <Text style={s.hint}>{t.hint[mode]}</Text>
      </View>
    </SafeAreaView>
  );
}

// Three dots breathe while Sakhi thinks: a loop that says "working", nothing more.
function Dots({ reduced }: { reduced: boolean }) {
  return (
    <View style={s.dots} aria-hidden>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={[s.dotLoop, !reduced && mo.breathe, { animationDelay: `${i * 160}ms` }]} />
      ))}
    </View>
  );
}

// Ten bars rise and fall while she talks or Sakhi talks, and rest flat otherwise.
const BARS = [0.4, 0.7, 1, 0.55, 0.85, 1, 0.65, 0.45, 0.8, 0.5];
function Wave({ active, tone }: { active: boolean; tone: string }) {
  return (
    <View style={s.wave} aria-hidden>
      {BARS.map((h, i) => (
        <Animated.View
          key={i}
          style={[
            s.bar,
            { height: 36 * h, backgroundColor: active ? tone : c.pink2 },
            active ? [mo.bounce, { animationDuration: `${420 + (i % 4) * 90}ms`, animationDelay: `${i * 60}ms` }] : mo.rest,
          ]}
        />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: f.bold, fontSize: 21, lineHeight: 26, color: c.rose },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { fontFamily: f.medium, fontSize: 14, color: c.muted },
  bigBtn: { borderWidth: 1.5, borderColor: c.border },
  bigA: { fontFamily: f.bold, fontSize: 14, color: c.muted },
  bigAPlus: { fontSize: 20 },

  thread: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16, gap: 12 },
  bubble: { maxWidth: '86%', paddingHorizontal: 16, paddingVertical: 12 },
  sakhi: { alignSelf: 'flex-start', backgroundColor: c.card, borderRadius: 20, borderBottomLeftRadius: 6 },
  maaWrap: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '86%', gap: 4 },
  maa: { maxWidth: '100%', backgroundColor: c.rose, borderRadius: 20, borderBottomRightRadius: 6 },
  text: { fontFamily: f.regular, color: c.ink },
  maaText: { color: '#FFFFFF' },
  caption: { fontFamily: f.regular, fontSize: 13, color: c.muted },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteWrap: { alignSelf: 'center', maxWidth: '90%', backgroundColor: c.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  note: { fontFamily: f.medium, fontSize: 14, color: c.muted, textAlign: 'center' },

  card: {
    alignSelf: 'flex-start', width: '92%', backgroundColor: c.card, borderRadius: 16, padding: 16, gap: 10,
    shadowColor: c.rose, shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  spoken: { backgroundColor: c.blush, color: c.ink },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  sourceText: { flex: 1, fontFamily: f.bold, fontSize: 14, color: c.tealInk },
  save: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },

  danger: { backgroundColor: c.red, shadowOpacity: 0 },
  dangerText: { color: '#FFFFFF', fontFamily: f.semi },
  spokenDanger: { backgroundColor: 'rgba(0,0,0,0.16)' },
  calls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  callPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.8)',
  },
  callText: { fontFamily: f.bold, fontSize: 16, color: '#FFFFFF' },

  suggest: { gap: 8, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999,
    borderWidth: 1.5, borderColor: c.border, backgroundColor: c.card,
  },
  chipText: { fontFamily: f.semi, fontSize: 15, color: c.ink },

  dots: { flexDirection: 'row', gap: 5 },
  dotLoop: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.pink3 },

  dock: {
    backgroundColor: c.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 14, paddingBottom: 10,
    alignItems: 'center', gap: 10,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: -6 }, elevation: 8,
  },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 40 },
  bar: { width: 5, borderRadius: 3 },
  micWrap: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 84, height: 84, borderRadius: 42, backgroundColor: c.teal },
  mic: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center',
    borderWidth: 6, borderColor: c.blush,
  },
  hint: { fontFamily: f.semi, fontSize: 15, color: c.muted },
});

// Motion as CSS animations: they run in the layout, so nothing overlaps while it plays (the web view
// mis-laid layout-animation entrances). Only state indicators loop; nothing loops for decoration.
const mo = css.create({
  // A new message rises 10 px and fades in, 220 ms: it arrives, it doesn't perform.
  arrive: {
    animationName: { from: { opacity: 0, transform: [{ translateY: 10 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    animationDuration: '220ms',
    animationTimingFunction: CSS_EASE_OUT,
  },
  breathe: {
    animationName: { from: { opacity: 0.3 }, to: { opacity: 1 } },
    animationDuration: '600ms',
    animationIterationCount: 'infinite',
    animationDirection: 'alternate',
    animationTimingFunction: 'ease-in-out',
  },
  bounce: {
    animationName: { from: { transform: [{ scaleY: 0.35 }] }, to: { transform: [{ scaleY: 1 }] } },
    animationIterationCount: 'infinite',
    animationDirection: 'alternate',
    animationTimingFunction: 'ease-in-out',
  },
  rest: {
    transform: [{ scaleY: 0.25 }],
    transitionProperty: 'transform',
    transitionDuration: '200ms',
    transitionTimingFunction: CSS_EASE_OUT,
  },
  // While she speaks, a soft ring pulses out of the mic: "I am listening".
  halo: {
    animationName: {
      from: { opacity: 0.35, transform: [{ scale: 1 }] },
      to: { opacity: 0, transform: [{ scale: 1.45 }] },
    },
    animationDuration: '1200ms',
    animationIterationCount: 'infinite',
    animationTimingFunction: CSS_EASE_OUT,
  },
});
