import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import {
  BUDDY_CANVAS,
  getCarryVisualAssetId,
  getFireVisualAssetId,
  getWoodVisualAssetId,
  SCENE_PIXEL_SIZE,
  VISUAL_ASSET_IDS,
} from '@/assets/assetRegistry';
import { RASTER_ASSET_IDS, RASTER_ASSETS } from '@/assets/rasterAssets';
import { PixelSprite } from '@/components/PixelSprite';
import { COLORS } from '@/constants/colors';
import {
  COMPLETION_ANIMATION_TIMINGS_MS,
  COMPLETION_ANIMATION_TOTAL_MS,
  IDLE_ANIMATION,
} from '@/constants/animation';
import { FIRE_GLOW_CONFIG, FIRE_VISUAL_SCALE } from '@/constants/fire';
import { ja } from '@/resources/ja';
import { playSignatureSound } from '@/services/audioService';
import type { CampSummary, CompletionAnimationPayload, FireState, TaskWeight } from '@/types/models';

export interface CampAnimationRequest extends CompletionAnimationPayload {
  key: string;
}

interface CampSceneProps {
  summary: CampSummary;
  animationRequest: CampAnimationRequest | null;
  viewMode: boolean;
  onToggleViewMode: () => void;
  onAnimationDone: () => void;
}

type BuddyPhase = 'idle' | 'pickup' | 'walk' | 'feed' | 'celebrate';

const PX = SCENE_PIXEL_SIZE;
/** 地面の高さ（シーン下端からの距離）。焚き火台・椅子・相棒の足元をここに揃える */
const GROUND = 100;
/** シーン中央からの横位置。焚き火を左、椅子に座る相棒を右に置く */
const FIRE_LEFT = -21 * PX;
const FIRE_CENTER_X = FIRE_LEFT + 5 * PX;
const FIRE_STAND_HEIGHT = 7 * PX;
const BUDDY_LEFT = -7 * PX;
/** 椅子は相棒の座り位置（キャンバス上の 15, 11 ドット）に合わせて置く */
const CHAIR_LEFT = BUDDY_LEFT + 15 * PX;

/** 演出中の相棒の横移動（座り位置からの差分） */
const BUDDY_PICKUP_X = 40 * PX;
const BUDDY_FEED_X = -6 * PX;
/** くべた薪が手元から炎へ落ちる移動量 */
const WOOD_DROP_X = -7 * PX;
const WOOD_DROP_Y = 3 * PX;
const MOTION_FRAME_MS = 150;
const BLINK_MS = 150;

const TOTAL = COMPLETION_ANIMATION_TOTAL_MS;
const WALK_START = COMPLETION_ANIMATION_TIMINGS_MS.pickup / TOTAL;
const FEED_START = WALK_START + COMPLETION_ANIMATION_TIMINGS_MS.walk / TOTAL;
const FIRE_START = FEED_START + COMPLETION_ANIMATION_TIMINGS_MS.feed / TOTAL;
const CELEBRATE_START = FIRE_START + COMPLETION_ANIMATION_TIMINGS_MS.fireTransition / TOTAL;

function randomIdleDelay(): number {
  const range = IDLE_ANIMATION.maxDelayMs - IDLE_ANIMATION.minDelayMs;
  return IDLE_ANIMATION.minDelayMs + Math.round(Math.random() * range);
}

function getBuddyAssetId(
  phase: BuddyPhase,
  fireState: FireState,
  weight: TaskWeight | null
) {
  if (phase === 'pickup' && weight) return getCarryVisualAssetId(weight);
  if (phase === 'walk') return VISUAL_ASSET_IDS.buddyWalk;
  if (phase === 'feed') return VISUAL_ASSET_IDS.buddyFeed;
  if (phase === 'celebrate') return VISUAL_ASSET_IDS.buddyCelebrate;
  if (fireState === 'ember') return VISUAL_ASSET_IDS.buddySleep;
  if (fireState === 'weak') return VISUAL_ASSET_IDS.buddyWatch;
  return VISUAL_ASSET_IDS.buddyIdle;
}

