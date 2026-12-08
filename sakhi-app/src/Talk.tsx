import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioSampleListener,
} from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import Animated, { css, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hello, say, turn, voiceUrl, type Reply } from './api';
import { HospitalLink, TellRow } from './Help';
import { Orb } from './Orb';
import { c, f } from './theme';
import { buzz, CSS_EASE_OUT, Icon, PressScale, TEL, useLang } from './ui';

// Everything Sakhi says comes from the server: cards, danger help and mood questions are fixed text there.
type Msg =
  | { id: number; who: 'maa'; text: string }
  | { id: number; who: 'sakhi'; text: string; kind: Reply['kind']; source?: Reply['source']; call?: Reply['call']; progress?: string;
      tell?: Reply['tell']; hospital?: boolean }
  | { id: number; who: 'note'; text: string };

type DistOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
type NewMsg = DistOmit<Msg, 'id'>; // Omit that keeps the union apart
type Mode = 'idle' | 'listening' | 'thinking' | 'speaking';

// Real questions sent to the server as typed text; the server routes them like speech.
const CHIPS = {
  en: ['What should I eat to build my blood?', 'Should I throw away the first yellow milk?', 'Ask me how I am'],
  hi: ['ख़ून बढ़ाने के लिए क्या खाऊँ?', 'पहला पीला दूध फेंक दूँ?', 'मेरा हाल पूछो'],
};

// Hands-free turn-taking: learn the room's noise for 0.4 s, her speech counts after 0.2 s above it, and 1.5 s of
// quiet ends her turn (0.8 s cut mothers off mid-sentence when they paused to think). A mood question gets 2.5 s
// and 15 s to start: those answers need thought. Nothing said in time: stop listening and wait for a tap.
const TICK = 80;
const LEARN_MS = 400;
const SPEECH_MS = 200;
const QUIET_MS = 1500;
const QUIET_MOOD_MS = 2500;
const GIVE_UP_MS = 8000;
const GIVE_UP_MOOD_MS = 15000;
const MAX_TURN_MS = 30000;

