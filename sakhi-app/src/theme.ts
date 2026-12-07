import { Platform } from 'react-native';

// Sakhi v2 tokens (plan/04-UI-UX.md). Light only: used outdoors, in daylight.
export const c = {
  bg: '#FFF7F9',
  card: '#FFFFFF',
  rose: '#B3245F', // white on it: 6.3:1
  roseD: '#8A1846',
  roseGlass: 'rgba(179,36,95,0.12)', // the tab bar's chosen-tab pill, on glass
  heroA: '#8A1846', // Ghar's hero gradient: deep rose, through rose, to a warm pink
  heroB: '#B3245F',
  heroC: '#E0659A',
  onHero: 'rgba(255,255,255,0.86)', // secondary text on the gradient
  heroChip: 'rgba(255,255,255,0.22)', // a round chip on the gradient (her initial)
  unsaid: '#B59BA6', // Talk's caption: the words Sakhi hasn't said yet (still readable)
  blush: '#FCE4EC',
  pink2: '#F8D0DE',
  pink3: '#E58AAE',
  border: '#F3D3DF',
  switchOff: '#E8D3DB', // a switch's track when off (plan/04)
  line: '#F3DDE5',
  ink: '#2A1A20',
  muted: '#6B5560',
  red: '#C62828',
  redInk: '#8E1B1B',
  redL: '#FDE4E2', // danger-sign chips
  redLine: '#F5C6C6', // the danger-sign card's border
  teal: '#1F7A6D',
  tealL: '#E3F2EF',
  tealInk: '#155A50',
  // Food plan sticky notes: soft paper colours, one per meal in turn (never for alerts or actions).
  noteYellow: '#FFF3C4',
  notePeach: '#FFE3D3',
  noteMint: '#DCF2E7',
  noteLilac: '#EDE4F8',
};

// Roboto for English, Noto Sans Devanagari (drawn to match it) for हिंदी. Roboto has no Devanagari: on the web the
// browser takes those letters from the second name; on a phone the system font fills them in (Android's own
// Devanagari font is Noto Sans Devanagari).
const face = (roboto: string, noto: string) => (Platform.OS === 'web' ? `${roboto}, ${noto}` : roboto);
export const f = {
  regular: face('Roboto_400Regular', 'NotoSansDevanagari_400Regular'),
  medium: face('Roboto_500Medium', 'NotoSansDevanagari_500Medium'),
  semi: face('Roboto_600SemiBold', 'NotoSansDevanagari_600SemiBold'),
  bold: face('Roboto_700Bold', 'NotoSansDevanagari_700Bold'),
};
