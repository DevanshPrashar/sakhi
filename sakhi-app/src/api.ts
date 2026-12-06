// The Sakhi server (FastAPI, port 8020). The same server the web page and the phone call use.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Expo Go on the phone reaches the laptop by the address it loaded the app from; the web view uses localhost.
const lanHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const BASE =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'web' ? 'http://localhost:8020' : `http://${lanHost ?? 'localhost'}:8020`);

// Each phone is its own mother: an id made on first open and kept on the phone (the browser keeps its own too).
// ponytail: login (plan/05) replaces it with her number, tel:+91…; the server needs nothing else to change.
const SID_KEY = 'sakhi.sid';
let sidCache: Promise<string> | null = null;
export function sid(): Promise<string> {
  sidCache ??= AsyncStorage.getItem(SID_KEY).then(async (saved) => {
    if (saved) return saved;
    const made = `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await AsyncStorage.setItem(SID_KEY, made);
    return made;
  });
  return sidCache;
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
  tip?: { id: string; say: string; say_hi: string; source: string; url: string };
};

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

export async function say(text: string): Promise<Reply> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('text', text);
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