const T = {
  en: {
    status: { idle: 'Your turn', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' },
    youSaid: 'You said',
    filler: 'Hmm, okay…',
    next: 'Or ask this',
    save: 'Save',
    saved: 'Saved',
    hint: { idle: 'Tap and speak', listening: "Speak; when you stop, I'll understand", thinking: 'One moment…', speaking: 'Tap to speak in between' },
    back: 'Close',
    big: 'Large text',
    chat: 'See the written conversation',
    orb: 'Voice conversation',
    offline: "Can't reach Sakhi's server. Is the server running on the laptop?",
    moodAsk: 'Ask me how I am',
    later: 'Later',
    laterLabel: 'Do the check-in later',
    silence: "I didn't hear anything. Tap and speak.",
    noMic: 'No microphone permission. Turn the mic on in Settings.',
    call: 'Call',
    listeningCaption: "I'm listening…",
  },
  hi: {
    status: { idle: 'आपकी बारी', listening: 'सुन रही है', thinking: 'सोच रही है', speaking: 'बोल रही है' },
    youSaid: 'आपने कहा',
    filler: 'हम्म, अच्छा…',
    next: 'या ये पूछो',
    save: 'सेव करो',
    saved: 'सेव हो गया',
    hint: { idle: 'दबाओ और बोलो', listening: 'बोलो, रुक जाओगी तो मैं समझ जाऊँगी', thinking: 'एक पल…', speaking: 'बीच में बोलने के लिए दबाओ' },
    back: 'बंद करो',
    big: 'बड़े अक्षर',
    chat: 'लिखी हुई बात देखो',
    orb: 'आवाज़ वाली बात',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे। लैपटॉप पर सर्वर चल रहा है?',
    moodAsk: 'मेरा हाल पूछो',
    later: 'बाद में',
    laterLabel: 'हाल-चेक बाद में करो',
    silence: 'कुछ सुनाई नहीं दिया। दबाओ और बोलो।',
    noMic: 'माइक की इजाज़त नहीं मिली। सेटिंग्स में माइक चालू करो।',
    call: 'कॉल करो',
    listeningCaption: 'मैं सुन रही हूँ…',
  },
};

// A goodbye with no voice to play (the web before a tap): long enough to read it, then Talk closes.
const BYE_MS = 2500;

// If two Talk screens are ever open at once (a double tap), only the newest speaks: never two voices.
let newestTalk = 0;

// The phone always may; a browser once the page has had a tap (navigator.userActivation, every current browser).
const canPlaySound = () =>
  Platform.OS !== 'web' ||
  !!(globalThis as { navigator?: { userActivation?: { hasBeenActive: boolean } } }).navigator?.userActivation?.hasBeenActive;

export default function Talk() {
  const lang = useLang();
  const t = T[lang];
  const reduced = useReducedMotion();
  // Opens on the conversation (8 Dec, Devansh): every answer stays on screen, one after another, and the small orb
  // below listens by itself. The big orb is one tap away.
  const [view, setView] = useState<'orb' | 'chat'>('chat');
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view; // the playback listener reads it
  }, [view]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chips, setChips] = useState(CHIPS[lang]);
  const [mode, setMode] = useState<Mode>('thinking');
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [big, setBig] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const nextId = useRef(1);

  // The orb's sound level, 0..1: her mic while she talks, Sakhi's voice while Sakhi talks. Never in React state.
  const level = useSharedValue(0);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  // Position updates every 150 ms: the caption lights each word as Sakhi says it.
  const player = useAudioPlayer(undefined, { updateInterval: 150 });
  const [spoken, setSpoken] = useState(1); // how much of her current line Sakhi has said, 0..1

  // Refs the timers and audio listeners read, so they always see the current values.
  const modeRef = useRef<Mode>('thinking');
  const vad = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastKind = useRef<Reply['kind']>(undefined); // Sakhi's last line: a mood question gives her longer to answer
  const listenNext = useRef(() => {});
  const leave = useRef(() => {}); // close Talk after a goodbye
  const byeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const setModeBoth = (m: Mode) => {
    modeRef.current = m;
    setMode(m);
  };

  const add = (m: NewMsg) => setMsgs((all) => [...all, { ...m, id: nextId.current++ } as Msg]);
  const note = (text: string) => {
    add({ who: 'note', text });
    setModeBoth('idle');
  };
  const stopVad = () => {
    if (vad.current) clearInterval(vad.current);
    vad.current = null;
    level.set(0);
  };

  // Put a server reply on screen and speak it.
  // echo: put her words (the server's `heard`) on screen; a typed question is already there.
  const show = (r: Reply, speak = true, echo = true) => {
    if (r.error) return note(r.error);
    if (r.kind === 'silence' || !r.say) return note(t.silence);
    if (r.heard && echo) add({ who: 'maa', text: r.heard });
    lastKind.current = r.kind;
    setSpoken(0);
    add({ who: 'sakhi', text: r.say, kind: r.kind, source: r.source, call: r.call, progress: r.progress,
      tell: r.tell, hospital: r.hospital });
    if (r.kind === 'danger') buzz('tick');
    const url = voiceUrl(r.audio);
    if (speak && url) {
      player.replace({ uri: url });
      player.play();
      setModeBoth('speaking');
    } else {
      setSpoken(1);
      setModeBoth('idle');
      if (r.kind === 'bye') byeTimer.current = setTimeout(() => leave.current(), BYE_MS); // no voice: read, then go
    }
  };

  // Her turn ends: send what she said.
  const finishTurn = async () => {
    if (modeRef.current !== 'listening') return;
    stopVad();
    setModeBoth('thinking');
    try {
      await recorder.stop();
      // Back to the loudspeaker for Sakhi's answer (recording mode routes iOS audio to the earpiece).
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (!recorder.uri) return note(t.silence);
      show(await turn(recorder.uri));
    } catch (e) {
      console.warn('[talk] mic turn failed:', e); // the real cause, in the dev log
      note(t.offline);
    }
  };

  // Nothing said: stop quietly and wait for a tap (no upload, no cost).
  const giveUp = async () => {
    stopVad();
    await recorder.stop().catch(() => {});
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    setModeBoth('idle');
  };

  const startListening = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return note(t.noMic);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      buzz('step');
      setModeBoth('listening');

      let since = 0, floor = 0, samples = 0, speech = 0, quiet = 0, spoke = false;
      const answering = lastKind.current === 'mood';
      const quietMs = answering ? QUIET_MOOD_MS : QUIET_MS;
      const giveUpMs = answering ? GIVE_UP_MOOD_MS : GIVE_UP_MS;
      stopVad();
      vad.current = setInterval(() => {
        since += TICK;
        const db = recorder.getStatus().metering ?? -160;
        level.set(Math.min(1, Math.max(0, (db + 60) / 45)));
        if (since < LEARN_MS) {
          floor += db;
          samples++;
          return;
        }
        const threshold = Math.max(samples ? floor / samples + 12 : -40, -45);
        if (db > threshold) {
          speech += TICK;
          quiet = 0;
          if (speech >= SPEECH_MS) spoke = true;
        } else if (spoke) {
          quiet += TICK;
          if (quiet >= quietMs) finishTurn();
        }
        if (!spoke && since > giveUpMs) giveUp();
        if (since > MAX_TURN_MS) finishTurn();
      }, TICK);
    } catch (e) {
      console.warn('[talk] could not start listening:', e);
      note(t.offline);
    }
  };
  useEffect(() => {
    listenNext.current = startListening; // the playback listener calls the latest version
  });

  // Sakhi speaks first. A browser plays sound only after a tap on the page; she tapped "Talk to Sakhi" to get here, so
  // it speaks. Opened straight from a link (no tap yet), the web shows the greeting as text.
  // Opened from Ghar's Haal-check: she has asked for it, so "Mera haal poochho" goes in place of the greeting.
  const { ask: opening } = useLocalSearchParams<{ ask?: string }>();
  useEffect(() => {
    const id = ++newestTalk;
    (opening === 'mood' ? say(t.moodAsk) : hello())   // the reply carries her words back as `heard`
      .then((r) => show(r, canPlaySound() && id === newestTalk))
      .catch(() => note(t.offline));
    return () => {
      clearTimeout(byeTimer.current); // she left by herself: the goodbye timer must not go back a second time
      if (vad.current) clearInterval(vad.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When Sakhi's voice ends it's her turn again, hands-free: listening starts by itself.
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (st) => {
      if (modeRef.current === 'speaking' && st.duration > 0) setSpoken(Math.min(1, st.currentTime / st.duration));
      if (st.didJustFinish && modeRef.current === 'speaking') {
        setSpoken(1);
        level.set(0);
        modeRef.current = 'idle';
        setMode('idle');
        // She said goodbye: Sakhi has said it back, so Talk closes by itself.
        if (lastKind.current === 'bye') leave.current();
        // Hands-free: she just talks again. In the conversation the danger card (calls, her person, the hospital)
        // stays in the thread above the orb; in the big-orb view listening would cover it, so there Sakhi waits.
        else if (lastKind.current !== 'danger' || viewRef.current === 'chat') listenNext.current();
      }
    });
    return () => sub.remove();
  }, [player, level]);

  // Sakhi's voice drives the orb (where the platform exposes the samples; the orb pulses anyway).
  useAudioSampleListener(player, (sample) => {
    if (modeRef.current !== 'speaking') return;
    const frames = sample.channels[0]?.frames ?? [];
    let sum = 0;
    for (let i = 0; i < frames.length; i += 4) sum += frames[i] * frames[i];
    level.set(Math.min(1, Math.sqrt(sum / Math.max(1, frames.length / 4)) * 4));
  });

  // The one button (and the orb): start, end her turn, or cut Sakhi off and listen.
  const mic = () => {
    if (mode === 'idle') startListening();
    else if (mode === 'listening') finishTurn();
    else if (mode === 'speaking') {
      player.pause(); // "Rok kar bolo": she can always cut Sakhi off
      level.set(0);
      startListening();
    }
  };

  const ask = async (q: string) => {
    if (mode === 'listening') await giveUp();
    setChips((all) => all.filter((x) => x !== q));
    add({ who: 'maa', text: q });
    setModeBoth('thinking');
    try {
      show(await say(q), true, false);
    } catch (e) {
      console.warn('[talk] typed turn failed:', e);
      note(t.offline);
    }
  };

  const close = () => {
    clearTimeout(byeTimer.current);
    stopVad();
    recorder.stop().catch(() => {});
    player.pause();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  useEffect(() => {
    leave.current = close; // after a goodbye, the playback listener and the timer close Talk
  });

  const lastSakhi = [...msgs].reverse().find((m) => m.who === 'sakhi') as Extract<Msg, { who: 'sakhi' }> | undefined;
  const dangerShown = lastSakhi?.kind === 'danger' && mode !== 'listening' && mode !== 'thinking';
  const lastMaa = [...msgs].reverse().find((m) => m.who === 'maa' || m.who === 'note');
  // A mood question is on screen: she can stop the check ("baad mein"); nothing is scored, Sakhi asks another day.
  const inMood = lastSakhi?.kind === 'mood' && mode !== 'thinking';
  const later = () => {
    player.pause();
    ask(t.later);
  };
  const laterBtn = inMood ? (
    <PressScale onPress={later} label={t.laterLabel} style={s.laterBtn}>
      <Text style={s.laterText}>{t.later}</Text>
    </PressScale>
  ) : null;
  const size = big ? 21 : 18;

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={s.header}>
        <PressScale onPress={close} label={t.back} style={s.round} glass>
          <Icon name={view === 'orb' ? 'close' : 'back'} size={22} color={c.ink} />
        </PressScale>
        <View style={s.fill}>
          <Text style={s.title} accessibilityRole="header">Sakhi</Text>
          <View style={s.statusRow} accessibilityLiveRegion="polite">
            <View style={[s.dot, { backgroundColor: mode === 'idle' ? c.muted : c.teal }]} />
            <Text style={[s.status, mode !== 'idle' && { color: c.tealInk }]}>{t.status[mode]}</Text>
          </View>
        </View>
        {view === 'chat' && (
          <PressScale onPress={() => setBig(!big)} role="checkbox" checked={big} label={t.big}
            style={[s.round, s.bigBtn, big && { backgroundColor: c.blush, borderColor: c.pink3 }]} glass={!big}>
            <Text style={[s.bigA, big && { color: c.roseD }]}>A<Text style={s.bigAPlus}>A</Text></Text>
          </PressScale>
        )}
        {/* Switch between the voice orb and the written conversation (no animation: it's a view toggle) */}
        <PressScale onPress={() => setView(view === 'orb' ? 'chat' : 'orb')} label={view === 'orb' ? t.chat : t.orb}
          style={[s.round, s.bigBtn]} glass>
          <Icon name={view === 'orb' ? 'chat' : 'mic'} size={20} color={c.rose} />
        </PressScale>
      </View>

      {view === 'orb' ? (
        // ---- Voice view: the orb, a caption, and one button ----
        <View style={s.voice}>
          {/* A danger reply is read whole: the orb steps back (60%) to give its words and buttons the room */}
          <View style={[s.orbArea, dangerShown && s.orbAreaDanger]}>
            <Animated.View style={[mo.orbFit, dangerShown && mo.orbFitDanger]}>
              <Orb level={level} mode={mode} reduced={reduced} onPress={mic} label={t.hint[mode]} />
            </Animated.View>
          </View>

          <View style={s.caption} accessibilityLiveRegion="polite">
            {mode === 'listening' ? (
              <>
                <Text style={s.captionMain}>{t.listeningCaption}</Text>
                <Wave level={level} still={reduced} />
              </>
            ) : mode === 'thinking' ? (
              <>
                {lastMaa && <Text style={s.captionSmall} numberOfLines={2}>“{lastMaa.text}”</Text>}
                <Text style={s.captionMain}>{t.filler}</Text>
              </>
            ) : lastSakhi ? (
              <Animated.View key={lastSakhi.id} style={[s.captionInner, mo.arrive]}>
                {/* A danger answer sits in a red-tinted box that pulses once as it arrives */}
                <Animated.View style={lastSakhi.kind === 'danger' ? [s.dangerBox, !reduced && mo.pulse] : null}>
                  {/* Word by word as she speaks; a danger line is whole and readable from the first moment */}
                  <Spoken text={lastSakhi.text} said={mode === 'speaking' && lastSakhi.kind !== 'danger' ? spoken : 1}
                    whole={lastSakhi.kind === 'danger'} style={[s.captionMain, lastSakhi.kind === 'danger' && s.captionDanger]} />
                </Animated.View>
                {(lastSakhi.kind === 'card' || lastSakhi.kind === 'elders') && lastSakhi.source?.url ? (
                  <PressScale onPress={() => Linking.openURL(lastSakhi.source!.url)} role="link" style={s.sourceChip}>
                    <Icon name="shield" size={14} color={c.tealInk} />
                    <Text style={s.sourceChipText} numberOfLines={1}>{lastSakhi.source.name}</Text>
                  </PressScale>
                ) : null}
                {lastSakhi.kind === 'danger' && (
                  <View style={s.calls}>
                    {(lastSakhi.call ?? []).filter(([k]) => TEL.has(k)).map(([k, label]) => (
                      <PressScale key={k} onPress={() => Linking.openURL(`tel:${k}`)} label={`${t.call} ${label}`} style={s.callPillRed}>
                        <Icon name="phone" size={16} color="#FFFFFF" />
                        <Text style={s.callText}>{label}</Text>
                      </PressScale>
                    ))}
                  </View>
                )}
                {lastSakhi.hospital && <HospitalLink />}
                {lastSakhi.tell && <TellRow tell={lastSakhi.tell} />}
              </Animated.View>
            ) : lastMaa ? (
              <Text style={s.captionSmall}>{lastMaa.text}</Text>
            ) : null}
          </View>

          <View style={s.voiceDock}>
            <PressScale onPress={mic} disabled={mode === 'thinking'} label={t.hint[mode]}
              style={[s.mic, mode === 'listening' && { backgroundColor: c.teal }, mode === 'thinking' && { opacity: 0.6 }]}>
              <Icon name={mode === 'listening' ? 'check' : mode === 'speaking' ? 'pause' : 'mic'} size={30} color="#FFFFFF" />
            </PressScale>
            <Text style={s.hint}>{t.hint[mode]}</Text>
            {laterBtn}
          </View>
        </View>
      ) : (
        // ---- Chat view: the written conversation, sources, saving, question chips ----
        <>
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
                    <Text style={s.caption2}>{t.youSaid}</Text>
                  </Animated.View>
                );
              // The line Sakhi is saying lights up word by word; a danger line is whole from the first moment.
              const speaking = mode === 'speaking' && m.id === lastSakhi?.id && m.kind !== 'danger';
              const body = (
                <Spoken text={m.text} said={speaking ? spoken : 1} whole
                  style={[s.text, { fontSize: size, lineHeight: size * 1.45 }, m.kind === 'danger' && s.dangerText]} />
              );
              if (m.kind === 'danger')
                return (
                  <Animated.View key={m.id} style={[s.card, s.danger, mo.arrive]}>
                    {body}
                    <View style={s.calls}>
                      {(m.call ?? []).filter(([k]) => TEL.has(k)).map(([k, label]) => (
                        <PressScale key={k} onPress={() => Linking.openURL(`tel:${k}`)} label={`${t.call} ${label}`} style={s.callPill}>
                          <Icon name="phone" size={16} color="#FFFFFF" />
                          <Text style={s.callText}>{label}</Text>
                        </PressScale>
                      ))}
                    </View>
                    {m.hospital && <HospitalLink onDark />}
                    {m.tell && <TellRow tell={m.tell} onDark />}
                  </Animated.View>
                );
              const sourced = m.kind === 'card' || m.kind === 'elders';
              return (
                <Animated.View key={m.id} style={[sourced ? s.card : [s.bubble, s.sakhi], mo.arrive]}>
                  {m.progress && <Text style={s.caption2}>{m.progress}</Text>}
                  {body}
                  {m.tell && <TellRow tell={m.tell} />}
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

            {mode === 'listening' && (
              <Animated.View style={[s.maaWrap, mo.arrive]}>
                <View style={[s.bubble, s.listenBubble]}>
                  <Wave level={level} still={reduced} small />
                </View>
                <Text style={s.caption2}>{t.listeningCaption}</Text>
              </Animated.View>
            )}

            {mode === 'thinking' && (
              <Animated.View style={[s.bubble, s.sakhi, s.thinking, mo.arrive]}>
                <Text style={[s.text, { fontSize: size }]}>{t.filler}</Text>
                <Dots reduced={reduced} />
              </Animated.View>
            )}

            {chips.length > 0 && mode === 'idle' && (
              <Animated.View style={[s.suggest, mo.arrive]}>
                <Text style={s.caption2}>{t.next}</Text>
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

          <View style={s.dock}>
            {/* The same orb, small: it moves with her voice and Sakhi's, and listens by itself after each answer */}
            <Orb level={level} mode={mode} reduced={reduced} onPress={mic} label={t.hint[mode]} size={92} />
            <Text style={s.hint}>{t.hint[mode]}</Text>
            {laterBtn}
          </View>
        </>
      )}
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

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: f.bold, fontSize: 21, lineHeight: 26, color: c.rose },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { fontFamily: f.medium, fontSize: 14, color: c.muted },
  bigBtn: { borderWidth: 1.5, borderColor: c.border },
  bigA: { fontFamily: f.bold, fontSize: 14, color: c.muted },
  bigAPlus: { fontSize: 20 },

  // Voice view
  voice: { flex: 1, alignItems: 'center', paddingHorizontal: 24 },
  orbArea: { flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center' },
  orbAreaDanger: { flexGrow: 0, flexShrink: 0, minHeight: 168, height: 168 },
  caption: { minHeight: 132, width: '100%', alignItems: 'center', justifyContent: 'flex-start', gap: 6 },
  captionInner: { alignItems: 'center', gap: 12, width: '100%' },
  captionMain: { fontFamily: f.medium, fontSize: 20, lineHeight: 29, color: c.ink, textAlign: 'center' },
  captionDanger: { color: c.redInk, fontSize: 18, lineHeight: 26 },
  dangerBox: { backgroundColor: c.redL, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1.5, borderColor: c.redLine },
  sourceChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 300, minHeight: 36, paddingHorizontal: 12,
    borderRadius: 999, backgroundColor: c.tealL,
  },
  sourceChipText: { fontFamily: f.semi, fontSize: 13, color: c.tealInk, flexShrink: 1 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40 },
  waveBar: { width: 6, height: 36, borderRadius: 3, backgroundColor: c.teal },
  waveSmall: { gap: 4, height: 24 },
  waveBarSmall: { width: 4, height: 22, borderRadius: 2, backgroundColor: '#FFFFFF' },
  listenBubble: { backgroundColor: c.teal, borderRadius: 20, borderBottomRightRadius: 6, paddingVertical: 10 },
  captionSmall: { fontFamily: f.regular, fontSize: 15, lineHeight: 21, color: c.muted, textAlign: 'center' },
  voiceDock: { alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 12 },
  mic: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center',
    borderWidth: 6, borderColor: c.blush,
  },
  callPillRed: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 16, borderRadius: 999,
    backgroundColor: c.red,
  },

  // Chat view
  thread: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16, gap: 12 },
  bubble: { maxWidth: '86%', paddingHorizontal: 16, paddingVertical: 12 },
  sakhi: { alignSelf: 'flex-start', backgroundColor: c.card, borderRadius: 20, borderBottomLeftRadius: 6 },
  maaWrap: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '86%', gap: 4 },
  maa: { maxWidth: '100%', backgroundColor: c.rose, borderRadius: 20, borderBottomRightRadius: 6 },
  text: { fontFamily: f.regular, color: c.ink },
  maaText: { color: '#FFFFFF' },
  caption2: { fontFamily: f.regular, fontSize: 13, color: c.muted },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteWrap: { alignSelf: 'center', maxWidth: '90%', backgroundColor: c.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  note: { fontFamily: f.medium, fontSize: 14, color: c.muted, textAlign: 'center' },

  card: {
    alignSelf: 'flex-start', width: '92%', backgroundColor: c.card, borderRadius: 16, padding: 16, gap: 10,
    shadowColor: c.rose, shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2,
  },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  sourceText: { flex: 1, fontFamily: f.bold, fontSize: 14, color: c.tealInk },
  save: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },

  danger: { backgroundColor: c.red, shadowOpacity: 0 },
  dangerText: { color: '#FFFFFF', fontFamily: f.semi },
  calls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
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
    backgroundColor: c.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingBottom: 10,
    alignItems: 'center', gap: 8,
    shadowColor: c.rose, shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: -6 }, elevation: 8,
  },
  hint: { fontFamily: f.semi, fontSize: 15, color: c.muted, textAlign: 'center' },
  laterBtn: { minHeight: 48, paddingHorizontal: 20, justifyContent: 'center', alignSelf: 'center' },
  laterText: { fontFamily: f.semi, fontSize: 16, color: c.roseD, textDecorationLine: 'underline' },
});