export function CampScene({
  summary,
  animationRequest,
  viewMode,
  onToggleViewMode,
  onAnimationDone,
}: CampSceneProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const runningAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [activeRequest, setActiveRequest] = useState<CampAnimationRequest | null>(null);
  const [buddyPhase, setBuddyPhase] = useState<BuddyPhase>('idle');
  const [displayFireState, setDisplayFireState] = useState<FireState>(summary.fireState);
  const [idleFrame, setIdleFrame] = useState(0);
  const [blinking, setBlinking] = useState(false);
  const [motionFrame, setMotionFrame] = useState(0);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const finishAnimation = useCallback(
    (finalFireState: FireState) => {
      clearTimers();
      runningAnimation.current?.stop();
      runningAnimation.current = null;
      progress.setValue(0);
      setDisplayFireState(finalFireState);
      setBuddyPhase('idle');
      setActiveRequest(null);
      onAnimationDone();
    },
    [clearTimers, onAnimationDone, progress]
  );

  useEffect(() => {
    setDisplayFireState(summary.fireState);
  }, [summary.fireState]);

  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    let blinkTimer: ReturnType<typeof setTimeout>;

    const schedule = () => {
      timer = setTimeout(() => {
        if (!mounted) return;
        setIdleFrame((frame) => frame + 1);
        setBlinking(true);
        blinkTimer = setTimeout(() => {
          if (mounted) setBlinking(false);
        }, BLINK_MS);
        schedule();
      }, randomIdleDelay());
    };

    schedule();

    return () => {
      mounted = false;
      clearTimeout(timer);
      clearTimeout(blinkTimer);
    };
  }, []);

  useEffect(() => {
    if (!activeRequest) return;
    const interval = setInterval(() => setMotionFrame((frame) => frame + 1), MOTION_FRAME_MS);
    return () => clearInterval(interval);
  }, [activeRequest]);

  useEffect(() => {
    if (!animationRequest) return;

    clearTimers();
    runningAnimation.current?.stop();
    progress.setValue(0);
    setActiveRequest(animationRequest);
    setDisplayFireState(animationRequest.previousFireState);
    setBuddyPhase('pickup');

    const walkAt = COMPLETION_ANIMATION_TIMINGS_MS.pickup;
    const feedAt = walkAt + COMPLETION_ANIMATION_TIMINGS_MS.walk;
    const fireAt = feedAt + COMPLETION_ANIMATION_TIMINGS_MS.feed;
    const celebrateAt = fireAt + COMPLETION_ANIMATION_TIMINGS_MS.fireTransition;

    timers.current = [
      setTimeout(() => setBuddyPhase('walk'), walkAt),
      setTimeout(() => {
        setBuddyPhase('feed');
        void playSignatureSound(animationRequest.weight);
      }, feedAt),
      setTimeout(() => setDisplayFireState(animationRequest.nextFireState), fireAt),
      setTimeout(() => setBuddyPhase('celebrate'), celebrateAt),
    ];

    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: COMPLETION_ANIMATION_TOTAL_MS,
      // 相棒のポーズ切り替えはタイマー（実時間）で行うため、移動も実時間に比例させる
      easing: Easing.linear,
      useNativeDriver: true,
    });

    runningAnimation.current = animation;
    animation.start(({ finished }) => {
      if (finished) {
        finishAnimation(animationRequest.nextFireState);
      }
    });

    return () => {
      clearTimers();
      runningAnimation.current?.stop();
    };
  }, [animationRequest, clearTimers, finishAnimation, progress]);

  const handlePress = (event: GestureResponderEvent) => {
    event.stopPropagation();
    if (activeRequest) {
      finishAnimation(activeRequest.nextFireState);
      return;
    }
    onToggleViewMode();
  };

  const fireState = activeRequest ? displayFireState : summary.fireState;
  const fireAssetId = getFireVisualAssetId(fireState);
  const buddyAssetId = getBuddyAssetId(buddyPhase, fireState, activeRequest?.weight ?? null);
  const woodAssetId = activeRequest ? getWoodVisualAssetId(activeRequest.weight) : null;
  const frameIndex = idleFrame % 2;
  const isAnimating = activeRequest !== null;
  const glowConfig = FIRE_GLOW_CONFIG[fireState];
  const buddyFrameIndex =
    buddyPhase === 'walk' || buddyPhase === 'celebrate'
      ? motionFrame % 2
      : buddyPhase === 'idle' && buddyAssetId !== VISUAL_ASSET_IDS.buddySleep
        ? Number(blinking)
        : frameIndex;
  const woodHold = buddyPhase === 'feed' ? styles.woodHoldFeed : styles.woodHoldCarry;

  // progress=0（待機中）は椅子の位置。演出が始まった直後に薪置き場（右）へ移る。
  // ネイティブドライバーでは transform を外しても値が残るため、待機位置も補間で表す
  const buddyTranslateX = progress.interpolate({
    inputRange: [0, 0.001, WALK_START, FEED_START, CELEBRATE_START, 1],
    outputRange: [0, BUDDY_PICKUP_X, BUDDY_PICKUP_X, BUDDY_FEED_X, BUDDY_FEED_X, 0],
  });
  const buddyTranslateY = progress.interpolate({
    inputRange: [0, CELEBRATE_START, (CELEBRATE_START + 1) / 2, 1],
    outputRange: [0, 0, -6, 0],
  });
  const woodOpacity = progress.interpolate({
    inputRange: [0, 0.02, FEED_START + 0.06, FEED_START + 0.1, 1],
    outputRange: [0, 1, 1, 0, 0],
  });
  const woodDropX = progress.interpolate({
    inputRange: [0, FEED_START, FEED_START + 0.08, 1],
    outputRange: [0, 0, WOOD_DROP_X, WOOD_DROP_X],
  });
  const woodDropY = progress.interpolate({
    inputRange: [0, FEED_START, FEED_START + 0.08, 1],
    outputRange: [0, 0, WOOD_DROP_Y, WOOD_DROP_Y],
  });
  const sparkOpacity = progress.interpolate({
    inputRange: [0, FEED_START + 0.06, FEED_START + 0.12, FIRE_START + 0.12, 1],
    outputRange: [0, 0, 1, 0.35, 0],
  });
  const fireBump = progress.interpolate({
    inputRange: [0, FIRE_START - 0.02, FIRE_START + 0.05, FIRE_START + 0.15, 1],
    outputRange: [1, 1, 1.22, 1.08, 1],
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isAnimating ? ja.camp.skipAnimation : ja.camp.toggleViewModeLabel}
      onPress={handlePress}
      style={styles.scene}
    >
      <View style={styles.stars} pointerEvents="none">
        <View style={[styles.star, styles.starOne]} />
        <View style={[styles.star, styles.starTwo]} />
        <View style={[styles.star, styles.starThree]} />
      </View>

      <View style={styles.groundShadow} />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.fireGlowAnchor,
          {
            transform: [{ scale: fireBump }],
          },
        ]}
      >
        <Image
          source={RASTER_ASSETS[RASTER_ASSET_IDS.fireGlow]}
          resizeMode="stretch"
          style={[
            styles.fireGlowImage,
            {
              width: glowConfig.size,
              height: glowConfig.size,
              opacity: glowConfig.opacity,
              left: -glowConfig.size / 2,
              top: -glowConfig.size / 2 + glowConfig.offsetY,
            },
          ]}
        />
      </Animated.View>

      <View style={styles.fireStand}>
        <PixelSprite assetId={VISUAL_ASSET_IDS.fireStand} pixelSize={PX} />
      </View>

      <Animated.View
        style={[
          styles.fire,
          {
            transform: [{ scale: fireBump }],
          },
        ]}
      >
        <View style={[styles.flame, { transform: [{ scale: FIRE_VISUAL_SCALE[fireState] }] }]}>
          <PixelSprite assetId={fireAssetId} frameIndex={frameIndex} pixelSize={PX} />
        </View>
      </Animated.View>

      <Animated.View style={[styles.sparks, { opacity: sparkOpacity }]}>
        <PixelSprite assetId={VISUAL_ASSET_IDS.sparks} pixelSize={PX} />
      </Animated.View>

      <View style={styles.chair}>
        <PixelSprite assetId={VISUAL_ASSET_IDS.chair} pixelSize={PX} />
      </View>

      <Animated.View
        style={[
          styles.buddy,
          {
            transform: [{ translateX: buddyTranslateX }, { translateY: buddyTranslateY }],
          },
        ]}
      >
        <PixelSprite assetId={buddyAssetId} frameIndex={buddyFrameIndex} pixelSize={PX} />
        {woodAssetId && buddyPhase !== 'celebrate' ? (
          <Animated.View
            style={[
              styles.carriedWood,
              woodHold,
              {
                opacity: woodOpacity,
                transform: [{ translateX: woodDropX }, { translateY: woodDropY }],
              },
            ]}
          >
            <PixelSprite assetId={woodAssetId} pixelSize={PX} />
          </Animated.View>
        ) : null}
      </Animated.View>

      {!viewMode && isAnimating ? (
        <Text style={styles.caption}>
          {activeRequest?.relit ? ja.camp.relitLine : ja.camp.animationHint}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scene: {
    width: '100%',
    maxWidth: 390,
    height: 390,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stars: {
    ...StyleSheet.absoluteFill,
  },
  star: {
    position: 'absolute',
    width: 3,
    height: 3,
    backgroundColor: '#f1e5b5',
    opacity: 0.7,
  },
  starOne: {
    top: 38,
    left: 62,
  },
  starTwo: {
    top: 78,
    right: 72,
  },
  starThree: {
    top: 118,
    left: 118,
  },
  groundShadow: {
    position: 'absolute',
    bottom: 78,
    width: 280,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    transform: [{ scaleX: 1.08 }],
  },
  fireGlowAnchor: {
    position: 'absolute',
    bottom: GROUND + FIRE_STAND_HEIGHT + 4 * PX,
    left: '50%',
    marginLeft: FIRE_CENTER_X,
    width: 1,
    height: 1,
  },
  fireGlowImage: {
    position: 'absolute',
  },
  fireStand: {
    position: 'absolute',
    bottom: GROUND,
    left: '50%',
    marginLeft: FIRE_LEFT,
  },
  fire: {
    position: 'absolute',
    bottom: GROUND + FIRE_STAND_HEIGHT,
    left: '50%',
    marginLeft: FIRE_LEFT,
    transformOrigin: 'bottom',
  },
  flame: {
    transformOrigin: 'bottom',
  },
  sparks: {
    position: 'absolute',
    bottom: GROUND + FIRE_STAND_HEIGHT + 13 * PX,
    left: '50%',
    marginLeft: FIRE_CENTER_X - Math.round((9 * PX) / 2),
  },
  chair: {
    position: 'absolute',
    bottom: GROUND,
    left: '50%',
    marginLeft: CHAIR_LEFT,
  },
  buddy: {
    position: 'absolute',
    // キャンバス最下段は空行なので1ドット下げて足元を地面に合わせる
    bottom: GROUND - PX,
    left: '50%',
    marginLeft: BUDDY_LEFT,
    width: BUDDY_CANVAS.width * PX,
    height: BUDDY_CANVAS.height * PX,
  },
  carriedWood: {
    position: 'absolute',
  },
  // 薪スプライトの下端を手の上に合わせる（キャンバス下端からのドット数）
  woodHoldCarry: {
    left: 0,
    bottom: 10 * PX,
  },
  woodHoldFeed: {
    left: PX,
    bottom: 11 * PX,
  },
  caption: {
    position: 'absolute',
    bottom: 24,
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
});
