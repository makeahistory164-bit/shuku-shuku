import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CampAnimationRequest, CampScene } from '@/components/CampScene';
import { COLORS } from '@/constants/colors';
import { MAX_TASKS_PER_DAY } from '@/constants/tasks';
import { ja } from '@/resources/ja';
import { startAmbient } from '@/services/audioService';
import { getCampSummary } from '@/services/taskService';
import type { CampSummary, FireState, TaskWeight } from '@/types/models';

type AnimationRouteParams = Record<string, string | string[] | undefined>;

const INITIAL_SUMMARY: CampSummary = {
  date: '',
  heat: 0,
  fireState: 'ember',
  completedCount: 0,
  taskCount: 0,
};

function asSingleParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseFireState(value: string | string[] | undefined): FireState | null {
  const singleValue = asSingleParam(value);
  if (
    singleValue === 'ember' ||
    singleValue === 'weak' ||
    singleValue === 'normal' ||
    singleValue === 'strong'
  ) {
    return singleValue;
  }
  return null;
}

function parseWeight(value: string | string[] | undefined): TaskWeight | null {
  const parsed = Number(asSingleParam(value));
  if (parsed === 1 || parsed === 2 || parsed === 3) return parsed;
  return null;
}

function parseAnimationRequest(params: AnimationRouteParams): CampAnimationRequest | null {
  const key = asSingleParam(params.animationKey);
  const taskId = asSingleParam(params.taskId);
  const weight = parseWeight(params.weight);
  const previousFireState = parseFireState(params.previousFireState);
  const nextFireState = parseFireState(params.nextFireState);

  if (!key || !taskId || !weight || !previousFireState || !nextFireState) {
    return null;
  }

  return {
    key,
    taskId,
    weight,
    previousHeat: Number(asSingleParam(params.previousHeat) ?? 0),
    nextHeat: Number(asSingleParam(params.nextHeat) ?? 0),
    previousFireState,
    nextFireState,
    relit: asSingleParam(params.relit) === '1',
  };
}

export default function CampScreen() {
  const params = useLocalSearchParams();
  const playedAnimationKey = useRef<string | null>(null);
  const [summary, setSummary] = useState<CampSummary>(INITIAL_SUMMARY);
  const [viewMode, setViewMode] = useState(false);
  const [animationRequest, setAnimationRequest] = useState<CampAnimationRequest | null>(null);

  const refreshSummary = useCallback(async () => {
    const nextSummary = await getCampSummary();
    setSummary(nextSummary);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshSummary();
    }, [refreshSummary])
  );

  useEffect(() => {
    void startAmbient(summary.fireState);
  }, [summary.fireState]);

  useEffect(() => {
    const request = parseAnimationRequest(params);
    if (!request || playedAnimationKey.current === request.key) return;
    playedAnimationKey.current = request.key;
    setAnimationRequest(request);
  }, [params]);

  const fireStateLabel = ja.fireState[summary.fireState];
  const completedCounter = useMemo(
    () => ja.camp.completedCounter(summary.completedCount, MAX_TASKS_PER_DAY),
    [summary.completedCount]
  );

  const handleAnimationDone = useCallback(() => {
    setAnimationRequest(null);
    void refreshSummary();
  }, [refreshSummary]);

  return (
    <LinearGradient
      colors={[COLORS.backgroundDeep, COLORS.background, '#1c2119']}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.safeArea}>
        {!viewMode ? (
          <View style={styles.topBar}>
            <View style={styles.brandBlock}>
              <Text style={styles.brand}>{ja.appName}</Text>
              <Text style={styles.date}>{ja.camp.dateLabel(summary.date)}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ja.camp.openTasksLabel}
              onPress={() => router.push('/tasks')}
              style={styles.taskButton}
            >
              <Text style={styles.taskButtonText}>{ja.camp.taskButton}</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.sceneWrap}>
          <CampScene
            summary={summary}
            animationRequest={animationRequest}
            viewMode={viewMode}
            onToggleViewMode={() => setViewMode((current) => !current)}
            onAnimationDone={handleAnimationDone}
          />
        </View>

        {!viewMode ? (
          <View style={styles.footer}>
            <View style={styles.statusItem}>
              <Text style={styles.statusValue}>{completedCounter}</Text>
              <Text style={styles.statusLabel}>{ja.camp.completedLabel}</Text>
            </View>
            <View style={styles.statusItem}>
              <Text style={styles.statusValue}>{fireStateLabel}</Text>
              <Text style={styles.statusLabel}>{ja.camp.fireStateLabel}</Text>
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: 20,
  },
  topBar: {
    minHeight: 92,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  brandBlock: {
    flexShrink: 1,
    gap: 4,
  },
  brand: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: 0,
  },
  date: {
    color: COLORS.mutedText,
    fontSize: 13,
  },
  taskButton: {
    minHeight: 42,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    borderRadius: 8,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(37, 32, 43, 0.78)',
  },
  taskButtonText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  sceneWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    minHeight: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  statusItem: {
    width: 126,
    minHeight: 62,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(37, 32, 43, 0.72)',
  },
  statusValue: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
    textAlign: 'center',
  },
  statusLabel: {
    color: COLORS.mutedText,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
});
