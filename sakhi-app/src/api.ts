// The Sakhi server (FastAPI, port 8020). The same server the web page and the phone call use.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { getLang, loadDay, setLang, store, type Lang } from './ui';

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
const phase = store<Phase>('loading');
export const usePhase = phase.useValue;
export const currentLogin = () => login_;

// Who is signed in, in memory: the phase decides which screens the layout shows.
function apply(l: Login | null) {
  if (l?.sid !== login_?.sid) loadDay(l?.sid ?? ''); // her ticks and counts for today, never another mother's
  login_ = l;
  if (l) setLang(l.lang);
  phase.set(!l ? 'out' : l.ready ? 'in' : 'firstrun');
}
function setLogin(l: Login | null) {
  apply(l);
  return l ? AsyncStorage.setItem(LOGIN_KEY, JSON.stringify(l)) : AsyncStorage.removeItem(LOGIN_KEY);
}

// On app start: whoever was signed in on this phone. No network needed.
export async function restore() {
  const saved = await AsyncStorage.getItem(LOGIN_KEY).catch(() => null);
  let l: Login | null = null;
  try {
    l = saved ? JSON.parse(saved) : null;
  } catch {}
  if (l) l.lang = l.lang === 'hi' ? 'hi' : 'en'; // saved before English replaced Hinglish ("hinglish"): English
  apply(l);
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
  const j = await post<{ sid: string; name: string | null; day: number | null; lang: Lang; known: boolean }>('/api/login', f);
  // A known mother keeps the name Sakhi has for her; a new one, the name she typed.
  await setLogin({ sid: j.sid, name: j.name ?? name, day: j.day, lang: j.lang, ready: j.known });
}

// Back from the first question to Login (a wrong number): nothing was saved on the server yet.
export const logOut = () => setLogin(null);

// Her profile page (GET /api/profile): who she is, her baby, her health, her person, her food memory, her privacy choice.
export type Profile = {
  name?: string; phone?: string | null; day?: number | null; delivered?: string;
  baby?: { name: string | null; sex: 'girl' | 'boy' | null; birth_kg: number | null; born: string } | null;
  birth?: 'normal' | 'operation' | null; first_baby?: boolean | null; problems?: string[]; problems_other?: string | null;
  feeding?: Feeding | null; person?: { relation: Relation; name: string | null; phone: string } | null;
  supplements?: string[] | null; // our ids and her own names; null: never set
  tell_mood?: boolean; diet?: Diet | null; staple?: Staple | null; prefs?: Prefs;
  weight?: number | null; age?: number | null; activity?: Activity | null; need?: number; // her daily calories (energy.py)
};
export type Activity = 'light' | 'moderate' | 'vigorous';
export async function setActivity(activity: Activity): Promise<Profile> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('activity', activity);
  return post<Profile>('/api/body', f);
}
export const getProfile = async () => get<Profile>(await withSid('/api/profile'));

// The tablets she takes (first run, changed on her profile): Ghar's "Today's care" ticks only these.
export const SUPPLEMENTS = ['iron', 'calcium', 'vitamin_d', 'multi'] as const;
export type Supplement = (typeof SUPPLEMENTS)[number];
// Ours first, in our order, then hers as she added them (the server keeps the same order).
export const supplementOrder = (l: string[]) =>
  [...SUPPLEMENTS.filter((y) => l.includes(y)), ...l.filter((y) => !(SUPPLEMENTS as readonly string[]).includes(y))];
export async function setSupplements(take: string[]): Promise<Profile> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('take', take.map((x) => x.replace(/,/g, ' ')).join(','));
  return post<Profile>('/api/supplements', f);
}

export async function setConsent(tellMood: boolean): Promise<Profile> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('tell_mood', String(tellMood));
  return post<Profile>('/api/consent', f);
}

// Her trusted person (empty relation: removed) and her baby's name, changed on her profile.
export async function setPerson(relation: Relation | '', name: string, phone: string): Promise<Profile> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('relation', relation);
  f.append('name', name);
  f.append('phone', phone);
  return post<Profile>('/api/person', f);
}

export async function setBabyName(name: string): Promise<Profile> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('name', name);
  return post<Profile>('/api/baby/name', f);
}

// "Delete everything": all Sakhi keeps about her and her baby, on the server; then she is logged out on this phone.
export async function deleteEverything() {
  const f = new FormData();
  f.append('sid', await sid());
  await post('/api/forget', f);
  await logOut();
}

