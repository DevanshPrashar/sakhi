import { Platform } from 'react-native';

// Sakhi tokens, Direction D (8 Dec): warm rose-terracotta and sage on a rose-alabaster canvas, no florals. Light only:
// used outdoors, in daylight. Token names are kept from v2 so every screen moved at once: `rose` is the rose-terracotta,
// `teal` the sage. Contrast (WCAG AA): white on `rose` 4.5:1 (the spec's #C95D63 is 4.0, so a touch deeper for every
// button; #C95D63 stays for glows and the gradients); rose *text* uses `roseD` (5.2:1 on the canvas); turmeric `gold`
// is for rings and fills only, never text.
export const c = {
  bg: '#FCF8F7', // warm rose-alabaster: every screen
  card: '#FFFFFF',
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
};

// One colour per nutrient, the same on Ghar's "Eaten today" rings and on a meal's own page.
export const ring = { energy: c.rose, protein: c.sage, iron: c.clay, calcium: c.gold, vitamins: c.mint } as const;

// One soft shadow, only for what floats: the Sakhi mic and sheets. Cards take a hairline border instead.
export const lift = {
  shadowColor: '#261E1E', shadowOpacity: 0.1, shadowRadius: 20, shadowOffset: { width: 0, height: 6 }, elevation: 6,
};
// A card: white, 18 radius, a hairline border, no shadow (one kind of depth).
export const cardBox = { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.border };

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
