import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_500Medium,
  NotoSansDevanagari_600SemiBold,
  NotoSansDevanagari_700Bold,
} from '@expo-google-fonts/noto-sans-devanagari';
import { Lora_600SemiBold } from '@expo-google-fonts/lora';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { setAudioModeAsync } from 'expo-audio';
import { Stack } from 'expo-router/stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { currentLogin, restore, usePhase } from '../api';
import { Ready } from '../Ready';
import { c, setScheme, themed } from '../theme';
import { useScheme, useThemeLoaded } from '../ui';

export default function Layout() {
  const [loaded] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
    NotoSansDevanagari_400Regular, NotoSansDevanagari_500Medium, NotoSansDevanagari_600SemiBold, NotoSansDevanagari_700Bold,
    Lora_600SemiBold, // the Sakhi wordmark only
  });
  const { width, height } = useWindowDimensions();
  const phase = usePhase();
  // Light or dark: the palette is swapped before anything below reads a colour, and the app is drawn again from the
  // top (keyed by the scheme), so every screen takes the new colours. She stays on the tab she was on.
  // On her profile the switch is a setting she is in the middle of: that page draws itself again in place (it reads
  // the scheme), and the app is drawn again only once she leaves it, so the page doesn't reload or jump to the top.
  const scheme = useScheme();
  const themeLoaded = useThemeLoaded();
  setScheme(scheme);
  const path = usePathname();
  const [drawn, setDrawn] = useState(scheme);
  // Never in the middle of Talk either (13 Dec: Talk restarted mid-answer twice; a redraw there rebuilds it from scratch)
  if (drawn !== scheme && path !== '/profile' && path !== '/talk') setDrawn(scheme);
  const shown = useRef(drawn);
  useEffect(() => {
    if (shown.current === drawn) return;
    shown.current = drawn;
    console.warn('[layout] redrawn for', drawn, 'on', path); // in the Expo log: what rebuilt the screens
    // This render's path is still the one she was on (or, leaving her profile, the one she went to).
    const back = ['/', '/baby', '/safar', '/food'].includes(path) ? path : '/';
    setTimeout(() => router.replace(back as '/'), 0);
  }, [drawn, path]);
  // Signing in (the first run done, or a returning mother's login): the "Making Sakhi yours" cover, once. An app start
  // that finds her signed in ('loading' → 'in') shows nothing.
  const [before, setBefore] = useState(phase);
  const [ready, setReady] = useState<null | { returning: boolean }>(null);
  if (before !== phase) {
    setBefore(phase);
    if (phase === 'in' && (before === 'firstrun' || before === 'out')) setReady({ returning: before === 'out' });
  }
  const doneReady = useCallback(() => setReady(null), []);
  useEffect(() => {
    restore();
    // Sakhi's voice plays even with the iPhone on silent (by default iOS mutes an app's sound then). Set once for
    // every screen; Talk turns recording on and off around her turn and keeps this.
    if (Platform.OS !== 'web') setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);
  // The splash stays up until the fonts are ready (so text never jumps fonts) and we know who is signed in.
  if (!loaded || phase === 'loading' || !themeLoaded) return null;

  // Screen changes use the platform's own transition (animate-expo: never rebuilt in JS).
  // Every screen is declared (Expo Router 58 hides undeclared ones once any is declared).
  // The guards show each phase only its own screens: Login, then the first run, then the app. When the phase
  // changes (she logs in, finishes the first run) the router moves to the first screen she may see.
  // The voice screen fades in: it is a mode the mother enters, not a page deeper in the app.
  const app = (
    <Stack key={drawn} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={phase === 'in'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="talk" options={{ animation: 'fade' }} />
        <Stack.Screen name="madad" />
        <Stack.Screen name="meal" />
        <Stack.Screen name="profile" />
      </Stack.Protected>
      <Stack.Protected guard={phase === 'out'}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={phase === 'firstrun'}>
        <Stack.Screen name="first-run" />
      </Stack.Protected>
    </Stack>
  );
  const cover = ready && <Ready name={currentLogin()?.name ?? ''} returning={ready.returning} onDone={doneReady} />;

  // The web view is for judges and for us on a laptop: show the app as the phone it is.
  // A phone-sized browser (a judge scanning the QR) gets the app full screen; a wide one gets a phone frame.
  if (Platform.OS === 'web' && width > 520) {
    return (
      <GestureHandlerRootView style={s.fill}>
        <SafeAreaProvider>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <View style={s.desk}>
            <View style={[s.phone, { height: Math.min(860, height - 48) }]}>{app}{cover}</View>
          </View>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }
  return (
    // Gestures (the tab bar's slide) need this root, or they do nothing, with no error.
    <GestureHandlerRootView style={s.fill}>
      <SafeAreaProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {app}
        {cover}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1 },
  desk: { flex: 1, backgroundColor: c.line, alignItems: 'center', justifyContent: 'center' },
  phone: {
    width: 400,
    borderRadius: 40,
    borderWidth: 10,
    borderColor: c.ink,
    backgroundColor: c.bg,
    overflow: 'hidden',
    shadowColor: c.ink,
    shadowOpacity: 0.18,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 24 },
  },
}));