// The first run's answers (plan/05 /api/profile). Skipped questions (*) go as null.
export type FirstRun = {
  days: number;
  birth: 'normal' | 'operation';
  first_baby: boolean | null; // not asked since 13 Dec
  problems: ('bp' | 'low_blood' | 'sugar' | 'tear' | 'bleeding' | 'thyroid' | 'other')[] | null;
  problems_other: string | null; // "Something else", in her own words (only when she chose it)
  baby_sex: 'girl' | 'boy' | null;
  baby_name: string | null;
  birth_kg: number | null;
  mother_kg: number | null; // her weight, for her daily calories
  mother_age: number | null;
  activity: 'light' | 'moderate' | 'vigorous' | null; // how her day goes (the WHO activity level)
  feeding: Feeding;
  // Her trusted person: who Sakhi helps her tell when it is serious (null: she chose no one).
  person_relation: Relation | null;
  person_name: string | null;
  person_phone: string | null; // +91…
  consent: { remember: boolean; tell_mood: boolean };
};
export type Relation = 'husband' | 'mother' | 'mother_in_law' | 'sister' | 'friend' | 'doctor' | 'asha' | 'other';

// A ready message to her trusted person, under a danger, SOS or mood reply. She sends it herself.
export type Tell = { phone: string; who: string; text: string };
export const whatsappUrl = (t: Tell) => `https://wa.me/${t.phone.replace('+', '')}?text=${encodeURIComponent(t.text)}`;
// iPhone's Messages takes "&body=", Android's "?body=".
export const smsUrl = (t: Tell) => `sms:${t.phone}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(t.text)}`;
// Her nearest hospital (any kind: government or private), anywhere in India: the phone's maps search from where she is (nothing about her).
export const HOSPITAL_MAPS = 'https://www.google.com/maps/search/?api=1&query=hospital+near+me';

export async function saveFirstRun(a: FirstRun, lang: Lang) {
  const l = login_;
  if (!l) throw new Error('not logged in');
  await post('/api/profile', { ...a, sid: l.sid, name: l.name, lang });
  await setLogin({ ...l, lang, day: a.days, ready: true });
}

export type Reply = {
  heard?: string;
  kind?: 'hello' | 'card' | 'danger' | 'mood' | 'elders' | 'general' | 'about' | 'off_topic' | 'silence' | 'bye' | 'log';
  say?: string;
  card?: string | null;
  source?: { name: string; url: string };
  audio?: string | null;
  call?: [string, string][];
  tell?: Tell | null; // danger or a high mood score: message her trusted person
  hospital?: boolean; // a danger sign: show "nearest hospital" (Maps)
  progress?: string;
  log?: { feeds?: number; wees?: number; poos?: number; plan?: DayPlan; took?: string[]; supplements?: string[] }; // "just fed him": add to today's counts on Ghar and Baby
  error?: string;
};

