// The Sakhi server (FastAPI, port 8020). The same server the web page and the phone call use.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { setLang, type Lang } from './ui';

// Expo Go on the phone reaches the laptop by the address it loaded the app from; the web view uses localhost.
const lanHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const BASE =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'web' ? 'http://localhost:8020' : `http://${lanHost ?? 'localhost'}:8020`);

// ---- Who is signed in on this phone (plan/03): her number is her id, tel:+91…, the same one a phone call uses ----
// Kept on the phone, so the app opens straight to Ghar next time, offline too.
// out: Login. firstrun: logged in, the seven questions not done yet. in: the app.
export type Phase = 'loading' | 'out' | 'firstrun' | 'in';
export type Login = { sid: string; name: string; day: number | null; lang: Lang; ready: boolean };
const LOGIN_KEY = 'sakhi.login'; // the old random per-phone id ('sakhi.sid') is left behind: those phones log in once

let login_: Login | null = null;
let phase: Phase = 'loading';
const phaseSubs = new Set<() => void>();
function setLogin(l: Login | null) {
  login_ = l;
  phase = !l ? 'out' : l.ready ? 'in' : 'firstrun';
  if (l) setLang(l.lang);
  phaseSubs.forEach((f) => f());
  return l ? AsyncStorage.setItem(LOGIN_KEY, JSON.stringify(l)) : AsyncStorage.removeItem(LOGIN_KEY);
}
export const usePhase = () =>
  useSyncExternalStore(
    (f) => (phaseSubs.add(f), () => phaseSubs.delete(f)),
    () => phase,
  );
export const currentLogin = () => login_;

// On app start: whoever was signed in on this phone. No network needed.
export async function restore() {
  const saved = await AsyncStorage.getItem(LOGIN_KEY).catch(() => null);
  let l: Login | null = null;
  try {
    l = saved ? JSON.parse(saved) : null;
  } catch {}
  login_ = l;
  phase = !l ? 'out' : l.ready ? 'in' : 'firstrun';
  if (l) setLang(l.lang);
  phaseSubs.forEach((f) => f());
}

export async function sid(): Promise<string> {
  if (!login_) throw new Error('not logged in');
  return login_.sid;
}

// Login: +91 number, name, language. No OTP (plan/01). A number that finished the first run goes straight in.
export async function logIn(phone: string, name: string, lang: Lang) {
  const f = new FormData();
  f.append('phone', phone);
  f.append('name', name);
  f.append('lang', lang);
  const r = await fetch(`${BASE}/api/login`, { method: 'POST', body: f });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error ?? `/api/login ${r.status}`);
  // A known mother keeps the name Sakhi has for her; a new one, the name she typed.
  await setLogin({ sid: j.sid, name: j.name ?? name, day: j.day, lang: j.lang, ready: j.known });
}

// Back from the first question to Login (a wrong number): nothing was saved on the server yet.
export const logOut = () => setLogin(null);

// The first run's answers (plan/05 /api/profile). Skipped questions (*) go as null.
export type FirstRun = {
  days: number;
  birth: 'normal' | 'operation';
  first_baby: boolean;
  problems: ('bp' | 'low_blood' | 'sugar')[] | null;
  baby_sex: 'girl' | 'boy' | null;
  baby_name: string | null;
  birth_kg: number | null;
  feeding: 'breast_only' | 'formula_too';
  pincode: string | null; // where she lives: her nearest government centres (UP for now)
  village: string | null;
  asha: 'yes' | 'no' | 'unknown'; // does an ASHA visit her? Sakhi never promises to tell one she doesn't have
  asha_name: string | null;
  asha_phone: string | null; // +91…
  consent: { remember: boolean; danger_to_asha: boolean; mood_to_asha: boolean };
};