const mo = css.create({
  // The orb steps back for a danger reply: 280 -> 168 px of room, 200 ms.
  orbFit: {
    transform: [{ scale: 1 }], marginVertical: 0,
    transitionProperty: ['transform', 'marginVertical'], transitionDuration: '200ms', transitionTimingFunction: CSS_EASE_OUT,
  },
  orbFitDanger: { transform: [{ scale: 0.6 }], marginVertical: -56 },
  // The danger box arrives with one firm pulse (not a loop: it is an event, not a state).
  pulse: {
    animationName: { '0%': { transform: [{ scale: 0.94 }] }, '45%': { transform: [{ scale: 1.03 }] }, '100%': { transform: [{ scale: 1 }] } },
    animationDuration: '420ms', animationTimingFunction: CSS_EASE_OUT,
  },
  // A new message (or a new caption) rises 10 px and fades in, 220 ms.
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
});

// Sakhi's line, lit word by word as she says it: the whole line is laid out from the start (nothing jumps), the
// words still to come are a lighter, still readable tone. A word lights just before it is heard (1.08x), never after.
function Spoken({ text, said, style, whole }: { text: string; said: number; style: object; whole?: boolean }) {
  const words = text.split(' ');
  const n = said >= 1 ? words.length : Math.min(words.length, Math.ceil(words.length * said * 1.08));
  return (
    <Text style={style} numberOfLines={whole ? undefined : 6}>
      {words.slice(0, n).join(' ')}
      {n < words.length && <Text style={{ color: c.unsaid }}>{(n ? ' ' : '') + words.slice(n).join(' ')}</Text>}
    </Text>
  );
}

// While she talks: five bars that move with her voice (the same level that drives the orb), on the UI thread.
const WAVE = [0.55, 0.85, 1, 0.8, 0.6];
function Wave({ level, still, small }: { level: SharedValue<number>; still: boolean; small?: boolean }) {
  return (
    <View style={[s.wave, small && s.waveSmall]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {WAVE.map((k, i) => <Bar key={i} k={k} level={level} still={still} small={small} />)}
    </View>
  );
}
function Bar({ k, level, still, small }: { k: number; level: SharedValue<number>; still: boolean; small?: boolean }) {
  const look = useAnimatedStyle(() => ({ transform: [{ scaleY: still ? 0.5 : 0.2 + Math.min(1, level.get() * k * 1.4) * 0.8 }] }));
  return <Animated.View style={[s.waveBar, small && s.waveBarSmall, look]} />;
}