// A form or JSON in, the reply out. A failed request throws with the server's own message. A reply that carries
// `error` with a 200 (a turn whose key is missing) comes back as data: the talk screen shows it to her.
// `ms`: give up after this long (a turn), so Talk never sits on "thinking" forever: it throws an AbortError.
async function post<T>(path: string, body: FormData | object, ms?: number): Promise<T> {
  const json = !(body instanceof FormData);
  const stop = new AbortController();
  const timer = ms ? setTimeout(() => stop.abort(), ms) : undefined;
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    body: json ? JSON.stringify(body) : body,
    headers: json ? { 'Content-Type': 'application/json' } : undefined,
    signal: stop.signal,
  }).finally(() => clearTimeout(timer));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `${path} ${r.status}`);
  return j;
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`);
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  return r.json();
}

const withSid = async (path: string) => `${path}?sid=${encodeURIComponent(await sid())}`;

export const voiceUrl = (audio?: string | null) => (audio ? `${BASE}${audio}` : null);

// SOS: recorded at once, and a ready message to her trusted person. `via`: the big button, 108 or 112.
export async function sos(via: 'button' | '108' | '112') {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('via', via);
  return post<{ ok: boolean; sent: boolean; tell: Tell | null }>('/api/sos', f);
}

// Ghar: who she is today (GET /api/me). Empty until she has told Sakhi her name and days.
export type Me = {
  name?: string;
  day?: number;
  moods?: number[];
  next_vaccine?: { day: number; when: string; when_hi: string; in: number } | null; // the baby's next one not marked
  feed_note?: FeedNote; // the line under the feed counter: no target ("As often as your baby wants"), NHS
  supplements?: string[]; // the tablets she takes (our ids, then her own names): one tick each in Today's care
  mood_due?: boolean;
  feeling_today?: Face | null; // her one tap today on Ghar
  ready?: boolean;
  baby?: { name: string | null; sex: 'girl' | 'boy' | null; born: string; birth_kg: number | null } | null;
  tip?: { id: string; say: string; say_hi: string; source: string; url: string };
  // Her own tips (app/personal.json), chosen from her first-run answers and her day; the baby's name filled in.
  for_you?: { id: string; title: string; title_hi: string; say: string; say_hi: string; source: string; url: string }[];
  person?: { relation: Relation; name: string | null; phone: string } | null;
};

export const me = async () => get<Me>(await withSid('/api/me'));

// Every call says the screen's language. Spoken turns are then answered in whatever she actually spoke
// (the server detects it); typed words and the greeting use this one.
// Her last turns, oldest first (never a danger or mood-check turn): Talk's conversation view shows them when it opens.
export type Past = { id: number; at: string; said: string; say: string; kind: Reply['kind']; source: Reply['source'] | null };
export async function conversation(): Promise<{ items: Past[] }> {
  return get(`/api/conversation?sid=${encodeURIComponent(await sid())}`);
}

export async function hello(): Promise<Reply> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('lang', getLang());
  return post<Reply>('/api/hello', f);
}

export async function say(text: string, lang: Lang = getLang()): Promise<Reply> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('text', text);
  f.append('lang', lang);
  return post<Reply>('/api/say', f, TURN_MS);
}

// One recorded turn: the phone records .m4a, the browser records .webm. Whisper takes both.
export async function turn(uri: string) {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('lang', getLang());
  if (Platform.OS === 'web') {
    f.append('audio', await (await fetch(uri)).blob(), 'speech.webm');
  } else {
    // Expo's fetch (SDK 58) takes real files only, not React Native's { uri, name, type }: expo-file-system's File
    // is one. Its name is the recording's own (….m4a), which tells Whisper the format.
    f.append('audio', new File(uri));
  }
  return post<Reply>('/api/turn', f, TURN_MS);
}
// A turn takes ~3 s (Whisper + 2 models); after 25 s something is stuck: she is asked to say it again.
const TURN_MS = 25000;

// ---- Baby: vaccine visits (plan/05 /api/baby). She marks a visit, never a single vaccine. ----
// given = all; check = she is not sure: show the card at the next visit; missed = she named the ones not given (`missed`)
export type VaccineStatus = 'given' | 'check' | 'missed' | null;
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
  missed: string[]; // the vaccines of this visit she says were not given (names from her card)
};
// What most babies do at this age (app/growth.json): two sourced facts, in both languages.
export type Growth = { title: string; title_hi: string; facts: string[]; facts_hi: string[]; source: string; url: string };
export type BabyInfo = {
  day: number | null; name?: string | null; sex?: 'girl' | 'boy' | null; visits: Visit[]; now: Growth | null;
  feeding?: Feeding | null; feed_note?: FeedNote; enough?: Enough | null;
  // Her feeding tips (personal.json: combining, bottle feeds, keeping milk, making formula, latch), sourced
  feeding_tips?: { id: string; title: string; title_hi: string; say: string; say_hi: string; source: string; url: string }[];
};
// How she feeds: set in the first run, changed any time on Baby (it changes week to week).
export type Feeding = 'breast_only' | 'expressed' | 'formula_too' | 'mostly_formula';
// The line under the feed counter, from the server (an NHS page): never a number to hit.
export type FeedNote = { en: string; hi: string; source: string; url: string };
type Words = { en: string; hi: string };
// "Is your baby getting enough milk?": the NHS signs, the wees and poos usual at the baby's age (MoHFW, AAP, CDC,
// UNICEF UK), and "ask early".
type Goal = Words & { goal: string | null };
export type Enough = { signs: Words[]; wees: Goal; poos: Goal; weight: Words; sources: { name: string; url: string }[];
  worry: Words; source: string; url: string };

export async function setFeeding(feeding: Feeding): Promise<BabyInfo> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('feeding', feeding);
  return post<BabyInfo>('/api/feeding', f);
}

export const getBaby = async () => get<BabyInfo>(await withSid('/api/baby'));

// missed: with 'missed', the names not given; an empty list once she has got them all (the visit becomes 'given').
export async function markVaccine(stop: number, status: VaccineStatus, missed?: string[]): Promise<BabyInfo> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('stop', String(stop));
  f.append('status', status ?? '');
  if (status === 'missed') f.append('missed', JSON.stringify(missed ?? []));
  return post<BabyInfo>('/api/baby/vaccine', f);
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
  items: TimelineItem[];
  vaccines: { day: number; when: string; when_hi: string; status: VaccineStatus; missed: string[] }[];
  mood_due_in: number | null; // days until her next mood check; null until she has told Sakhi her days
  feelings: { day: number | null; face: Face }[]; // her daily faces, last 14 days, oldest first
  plans: DayPlan[]; // her own calendar, soonest first
};

export const timeline = async () => get<Timeline>(await withSid('/api/timeline'));

// ---- Her own calendar: a plan on a day she taps on Safar (POST /api/plans, /api/plans/delete) ----
export type DayPlan = { id: string; date: string; day: number | null; title: string; time: string | null }; // time: "HH:MM"
export async function addPlan(day: number, title: string, time: string | null) {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('day', String(day));
  f.append('title', title);
  f.append('time', time ?? '');
  return post<{ plans: DayPlan[] }>('/api/plans', f);
}
export async function deletePlan(id: string) {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('id', id);
  return post<{ plans: DayPlan[] }>('/api/plans/delete', f);
}

// ---- How she feels today: one tap, 1 (very low) to 5 (very good). A log, not a screening (POST /api/feeling) ----
export type Face = 1 | 2 | 3 | 4 | 5;
export async function setFeeling(face: Face) {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('face', String(face));
  return post<{ ok: boolean; today: Face }>('/api/feeling', f);
}

// ---- Food plan: seven small meals for today, from her food habits (GET /api/plan, POST /api/habits) ----
export type Diet = 'veg' | 'egg' | 'nonveg';
export type Staple = 'roti' | 'rice' | 'both';
export type Nutrient = 'energy' | 'protein' | 'iron' | 'calcium' | 'vitamins';
export type MealSlot = {
  id: string;
  hour: number;
  time: string;
  time_hi: string;
  title: string;
  title_hi: string;
  options: Meal[]; // "this, or that": she eats any one
  home: boolean; // every choice can be made from what she told Sakhi is at home
};
export type Meal = { id: string; name: string; name_hi: string; en: string; hi: string; tags: Nutrient[] }; // name: short ("Warm milk"); en: the portion
export type Meals3 = 'breakfast' | 'lunch' | 'dinner';
export type Times = Record<Meals3, number>; // her hours, 24 h
// One food she may have at home (meals.json "kitchen"). diet: shown only to a mother who eats it.
export type PantryItem = { id: string; en: string; hi: string; diet?: Diet };
export type PantryGroup = { id: string; en: string; hi: string; items: PantryItem[] };
// A food she typed in herself, in a kitchen section. The server files it under a known food (as) for the plan.
export type OwnItem = { name: string; group: string; as?: string | null };
export type Plan = {
  habits: { diet: Diet; staple: Staple; times: Times; have?: string[]; extra?: OwnItem[] } | null; // null: ask first
  pantry: PantryGroup[]; // what may be in her kitchen, by group, for the planner's form
  times: Record<Meals3, { h: number; en: string; hi: string }[]>; // the hours she can pick, with their labels
  slots: MealSlot[];
  notes: { en: string; hi: string }[];
  kitchen: { id: string; en: string; hi: string; own?: boolean }[]; // what she has at home; [] until she says
  source: string;
  url: string;
  prefs?: Prefs; // what she told Sakhi about her food (no eggs on Tuesday, foods she doesn't eat): kept, and shown
  // A breastfeeding mother's extra need a day (ICMR-NIN), for the "all meals eaten" card; null if it doesn't apply
  need?: { en: string; hi: string; source: { name: string; url: string }[] } | null;
};

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type PrefFood = { en: string; hi: string };
export type Prefs = {
  no_egg_days?: Weekday[]; no_meat_days?: Weekday[]; fast_days?: Weekday[];
  avoid?: PrefFood[]; allergies?: PrefFood[]; likes?: PrefFood[]; has?: PrefFood[];
};
export type PrefKind = keyof Prefs;

// She takes one thing away from "What Sakhi remembers"; the plan comes back without it.
export async function forgetPref(kind: PrefKind, item: string): Promise<Plan> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('kind', kind);
  f.append('item', item);
  return post<Plan>('/api/prefs/forget', f);
}

export async function plan(): Promise<Plan> {
  return get<Plan>(`/api/plan?sid=${encodeURIComponent(await sid())}`);
}

// A cooking idea for one meal of her plan, from her own kitchen, in her language (POST /api/recipe). Checked on the
// server; error: a line to show in its place.
export type Recipe = { meal: string; name: string; steps: string[]; uses: string[]; minutes: number | null; error?: undefined };
export async function recipe(meal: string, lang: Lang): Promise<Recipe | { error: string }> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('meal', meal);
  f.append('lang', lang);
  return post<Recipe | { error: string }>('/api/recipe', f);
}

// One meal's own page (GET /api/meal): what it gives, one sourced line per mark; what of her kitchen it uses; her note.
export type MealPage = Meal & {
  slot: { id: string; title: string; title_hi: string; time: string; time_hi: string };
  gives: { tag: Nutrient; en: string; hi: string; source: { name: string; url: string }[] }[];
  uses: { en: string; hi: string }[];
  tip: { en: string; hi: string; source: { name: string; url: string }[] }; // a meal-time tip, or her own note (no source)
};
export const mealPage = async (id: string) => get<MealPage>(`${await withSid('/api/meal')}&id=${encodeURIComponent(id)}`);

// "Change": every meal moves on to its next choices (kept on the server).
export async function changePlan(): Promise<Plan> {
  const f = new FormData();
  f.append('sid', await sid());
  return post<Plan>('/api/plan/change', f);
}

// have: the kitchen ids she ticked (none ticked: the plan uses every food). extra: the foods she typed in herself.
export async function setHabits(diet: Diet, staple: Staple, times: Times, have: string[], extra: OwnItem[]): Promise<Plan> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('diet', diet);
  f.append('staple', staple);
  f.append('have', have.join(','));
  f.append('extra', JSON.stringify(extra.map(({ name, group }) => ({ name, group }))));
  for (const [k, h] of Object.entries(times)) f.append(k, String(h));
  return post<Plan>('/api/habits', f);
}

// What she told Sakhi she ate today (GET /api/food/today): calories worked out on the server from INDB / IFCT 2017
// (ICMR-NIN), never a model's number; her daily need from ICMR-NIN and FAO/WHO for her weight. × removes one.
type Nutr = { protein_g: number | null; iron_mg: number | null; calcium_mg: number | null };
export type FoodItem = { id: number; food: string; en: string; hi: string; qty: number; measure: string; g: number | null; kcal: number | null; at: string } & Nutr;
// One line of today's log: a dish she told Sakhi, or a plan meal she ticked (its dishes inside)
export type FoodEntry = ({ kind: 'food' } & FoodItem) | ({ kind: 'meal'; slot: string; meal: string; en: string; hi: string;
  when_en: string; when_hi: string; at: string; kcal: number; items: FoodItem[] } & Nutr);
export type Amounts = { kcal: number; protein_g: number; iron_mg: number; calcium_mg: number };
export type FoodDay = {
  entries: FoodEntry[]; items: FoodItem[]; kcal: number; water: number;
  got: Amounts; want: Amounts; // so far today, and her day's need (ICMR-NIN 2020, FAO/WHO for calories)
  meals: Record<string, string>; // plan meal times ticked today, as logged on the server
  need: { kcal: number; own: boolean; how_en: string; how_hi: string; sources: { name: string; url: string }[] };
  source: { name: string; url: string }[];
};
export async function foodToday(): Promise<FoodDay> {
  return get<FoodDay>(await withSid('/api/food/today'));
}
// A plan meal ticked (its dishes logged) or unticked (meal '')
export async function logMeal(slot: string, meal: string): Promise<FoodDay> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('slot', slot);
  f.append('meal', meal);
  return post<FoodDay>('/api/food/meal', f);
}
export async function forgetFood(id: number): Promise<FoodDay> {
  const f = new FormData();
  f.append('sid', await sid());
  f.append('id', String(id));
  return post<FoodDay>('/api/food/forget', f);
}
