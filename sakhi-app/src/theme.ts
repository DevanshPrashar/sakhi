import { Platform } from 'react-native';

// Sakhi tokens, Direction D (8 Dec): warm rose-terracotta and sage on a rose-alabaster canvas, no florals. Token names
// are kept from v2 so every screen moved at once: `rose` is the rose-terracotta, `teal` the sage. Contrast (WCAG AA):
// white on `rose` 4.5:1 (the spec's #C95D63 is 4.0, so a touch deeper for every button; #C95D63 stays for glows and
// the gradients); rose *text* uses `roseD` (5.2:1 on the canvas); turmeric `gold` is for rings and fills only.
const light = {
  bg: '#FCF8F7', // warm rose-alabaster: every screen
  card: '#FFFFFF',
  onRose: '#FFFFFF', // text and icons on a rose, red or sage fill: white in both themes
  sand: '#F6EFEF', // soft warm stone: secondary blocks, inputs, icon circles, the tips fold-out
  rose: '#BF545A', // rose-terracotta: main actions, the chosen tab, the mic, today on the calendar
  roseD: '#AD484E', // pressed, and rose text
  roseGlass: 'rgba(201,93,99,0.12)', // the tab bar's chosen-tab pill, on glass
  heroA: '#AD484E', // gradients that remain (the orb, Login, first run)
  heroB: '#C95D63',
  heroC: '#E89A8C',
  onHero: 'rgba(255,255,255,0.86)',
  heroChip: 'rgba(255,255,255,0.22)',
  unsaid: '#B8A8A8', // Talk's caption: the words Sakhi hasn't said yet (still readable)
  blush: '#F9E8E6', // soft blush-clay: the active meal, "Now", soft buttons, past calendar days
  pink2: '#F2D6D4',
  pink3: '#E09A9C',
  border: '#EDE2E0', // warm hairline: 1 px card borders and dividers
  switchOff: '#E8DCDA',
  line: '#EDE2E0',
  ink: '#261E1E', // warm espresso, never pure black
  muted: '#6E5E5E', // warm taupe: subtitles, timestamps, labels (5.9:1)
  faint: '#9E8E8E', // placeholders, the footer line, disabled (3.2:1)
  red: '#D13438', // SOS and danger only
  redInk: '#8E1B1B',
  redL: '#FCE4E3',
  redLine: '#F5C6C6',
  teal: '#3F7A5B', // calm sage green: calls, done, sources
  tealL: '#EDF3EF', // soft eucalyptus: vaccines, completed states
  tealInk: '#2F5E46',
  tealLine: '#D5E3DA', // the hairline of a sage card
  sage: '#4F705E', // eucalyptus: ticks, vaccine dots, the protein ring
  mint: '#8BA396', // the vitamins ring
  gold: '#D49542', // soft turmeric: the calcium ring, small fills; never text
  goldInk: '#8A6420', // turmeric as text (5.3:1)
  taupe: '#8C7A72',
  clay: '#9C5B4E', // the iron ring
  // Quiet tints, one per meal in turn (Direction D has no sticky notes).
  noteYellow: '#FBF3E6',
  notePeach: '#F9E8E6',
  noteMint: '#EDF3EF',
  noteLilac: '#F6EFEF',
  // The floating glass tab bar where the platform has no glass of its own
  glassFill: 'rgba(255,255,255,0.35)',
  glassEdge: 'rgba(255,255,255,0.7)',
  frost: 'rgba(255,255,255,0.82)',
  frostEdge: 'rgba(255,255,255,0.95)',
};

