import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  css,
  useAnimatedStyle,
  useDerivedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { c, themed } from './theme';
import { CSS_EASE_OUT, Glow } from './ui';

export type OrbMode = 'idle' | 'listening' | 'thinking' | 'speaking';

// Sakhi's voice orb (animate-expo). Two kinds of motion, kept on separate layers so they never fight:
// - the sound: `level` (0..1, her mic or Sakhi's voice) scales the layers on the UI thread through a spring;
// - the state: CSS loops say idle (breathe), thinking (shimmer), speaking (pulse). Nothing loops for decoration.
const SIZE = 280;

// The halo's tint says the state quietly; the header says it in words. All warm (the listening design is rose).
const haloTint = (m: OrbMode) => (m === 'thinking' ? c.sand : c.blush); // read at render: the colours follow the theme

export function Orb({
  level, mode, reduced, onPress, label, size = SIZE,
}: {
  level: SharedValue<number>;
  mode: OrbMode;
  reduced: boolean;
  onPress: () => void;
  label: string;
  size?: number; // drawn at 280 and scaled: the same orb, small in Talk's dock
}) {
  // Smooth the raw level so the orb swells and settles instead of jittering.
  const smooth = useDerivedValue(() => withSpring(reduced ? 0 : level.get(), { duration: 220, dampingRatio: 1 }));
  const halo = useAnimatedStyle(() => ({ transform: [{ scale: 1 + smooth.get() * 0.32 }], opacity: 0.7 + smooth.get() * 0.3 }));
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: 1 + smooth.get() * 0.12 }], opacity: 0.55 + smooth.get() * 0.45 }));
  const blobs = useAnimatedStyle(() => ({ transform: [{ scale: 1 + smooth.get() * 0.2 }] }));
  const core = useAnimatedStyle(() => ({ transform: [{ scale: 1 + smooth.get() * 0.07 }] }));

  const loop = reduced ? null : mode === 'thinking' ? mo.think : mode === 'speaking' ? mo.speak : mode === 'idle' ? mo.breathe : null;

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={[s.hit, { width: size, height: size }]}>
      {/* Scaled on its own layer: the opening animation below owns the stage's transform */}
      <View style={[s.stage, { transform: [{ scale: size / SIZE }], margin: -(SIZE - size) / 2 }]}>
      {/* Opening: the orb grows in from 60% (once, when the screen opens) */}
      <Animated.View style={[s.stage, !reduced && mo.enter]}>
        <Animated.View style={[s.layer, s.halo, { backgroundColor: haloTint(mode) }, mo.tint, halo]} />
        {/* A thin ring around it all, breathing out a little with the voice */}
        <Animated.View style={[s.layer, s.ring, ring]} />

        {/* Three soft, uneven blobs turn slowly around the centre: the orb looks alive, not like a button */}
        <Animated.View style={[s.layer, blobs]}>
          <Animated.View style={[s.layer, !reduced && mo.spinA]}>
            <View style={[s.blob, s.blobA]} />
          </Animated.View>
          <Animated.View style={[s.layer, !reduced && mo.spinB]}>
            <View style={[s.blob, s.blobB]} />
          </Animated.View>
          <Animated.View style={[s.layer, !reduced && mo.spinA]}>
            <View style={[s.blob, s.blobC]} />
          </Animated.View>
        </Animated.View>

        <Animated.View style={[s.layer, core]}>
          <Animated.View style={[s.core, loop]}>
            <View style={s.shine} pointerEvents="none">
              <Glow color="#FFFFFF" opacity={0.42} />
            </View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
      </View>
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  hit: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  stage: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute', width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  halo: { width: 240, height: 240, borderRadius: 120 },
  ring: { width: 262, height: 262, borderRadius: 131, borderWidth: 1.5, borderColor: c.pink3 },
  // Uneven corners make each blob a soft, organic shape; turning, they seem to change shape.
  blob: { width: 186, height: 172, borderTopLeftRadius: 96, borderTopRightRadius: 70, borderBottomRightRadius: 104, borderBottomLeftRadius: 78 },
  blobA: { backgroundColor: c.heroB, opacity: 0.26, transform: [{ translateX: 18 }, { translateY: -6 }] },
  blobB: { backgroundColor: c.heroC, opacity: 0.42, transform: [{ translateX: -18 }, { translateY: 10 }, { rotate: '40deg' }] },
  blobC: { backgroundColor: c.pink3, opacity: 0.35, transform: [{ translateY: 16 }, { rotate: '-70deg' }] },
  core: {
    width: 136, height: 136, borderRadius: 68, backgroundColor: c.heroB, overflow: 'hidden',
    shadowColor: c.roseD, shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 8,
  },
  // A soft light on the top-left, so the core reads as a sphere.
  shine: { position: 'absolute', top: -6, left: -2, width: 96, height: 96 },
}));

const mo = themed(() => css.create({
  enter: {
    animationName: { from: { opacity: 0, transform: [{ scale: 0.6 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } },
    animationDuration: '480ms',
    animationTimingFunction: CSS_EASE_OUT,
  },
  tint: { transitionProperty: 'backgroundColor', transitionDuration: '300ms', transitionTimingFunction: CSS_EASE_OUT },
  spinA: {
    animationName: { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } },
    animationDuration: '9s', animationIterationCount: 'infinite', animationTimingFunction: 'linear',
  },
  spinB: {
    animationName: { from: { transform: [{ rotate: '360deg' }] }, to: { transform: [{ rotate: '0deg' }] } },
    animationDuration: '13s', animationIterationCount: 'infinite', animationTimingFunction: 'linear',
  },
  // Idle: a slow breath, "I'm here".
  breathe: {
    animationName: { from: { transform: [{ scale: 0.97 }] }, to: { transform: [{ scale: 1.03 }] } },
    animationDuration: '2400ms', animationIterationCount: 'infinite', animationDirection: 'alternate',
    animationTimingFunction: 'ease-in-out',
  },
  // Thinking: a quicker shimmer while the server works.
  think: {
    animationName: { from: { opacity: 0.75, transform: [{ scale: 0.94 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } },
    animationDuration: '520ms', animationIterationCount: 'infinite', animationDirection: 'alternate',
    animationTimingFunction: 'ease-in-out',
  },
  // Speaking: a steady pulse under the voice level (alive even where the browser hides the audio samples).
  speak: {
    animationName: { from: { transform: [{ scale: 0.98 }] }, to: { transform: [{ scale: 1.06 }] } },
    animationDuration: '360ms', animationIterationCount: 'infinite', animationDirection: 'alternate',
    animationTimingFunction: 'ease-in-out',
  },
}));
