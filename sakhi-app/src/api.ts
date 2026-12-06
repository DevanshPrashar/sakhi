// The Sakhi server (FastAPI, port 8020). The same server the web page and the phone call use.
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Expo Go on the phone reaches the laptop by the address it loaded the app from; the web view uses localhost.
const lanHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const BASE =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'web' ? 'http://localhost:8020' : `http://${lanHost ?? 'localhost'}:8020`);

// ponytail: one fixed id until login (plan/05) gives each mother her own: tel:+91…
export const SID = 'app-demo';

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

async function post(path: string, form: FormData): Promise<Reply> {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  return r.json();
}

export const voiceUrl = (audio?: string | null) => (audio ? `${BASE}${audio}` : null);

export function hello() {
  const f = new FormData();
  f.append('sid', SID);
  return post('/api/hello', f);
}

export function say(text: string) {
  const f = new FormData();
  f.append('sid', SID);
  f.append('text', text);
  return post('/api/say', f);
}

// One recorded turn: the phone records .m4a, the browser records .webm. Whisper takes both.
export async function turn(uri: string) {
  const f = new FormData();
  f.append('sid', SID);
  if (Platform.OS === 'web') {
    f.append('audio', await (await fetch(uri)).blob(), 'speech.webm');
  } else {
    // React Native's FormData takes a file descriptor object; the DOM types don't know it.
    f.append('audio', { uri, name: 'speech.m4a', type: 'audio/m4a' } as unknown as Blob);
  }
  return post('/api/turn', f);
}