// Dark (9 Dec): the same warm family on a deep cocoa canvas, for night feeds. Fills that carry white text (rose, red,
// sage) keep their light values so the white stays readable; what is read as text on the dark canvas (roseD, tealInk,
// redInk, goldInk, ink, muted) turns light. Tints (blush, tealL, redL) become deep tints of the same hue.
const dark: typeof light = {
  bg: '#151112',
  card: '#1F191A',
  onRose: '#FFFFFF',
  sand: '#2A2223',
  rose: '#BF545A',
  roseD: '#F0959A',
  roseGlass: 'rgba(201,93,99,0.24)',
  heroA: '#AD484E',
  heroB: '#C95D63',
  heroC: '#E89A8C',
  onHero: 'rgba(255,255,255,0.86)',
  heroChip: 'rgba(255,255,255,0.22)',
  unsaid: '#6E6060',
  blush: '#3B2427',
  pink2: '#4B2E31',
  pink3: '#A2626A',
  border: '#332A2B',
  switchOff: '#3E3435',
  line: '#332A2B',
  ink: '#F6EEEC',
  muted: '#BDAEAC',
  faint: '#8A7B7A',
  red: '#D13438',
  redInk: '#FFB4B0',
  redL: '#3D191A',
  redLine: '#702C2D',
  teal: '#3F7A5B',
  tealL: '#18271F',
  tealInk: '#A3D6B8',
  tealLine: '#2D4537',
  sage: '#6E9C83',
  mint: '#8BA396',
  gold: '#D49542',
  goldInk: '#E8BA6C',
  taupe: '#A89690',
  clay: '#C47767',
  noteYellow: '#2B2418',
  notePeach: '#3B2427',
  noteMint: '#18271F',
  noteLilac: '#2A2223',
  glassFill: 'rgba(40,32,33,0.55)',
  glassEdge: 'rgba(255,255,255,0.12)',
  frost: 'rgba(31,25,26,0.92)',
  frostEdge: 'rgba(255,255,255,0.10)',
};

export type Scheme = 'light' | 'dark';
let current: Scheme = 'light';
export const scheme = () => current;

// The colours every screen reads, as `c.rose`. One object, filled in place with the scheme's palette (setScheme), so
// an inline `c.muted` is right at every render. Sheets made with `themed` are built once per scheme.
export const c = { ...light };

// One colour per nutrient, the same on Ghar's "Eaten today" rings and on a meal's own page.
export const ring = { energy: c.rose, protein: c.sage, iron: c.clay, calcium: c.gold, vitamins: c.mint };

// One soft shadow, only for what floats: the Sakhi mic and sheets. Cards take a hairline border instead.
export const lift = {
  shadowColor: '#261E1E', shadowOpacity: 0.1, shadowRadius: 20, shadowOffset: { width: 0, height: 6 }, elevation: 6,
};
// A card: white (deep cocoa when dark), 18 radius, a hairline border, no shadow (one kind of depth).
export const cardBox = { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.border };

// Switch every colour at once. The root layout calls it, then draws the app again from the top.
export function setScheme(next: Scheme) {
  if (next === current) return;
  current = next;
  Object.assign(c, next === 'dark' ? dark : light);
  Object.assign(ring, { energy: c.rose, protein: c.sage, iron: c.clay, calcium: c.gold, vitamins: c.mint });
  Object.assign(cardBox, { backgroundColor: c.card, borderColor: c.border });
}

// A screen's styles, built from `c` the first time they are read in each scheme: `const s = themed(() =>
// StyleSheet.create({...}))`. Reading `s.card` gives the current scheme's style.
export function themed<T extends object>(make: () => T): T {
  const made: Partial<Record<Scheme, T>> = {};
  const now = () => (made[current] ??= make());
  return new Proxy({} as T, {
    get: (_, k) => now()[k as keyof T],
    has: (_, k) => k in now(),
    ownKeys: () => Reflect.ownKeys(now()),
    getOwnPropertyDescriptor: (_, k) => {
      const d = Reflect.getOwnPropertyDescriptor(now(), k);
      return d && { ...d, configurable: true }; // a frozen sheet (dev) must not break the proxy's rules
    },
  });
}

// Plus Jakarta Sans for English, Noto Sans Devanagari for हिंदी. Jakarta has no Devanagari: on the web the browser
// takes those letters from the second name; on a phone the system font fills them in (Android's own Devanagari font
// is Noto Sans Devanagari).
const face = (latin: string, noto: string) => (Platform.OS === 'web' ? `${latin}, ${noto}` : latin);
export const f = {
  regular: face('PlusJakartaSans_400Regular', 'NotoSansDevanagari_400Regular'),
  medium: face('PlusJakartaSans_500Medium', 'NotoSansDevanagari_500Medium'),
  semi: face('PlusJakartaSans_600SemiBold', 'NotoSansDevanagari_600SemiBold'),
  bold: face('PlusJakartaSans_700Bold', 'NotoSansDevanagari_700Bold'),
  mark: face('Lora_600SemiBold', 'NotoSansDevanagari_700Bold'), // the Sakhi wordmark (splash, welcome), nothing else
};