export async function saveFirstRun(a: FirstRun, lang: Lang) {
  const l = login_;
  if (!l) throw new Error('not logged in');
  const r = await fetch(`${BASE}/api/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...a, sid: l.sid, name: l.name, lang }),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error ?? `/api/profile ${r.status}`);
  await setLogin({ ...l, lang, day: a.days, ready: true });
}

export type Reply = {
  heard?: string;
  kind?: 'hello' | 'card' | 'danger' | 'mood' | 'elders' | 'general' | 'about' | 'off_topic' | 'silence';
  say?: string;
  card?: string | null;
  source?: { name: string; url: string };
  audio?: string | null;
  call?: [string, string][];
  progress?: string;
  error?: string;
};

async function post<T>(path: string, form: FormData): Promise<T> {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  return r.json();
}

export const voiceUrl = (audio?: string | null) => (audio ? `${BASE}${audio}` : null);

// SOS: an alert for the ASHA at once. `via` says what she pressed: the big button, 108 or 112.
export async function sos(via: 'button' | '108' | '112') {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('via', via);
  return post<{ ok: boolean; sent: boolean; asha: string; asha_phone: string }>('/api/sos', f);
}

// Ghar: who she is today (GET /api/me). Empty until she has told Sakhi her name and days.
export type Me = {
  name?: string;
  day?: number;
  moods?: number[];
  next_visit?: number | null;
  mood_due?: boolean;
  ready?: boolean;
  baby?: { name: string | null; sex: 'girl' | 'boy' | null; born: string; birth_kg: number | null } | null;
  tip?: { id: string; say: string; say_hi: string; source: string; url: string };
  asha?: { has: 'yes' | 'no' | 'unknown'; name: string | null; phone: string | null } | null;
  near?: Near | null;
};

// Her nearest sub-centre, PHC and CHC or government hospital (GET /api/nearby). places: null outside UP.
// The list is OpenStreetMap's: every screen that shows it shows `credit`.
export type Place = {
  group: 'sub' | 'phc' | 'hospital';
  kind: 'sub' | 'phc' | 'chc' | 'hospital';
  name: string;
  district: string | null;
  km: number;
  lat: number;
  lon: number;
};
export type Near = { pincode: string; approx: boolean; places: Place[]; credit: string };

export async function nearby(pincode: string): Promise<Near | null> {
  const r = await fetch(`${BASE}/api/nearby?pincode=${encodeURIComponent(pincode)}`);
  if (!r.ok) throw new Error(`/api/nearby ${r.status}`);
  const j = await r.json();
  return j.places ? j : null;
}

// Directions to a centre in the phone's maps app (the centre's position only, nothing about her).
export const mapsUrl = (p: Place) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;

export async function me(): Promise<Me> {
  const r = await fetch(`${BASE}/api/me?sid=${encodeURIComponent(await sid())}`);
  if (!r.ok) throw new Error(`/api/me ${r.status}`);
  return r.json();
}

// Who her ASHA is, and whether there is a number to call.
export async function status(): Promise<{ asha: string; asha_phone: string }> {
  const r = await fetch(`${BASE}/api/status`);
  if (!r.ok) throw new Error(`/api/status ${r.status}`);
  return r.json();
}

// Mere sawaal: her answered questions, newest first (GET /api/history).
export type Answer = {
  id: number;
  at: string;
  day: number | null;
  said: string;
  say: string;
  kind: 'card' | 'general';
  card: string | null;
  source: { name: string; url: string } | null;
  audio: string | null;
};

export async function history(): Promise<Answer[]> {
  const r = await fetch(`${BASE}/api/history?sid=${encodeURIComponent(await sid())}`);
  if (!r.ok) throw new Error(`/api/history ${r.status}`);
  return (await r.json()).items;
}

export async function hello(): Promise<Reply> {
  const f = new FormData();
  f.append('sid', await sid());
  return post<Reply>('/api/hello', f);
}

export async function say(text: string, lang?: 'hinglish' | 'hi'): Promise<Reply> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('text', text);
  if (lang) f.append('lang', lang); // the Baby screen's danger signs answer in the language she is reading
  return post<Reply>('/api/say', f);
}

// One recorded turn: the phone records .m4a, the browser records .webm. Whisper takes both.
export async function turn(uri: string) {
  const f = new FormData();
  f.append('sid', await sid());
  if (Platform.OS === 'web') {
    f.append('audio', await (await fetch(uri)).blob(), 'speech.webm');
  } else {
    // React Native's FormData takes a file descriptor object; the DOM types don't know it.
    f.append('audio', { uri, name: 'speech.m4a', type: 'audio/m4a' } as unknown as Blob);
  }
  return post<Reply>('/api/turn', f);
}

// ---- Baby: vaccine visits (plan/05 /api/baby). She marks a visit, never a single vaccine. ----
export type VaccineStatus = 'given' | 'check' | null; // check = some missed or not sure: the ASHA reads the card
export type Visit = {
  day: number;
  when: string;
  when_hi: string;
  names: string;
  looks: string;
  looks_hi: string;
  source: string;
  url: string;
  status: VaccineStatus;
};
export type BabyInfo = { day: number | null; visits: Visit[] };

export async function getBaby(): Promise<BabyInfo> {
  const r = await fetch(`${BASE}/api/baby?sid=${encodeURIComponent(await sid())}`);
  if (!r.ok) throw new Error(`/api/baby ${r.status}`);
  return r.json();
}

export async function markVaccine(stop: number, status: VaccineStatus): Promise<BabyInfo> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('stop', String(stop));
  f.append('status', status ?? '');
  const r = await fetch(`${BASE}/api/baby/vaccine`, { method: 'POST', body: f });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error ?? `/api/baby/vaccine ${r.status}`);
  return j;
}

// ---- Safar: her 42 days and what has happened so far (GET /api/timeline), newest first ----
export type TimelineItem = { at: string; day: number | null } & (
  | { kind: 'question'; topic: string | null; topic_hi: string | null }
  | { kind: 'mood'; level: 'ok' | 'mid' | 'high' }
  | { kind: 'alert'; alert: 'mother' | 'baby' | 'sos'; done: boolean }
  | { kind: 'vaccine'; status: 'given' | 'check'; when: string; when_hi: string }
);
export type Timeline = {
  day: number | null;
  visit_days: number[];
  items: TimelineItem[];
  vaccines: { day: number; when: string; when_hi: string; status: VaccineStatus }[];
  mood_due_in: number | null; // days until her next mood check; null until she has told Sakhi her days
};

export async function timeline(): Promise<Timeline> {
  const r = await fetch(`${BASE}/api/timeline?sid=${encodeURIComponent(await sid())}`);
  if (!r.ok) throw new Error(`/api/timeline ${r.status}`);
  return r.json();
}
