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
import { Keyboard, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { css, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { conversation, hello, say, timeline, turn, voiceUrl, type Reply } from './api';
import { remindPlans } from './reminders';
import { HospitalLink, TellRow } from './Help';
import { Orb } from './Orb';
import { c, f, themed } from './theme';
import { addTaken, addToday, buzz, CSS_EASE_OUT, Glow, Icon, NO_RING, PressScale, TEL, useLang } from './ui';

// Everything Sakhi says comes from the server: cards, danger help and mood questions are fixed text there.
// old: from an earlier visit (the conversation view only; the voice view shows this visit)
type Msg =
  | { id: number; who: 'maa'; text: string; old?: boolean }
  | { id: number; who: 'sakhi'; text: string; kind: Reply['kind']; source?: Reply['source']; call?: Reply['call']; progress?: string;
      tell?: Reply['tell']; hospital?: boolean; old?: boolean }
  | { id: number; who: 'note'; text: string };

type DistOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
type NewMsg = DistOmit<Msg, 'id'>; // Omit that keeps the union apart
type Mode = 'idle' | 'listening' | 'thinking' | 'speaking';

// Real questions sent to the server as typed text; the server routes them like speech.
const CHIPS = {
  en: ['What should I eat to build my blood?', 'Should I throw away the first yellow milk?', 'Ask me how I am'],
  hi: ['ख़ून बढ़ाने के लिए क्या खाऊँ?', 'पहला पीला दूध फेंक दूँ?', 'मेरा हाल पूछो'],
};

// Hands-free turn-taking: learn the room's noise for 0.4 s, her speech counts after 0.2 s above it, and 3 s of
// quiet ends her turn (0.8 s and 1.5 s cut mothers off mid-sentence when they paused to think; a tap on the tick
// sends at once). A mood question gets 2.5 s
// and 15 s to start: those answers need thought. Nothing said in time: stop listening and wait for a tap.
const TICK = 80;
const LEARN_MS = 400;
const MARGIN_DB = 10; // speech: this far above the room's quiet
const FLOOR_RISE = 0.02; // the quiet level follows a louder room slowly (about 4 s), and a quieter one at once
const SPEECH_MS = 200;
const QUIET_MS = 3000; // 13 Dec: 1.5 s cut "I want to have...", 2.2 s "two rotis with..." while she thought
const QUIET_MOOD_MS = 2500;
const GIVE_UP_MS = 8000;
const GIVE_UP_MOOD_MS = 15000;
const MAX_TURN_MS = 60000; // a long story is sent at 60 s; a tap on the tick sends it any time

const T = {
  en: {
    status: { idle: 'Your turn', listening: 'Sakhi is listening…', thinking: 'Sakhi is thinking…', speaking: 'Sakhi is speaking…' },
    sos: 'Help, emergency',
    youSaid: 'You said',
    filler: 'Hmm, okay…',
    next: 'Or ask this',
    save: 'Save',
    saved: 'Saved',
    hint: { idle: 'Tap and speak', listening: "Speak, then tap the tick when you're done", thinking: 'One moment…', speaking: 'Tap to speak in between' },
    back: 'Close',
    big: 'Large text',
    chat: 'Type, or see the written conversation',
    typePh: 'Type to Sakhi…',
    send: 'Send',
    orb: 'Voice conversation',
    offline: "Can't reach Sakhi's server. Is the server running on the laptop?",
    moodAsk: 'Ask me how I am',
    later: 'Later',
    laterLabel: 'Do the check-in later',
    silence: "I didn't hear anything. Tap and speak.",
    noMic: 'No microphone permission. Turn the mic on in Settings.',
    call: 'Call',
    listeningCaption: "I'm listening…",
    doneTap: 'Done? Tap the tick below',
    slow: 'That took too long. Please say it once more.',
    type: 'Type',
    typeLabel: 'Type to Sakhi: she answers out loud',
    typeOff: 'Stop typing, talk instead',
    plan: "Today's food plan",
    replay: 'Replay answer',
    showChat: 'Show conversation',
    mute: 'Mute Sakhi',
    unmute: 'Unmute Sakhi',
  },
  hi: {
    status: { idle: 'आपकी बारी', listening: 'सखी सुन रही है…', thinking: 'सखी सोच रही है…', speaking: 'सखी बोल रही है…' },
    sos: 'मदद, इमरजेंसी',
    youSaid: 'आपने कहा',
    filler: 'हम्म, अच्छा…',
    next: 'या ये पूछो',
    save: 'सेव करो',
    saved: 'सेव हो गया',
    hint: { idle: 'दबाओ और बोलो', listening: 'बोलो, फिर बात पूरी होने पर टिक दबाओ', thinking: 'एक पल…', speaking: 'बीच में बोलने के लिए दबाओ' },
    back: 'बंद करो',
    big: 'बड़े अक्षर',
    chat: 'लिखो, या लिखी हुई बात देखो',
    typePh: 'सखी को लिखो…',
    send: 'भेजो',
    orb: 'आवाज़ वाली बात',
    offline: 'सखी के सर्वर से जुड़ नहीं पा रहे। लैपटॉप पर सर्वर चल रहा है?',
    moodAsk: 'मेरा हाल पूछो',
    later: 'बाद में',
    laterLabel: 'हाल-चेक बाद में करो',
    silence: 'कुछ सुनाई नहीं दिया। दबाओ और बोलो।',
    noMic: 'माइक की इजाज़त नहीं मिली। सेटिंग्स में माइक चालू करो।',
    call: 'कॉल करो',
    listeningCaption: 'मैं सुन रही हूँ…',
    doneTap: 'बात पूरी हो गई? नीचे टिक दबाओ',
    slow: 'जवाब आने में बहुत देर हो गई। एक बार फिर से बोलो।',
    type: 'लिखो',
    typeLabel: 'सखी को लिखो: वो बोलकर जवाब देगी',
    typeOff: 'लिखना बंद करो, बोलकर बात करो',
    plan: 'आज का खाने का प्लान',
    replay: 'जवाब फिर सुनो',
    showChat: 'पूरी बात देखो',
    mute: 'सखी की आवाज़ बंद करो',
    unmute: 'सखी की आवाज़ चालू करो',
  },
};

// A goodbye with no voice to play (the web before a tap): long enough to read it, then Talk closes.
const BYE_MS = 2500;

// Mute or unmute Sakhi's voice (expo-audio's own property; set here, outside the component, for the React compiler).
const silence = (p: { muted: boolean }, on: boolean) => {
  p.muted = on;
};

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
  // Opens on the voice view (9 Dec, Divya: the listening design; this reverses the 8 Dec "opens on the conversation").
  // The written conversation is one tap away (bottom right), and every answer stays there.
  const [view, setView] = useState<'orb' | 'chat'>('orb');
  const [muted, setMuted] = useState(false);
  const lastUrl = useRef<string | null>(null); // Sakhi's last answer, for "Replay answer"
  const [canReplay, setCanReplay] = useState(false);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view; // the playback listener reads it
  }, [view]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const alive = useRef(true); // false once Talk has closed
  const [chips, setChips] = useState(CHIPS[lang]);
  const [mode, setMode] = useState<Mode>('thinking');
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [big, setBig] = useState(false);
  const [draft, setDraft] = useState(''); // what she is typing
  // Typing in the voice view (11 Dec, Divya: some days she doesn't feel like talking): one tap on Type opens a box
  // under the orb; Sakhi still answers out loud, the orb and the caption as always.
  const [typing, setTyping] = useState(false);
  const [focused, setFocused] = useState(false);
  // She typed (or opened the box): after Sakhi's answer the mic stays off until she taps it.
  const noListen = useRef(false);
  const send = () => {
    const q = draft.trim().replace(/\s+/g, ' ');
    if (!q || modeRef.current === 'thinking') return;
    setDraft('');
    noListen.current = true;
    if (view === 'orb') Keyboard.dismiss(); // the answer, the orb and the caption get the room back
    ask(q);
  };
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
    if (!alive.current) return; // an answer that came after she left Talk: its player is gone (13 Dec: 'replace' failed)
    if (r.error) return note(r.error);
    if (r.kind === 'silence' || !r.say) return note(t.silence);
    if (r.heard && echo) add({ who: 'maa', text: r.heard });
    // "Just fed him": counted where she would have tapped (Ghar's and Baby's counters), the same as a tap
    if (r.log?.feeds) addToday('feeds');
    if (r.log?.wees) addToday('wees');
    if (r.log?.poos) addToday('poos');
    if (r.log?.took) addTaken(r.log.took); // "calcium le li": ticked on Ghar
    // An appointment she told Sakhi: its reminders, now (Journey reschedules them too when it opens)
    if (r.log?.plan) timeline().then((d) => remindPlans(d.plans, d.vaccines, d.day, lang)).catch(() => {});
    lastKind.current = r.kind;
    setSpoken(0);
    add({ who: 'sakhi', text: r.say, kind: r.kind, source: r.source, call: r.call, progress: r.progress,
      tell: r.tell, hospital: r.hospital });
    if (r.kind === 'danger') buzz('tick');
    const url = voiceUrl(r.audio);
    lastUrl.current = url ?? null;
    setCanReplay(!!url);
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

  // A turn that timed out (api.ts TURN_MS) asks her to say it again; anything else is the server not reachable.
  const slowOr = (e: unknown) => ((e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError' ? t.slow : t.offline);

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
      note(slowOr(e));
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
    noListen.current = false; // she is talking again: hands-free from here
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return note(t.noMic);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      buzz('step');
      setModeBoth('listening');

      // The room's quiet (13 Dec: learnt once in the first 0.4 s, it became her own voice when she spoke at once, and
      // then nothing she said counted): the lowest level heard, down at once in any gap between words, up slowly in
      // a noisy hall. Speech is MARGIN_DB above it.
      let since = 0, floor = 0, heard = false, peak = -160, speech = 0, quiet = 0, spoke = false;
      const answering = lastKind.current === 'mood';
      const quietMs = answering ? QUIET_MOOD_MS : QUIET_MS;
      const giveUpMs = answering ? GIVE_UP_MOOD_MS : GIVE_UP_MS;
      stopVad();
      vad.current = setInterval(() => {
        since += TICK;
        const db = recorder.getStatus().metering ?? -160;
        level.set(Math.min(1, Math.max(0, (db + 60) / 45)));
        const threshold = () => Math.max(floor + MARGIN_DB, -50);
        if (db > -100) {   // below: the mic isn't giving levels yet
          if (!heard) floor = db;
          heard = true;
          if (db < floor) floor = db;
          else if (db <= threshold()) floor += (db - floor) * FLOOR_RISE; // only quiet sounds raise it, never her voice
          peak = Math.max(peak, db);
          if (since >= LEARN_MS) {
            if (db > threshold()) {
              speech += TICK;
              quiet = 0;
              if (speech >= SPEECH_MS) spoke = true;
            } else if (spoke) {
              quiet += TICK;
              if (quiet >= quietMs) return void finishTurn();
            }
          }
        }
        if (!spoke && since > giveUpMs) {
          // Never a silent stop: anything louder than the room goes to Whisper (it says if it was nothing); else she is told
          if (heard && peak > threshold()) finishTurn();
          else giveUp().then(() => note(t.silence));
          return;
        }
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
    // What she talked about before (13 Dec, Divya): above this visit, in the conversation view. Offline: just this visit.
    conversation()
      .then(({ items }) => {
        const past: Msg[] = items.flatMap((x) => [
          { id: -2 * x.id - 1, who: 'maa' as const, text: x.said, old: true },
          { id: -2 * x.id, who: 'sakhi' as const, text: x.say, kind: x.kind, source: x.source ?? undefined, old: true },
        ]);
        setMsgs((all) => [...past, ...all.filter((m) => !('old' in m && m.old))]); // replaced, never added twice
      })
      .catch(() => {});
    alive.current = true;
    console.warn('[talk] opened');
    return () => {
      console.warn('[talk] closed');
      alive.current = false;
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
        else if (!noListen.current && (lastKind.current !== 'danger' || viewRef.current === 'chat')) listenNext.current();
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
    setTyping(false); // the mic means she wants to talk: the box closes
    if (mode === 'idle') startListening();
    else if (mode === 'listening') finishTurn();
    else if (mode === 'speaking') {
      player.pause(); // "Rok kar bolo": she can always cut Sakhi off
      level.set(0);
      startListening();
    }
  };

  // A tapped or typed question is answered aloud (11 Dec, Divya; this reverses 9 Dec's quiet typed answers), unless
  // she muted Sakhi (the speaker button, beside the box too). After a typed one Sakhi doesn't start listening.
  const ask = async (q: string) => {
    if (modeRef.current === 'listening') await giveUp();
    if (modeRef.current === 'speaking') {
      player.pause();
      level.set(0);
    }
    setChips((all) => all.filter((x) => x !== q));
    add({ who: 'maa', text: q });
    setModeBoth('thinking');
    try {
      show(await say(q), true, false);
    } catch (e) {
      console.warn('[talk] typed turn failed:', e);
      note(slowOr(e));
    }
  };

  // Say the last answer again, from the start (cuts her turn short if she was being listened to).
  const replay = async () => {
    if (!lastUrl.current) return;
    if (modeRef.current === 'listening') await giveUp();
    player.seekTo(0);
    player.play();
    setSpoken(0);
    setModeBoth('speaking');
  };
  const toggleMute = () => {
    silence(player, !muted);
    setMuted(!muted);
  };
  const toggleTyping = () => {
    if (typing) return setTyping(false);
    if (modeRef.current === 'listening') giveUp();
    noListen.current = true;
    setTyping(true);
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

  const lastSakhi = [...msgs].reverse().find((m) => m.who === 'sakhi' && !m.old) as Extract<Msg, { who: 'sakhi' }> | undefined;
  const dangerShown = lastSakhi?.kind === 'danger' && mode !== 'listening' && mode !== 'thinking';
  const lastMaa = [...msgs].reverse().find((m) => (m.who === 'maa' && !m.old) || m.who === 'note');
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

  // The voice view's next steps, once Sakhi has answered (never under a danger answer: its calls come first).
  type Action = { id: 'replay' | 'plan' | 'chat' | 'ask'; label: string; icon?: 'bowl' | 'replay' | 'chat' };
  const actions: Action[] = [
    ...(lastSakhi && canReplay ? [{ id: 'replay', label: t.replay, icon: 'replay' } as const] : []),
    { id: 'plan', label: t.plan, icon: 'bowl' },
    { id: 'chat', label: t.showChat, icon: 'chat' },
    ...chips.map((q) => ({ id: 'ask', label: q }) as const),
  ];
  const act = (a: Action) => {
    if (a.id === 'replay') replay();
    else if (a.id === 'plan') router.navigate('/food');
    else if (a.id === 'chat') setView('chat');
    else ask(a.label);
  };
  const showActions = !!lastSakhi && lastSakhi.kind !== 'danger' && (mode === 'idle' || mode === 'listening') && !inMood &&
    !(typing && focused);
  // The orb steps back for a danger answer's buttons, or for a phone's keyboard while she types (once she sends, the
  // keyboard goes and the orb is big again for the answer). The web has no keyboard that takes the room.
  const small = dangerShown || (typing && focused && Platform.OS !== 'web');

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={s.header}>
        <PressScale onPress={close} label={t.back} style={s.round}>
          <Icon name="close" size={22} color={c.ink} />
        </PressScale>
        {/* Who is talking now, in the middle: a rose dot while Sakhi listens, thinks or speaks */}
        <View style={[s.fill, s.statusRow]} accessibilityLiveRegion="polite">
          <View style={[s.dot, { backgroundColor: mode === 'idle' ? c.faint : c.rose }]} />
          <Text style={s.status} accessibilityRole="header" numberOfLines={1}>{t.status[mode]}</Text>
        </View>
        {view === 'chat' && (
          <PressScale onPress={() => setBig(!big)} role="checkbox" checked={big} label={t.big}
            style={[s.round, s.bigBtn, big && { backgroundColor: c.blush, borderColor: c.pink3 }]}>
            <Text style={[s.bigA, big && { color: c.roseD }]}>A<Text style={s.bigAPlus}>A</Text></Text>
          </PressScale>
        )}
        {/* Back to the voice view (in the voice view the switch sits by the controls, bottom right) */}
        {view === 'chat' && (
          <PressScale onPress={() => setView('orb')} label={t.orb} style={[s.round, s.bigBtn]}>
            <Icon name="mic" size={20} color={c.rose} />
          </PressScale>
        )}
        <PressScale onPress={() => router.push('/madad')} label={t.sos} style={s.sos}>
          <Text style={s.sosText}>SOS</Text>
        </PressScale>
      </View>

      {view === 'orb' ? (
        // ---- Voice view: the orb, a caption, and one button (or a box to type in) ----
        <KeyboardAvoidingView style={s.voice} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* A danger reply is read whole: the orb steps back (60%) to give its words and buttons the room */}
          <View style={[s.orbArea, small && s.orbAreaDanger]}>
            {/* A soft rose wash behind the orb */}
            <View style={s.wash} pointerEvents="none">
              <Glow color={c.heroC} opacity={0.3} />
            </View>
            <Animated.View style={[mo.orbFit, small && mo.orbFitDanger]}>
              <Orb level={level} mode={mode} reduced={reduced} onPress={mic} label={t.hint[mode]} />
            </Animated.View>
          </View>

          <View style={s.caption} accessibilityLiveRegion="polite">
            {mode === 'listening' ? (
              <>
                <Text style={s.captionMain}>{t.listeningCaption}</Text>
                <Wave level={level} still={reduced} />
                <Text style={s.captionSmall}>{t.doneTap}</Text>
              </>
            ) : mode === 'thinking' ? (
              // Her own words, big, while Sakhi thinks about them
              <>
                {lastMaa && <Text style={s.quote} numberOfLines={4}>“{lastMaa.text}”</Text>}
                <Text style={s.captionSmall}>{t.filler}</Text>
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

          {/* After an answer: things to do next, rising in one after another */}
          {showActions && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.actionsScroll} contentContainerStyle={s.actions}
              keyboardShouldPersistTaps="handled">
              {actions.map((a, i) => (
                <Animated.View key={`${lastSakhi?.id}-${a.label}`} style={[!reduced && mo.arrive, { animationDelay: `${i * 70}ms` }]}>
                  <PressScale onPress={() => act(a)} style={s.action}>
                    {a.icon && <Icon name={a.icon} size={16} color={c.roseD} />}
                    <Text style={s.actionText} numberOfLines={1}>{a.label}</Text>
                  </PressScale>
                </Animated.View>
              ))}
            </ScrollView>
          )}

          {/* Type instead of talking: the answer still comes in Sakhi's voice */}
          {typing && (
            <Animated.View style={[s.typeRowVoice, !reduced && mo.arrive]}>
              <TextInput autoFocus value={draft} onChangeText={setDraft} placeholder={t.typePh} placeholderTextColor={c.faint}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onSubmitEditing={send} returnKeyType="send"
                multiline maxLength={300} submitBehavior="submit" accessibilityLabel={t.typePh}
                selectionColor={c.pink3} cursorColor={c.rose} style={s.typeBox} />
              <PressScale onPress={send} disabled={!draft.trim() || mode === 'thinking'} label={t.send}
                style={[s.sendBtn, (!draft.trim() || mode === 'thinking') && { opacity: 0.5 }]}>
                <Icon name="send" size={20} color={c.onRose} />
              </PressScale>
            </Animated.View>
          )}

          {/* The controls: Type · the one button · sound and the conversation (who has the turn is in the header) */}
          <View style={s.controls}>
            <View style={s.controlSide}>
              <PressScale onPress={toggleTyping} role="checkbox" checked={typing} label={typing ? t.typeOff : t.typeLabel}
                style={[s.typePill, typing && s.typePillOn]}>
                <Icon name="keyboard" size={18} color={typing ? c.roseD : c.muted} />
                <Text style={[s.typePillText, typing && { color: c.roseD }]} numberOfLines={1}>{t.type}</Text>
              </PressScale>
            </View>
            <PressScale onPress={mic} disabled={mode === 'thinking'} label={t.hint[mode]}
              style={[s.mic, mode === 'thinking' && { opacity: 0.6 }]}>
              <Icon name={mode === 'listening' ? 'check' : mode === 'speaking' ? 'pause' : 'mic'} size={28} color="#FFFFFF" />
            </PressScale>
            <View style={[s.controlSide, s.controlRight]}>
              <PressScale onPress={toggleMute} role="checkbox" checked={muted} label={muted ? t.unmute : t.mute}
                style={[s.round, s.bigBtn, muted && { backgroundColor: c.blush, borderColor: c.pink3 }]}>
                <Icon name={muted ? 'volumeOff' : 'volume'} size={20} color={muted ? c.roseD : c.muted} />
              </PressScale>
              <PressScale onPress={() => setView('chat')} label={t.chat} style={[s.round, s.bigBtn]}>
                <Icon name="chat" size={20} color={c.muted} />
              </PressScale>
            </View>
          </View>
          {laterBtn}
        </KeyboardAvoidingView>
      ) : (
        // ---- Chat view: the written conversation, sources, saving, question chips, and a box to type in ----
        <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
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
            {/* Type, or talk: the same orb, small, beside the box; once she has typed, it becomes Send */}
            <View style={s.typeRow}>
              <PressScale onPress={toggleMute} role="checkbox" checked={muted} label={muted ? t.unmute : t.mute}
                style={[s.round, s.bigBtn, muted && { backgroundColor: c.blush, borderColor: c.pink3 }]}>
                <Icon name={muted ? 'volumeOff' : 'volume'} size={18} color={muted ? c.roseD : c.muted} />
              </PressScale>
              <TextInput value={draft} onChangeText={setDraft} placeholder={t.typePh} placeholderTextColor={c.faint}
                onFocus={() => modeRef.current === 'listening' && giveUp()} onSubmitEditing={send} returnKeyType="send"
                multiline maxLength={300} submitBehavior="submit" accessibilityLabel={t.typePh}
                selectionColor={c.pink3} cursorColor={c.rose} style={s.typeBox} />
              {draft.trim() ? (
                <PressScale onPress={send} disabled={mode === 'thinking'} label={t.send} style={[s.sendBtn, mode === 'thinking' && { opacity: 0.5 }]}>
                  <Icon name="send" size={20} color={c.onRose} />
                </PressScale>
              ) : (
                <Orb level={level} mode={mode} reduced={reduced} onPress={mic} label={t.hint[mode]} size={56} />
              )}
            </View>
            <Text style={s.hint}>{t.hint[mode]}</Text>
            {laterBtn}
          </View>
        </KeyboardAvoidingView>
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

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8, minHeight: 56 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { flexShrink: 1, fontFamily: f.semi, fontSize: 16, lineHeight: 22, color: c.ink },
  bigBtn: { borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  sos: { height: 32, borderRadius: 16, paddingHorizontal: 12, backgroundColor: c.red, alignItems: 'center', justifyContent: 'center' },
  sosText: { fontFamily: f.bold, fontSize: 12, color: c.onRose, letterSpacing: 0.4 },
  bigA: { fontFamily: f.bold, fontSize: 14, color: c.muted },
  bigAPlus: { fontSize: 20 },

  // Voice view
  voice: { flex: 1, alignItems: 'center', paddingHorizontal: 24 },
  orbArea: { flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center' },
  wash: { position: 'absolute', width: 440, height: 440 },
  quote: { fontFamily: f.semi, fontSize: 22, lineHeight: 31, color: c.ink, textAlign: 'center' },
  actionsScroll: { flexGrow: 0, alignSelf: 'stretch', marginHorizontal: -24, marginBottom: 4 },
  actions: { gap: 8, paddingHorizontal: 24, paddingVertical: 6 },
  action: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 999,
    borderWidth: 1, borderColor: c.border, backgroundColor: c.card,
  },
  actionText: { fontFamily: f.semi, fontSize: 14, color: c.ink, maxWidth: 260 },
  controls: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingTop: 8, paddingBottom: 10 },
  controlSide: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  controlRight: { justifyContent: 'flex-end' },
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
  mic: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center',
    shadowColor: c.heroB, shadowOpacity: 0.32, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 8,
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
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', paddingHorizontal: 16 },
  typeRowVoice: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', paddingTop: 8 },
  typePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1, borderColor: c.border, backgroundColor: c.card,
  },
  typePillOn: { backgroundColor: c.blush, borderColor: c.pink3 },
  typePillText: { fontFamily: f.semi, fontSize: 14, color: c.muted },
  typeBox: {
    flex: 1, minHeight: 48, maxHeight: 120, borderRadius: 24, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg,
    paddingHorizontal: 16, paddingTop: 13, paddingBottom: 13, fontFamily: f.regular, fontSize: 16, lineHeight: 21, color: c.ink,
    ...NO_RING,
  },
  sendBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.rose, alignItems: 'center', justifyContent: 'center' },
  laterBtn: { minHeight: 48, paddingHorizontal: 20, justifyContent: 'center', alignSelf: 'center' },
  laterText: { fontFamily: f.semi, fontSize: 16, color: c.roseD, textDecorationLine: 'underline' },
}));

const mo = themed(() => css.create({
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
}));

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
  const look = useAnimatedStyle(() => ({ transform: [{ scaleY: still ? 0.35 : 0.2 + Math.min(1, level.get() * k * 1.4) * 0.8 }] }));
  return <Animated.View style={[s.waveBar, small && s.waveBarSmall, look]} />;
}
