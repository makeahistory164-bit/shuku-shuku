import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardEvent,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '@/constants/colors';
import { COMPLETION_ANIMATION_TIMINGS_MS } from '@/constants/animation';
import { DEFAULT_TASK_WEIGHT, MAX_TASKS_PER_DAY, TASK_TITLE_MAX_LENGTH } from '@/constants/tasks';
import { ja } from '@/resources/ja';
import { playCheckSound } from '@/services/audioService';
import {
  completeTask,
  createTodayTask,
  deleteTask,
  listTodayTasks,
  TaskServiceError,
  undoTaskCompletion,
  updateTask,
} from '@/services/taskService';
import type { Task, TaskWeight } from '@/types/models';

const WEIGHTS: TaskWeight[] = [1, 2, 3];

export default function TasksScreen() {
  const inputRef = useRef<TextInput>(null);
  const insets = useSafeAreaInsets();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [title, setTitle] = useState('');
  const [weight, setWeight] = useState<TaskWeight>(DEFAULT_TASK_WEIGHT);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);

  const loadTasks = useCallback(async () => {
    setTasks(await listTodayTasks());
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (modalVisible) {
      const timer = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [modalVisible]);

  useEffect(() => {
    const updateKeyboardInset = (event: KeyboardEvent) => {
      const windowHeight = Dimensions.get('window').height;
      setKeyboardInset(Math.max(0, windowHeight - event.endCoordinates.screenY));
    };
    const resetKeyboardInset = () => setKeyboardInset(0);

    const showSubscription = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow',
      updateKeyboardInset
    );
    const hideSubscription = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      resetKeyboardInset
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const canAddTask = tasks.length < MAX_TASKS_PER_DAY;

  const openAddModal = () => {
    if (!canAddTask) return;
    setEditingTask(null);
    setTitle('');
    setWeight(DEFAULT_TASK_WEIGHT);
    setError(null);
    setModalVisible(true);
  };

  const openEditModal = (task: Task) => {
    setEditingTask(task);
    setTitle(task.title);
    setWeight(task.weight);
    setError(null);
    setModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
    setError(null);
    setSaving(false);
  };

  const handleServiceError = (caught: unknown) => {
    if (caught instanceof TaskServiceError && caught.code === 'task_limit') {
      setError(ja.tasks.limitReached);
      return;
    }
    if (caught instanceof TaskServiceError && caught.code === 'invalid_title') {
      setError(ja.tasks.titleError);
      return;
    }
    setError(ja.tasks.titleError);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);

    try {
      if (editingTask) {
        await updateTask(editingTask.id, title, weight);
      } else {
        await createTodayTask(title, weight);
      }
      closeModal();
      await loadTasks();
    } catch (caught) {
      handleServiceError(caught);
      setSaving(false);
    }
  };

  const handleToggleTask = async (task: Task) => {
    if (task.status === 'done') {
      await undoTaskCompletion(task.id);
      await loadTasks();
      return;
    }

    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    void playCheckSound();

    const payload = await completeTask(task.id);
    if (!payload) {
      await loadTasks();
      return;
    }

    setTimeout(() => {
      router.replace({
        pathname: '/',
        params: {
          animationKey: String(Date.now()),
          taskId: payload.taskId,
          weight: String(payload.weight),
          previousHeat: String(payload.previousHeat),
          nextHeat: String(payload.nextHeat),
          previousFireState: payload.previousFireState,
          nextFireState: payload.nextFireState,
          relit: payload.relit ? '1' : '0',
        },
      });
    }, COMPLETION_ANIMATION_TIMINGS_MS.routeTransition);
  };

  const handleDeleteTask = async (task: Task) => {
    await deleteTask(task.id);
    await loadTasks();
  };

  const modalTitle = editingTask ? ja.tasks.editTask : ja.tasks.addTask;
  const sheetPaddingBottom = keyboardInset > 0 ? 18 : Math.max(26, insets.bottom + 18);
  const listContentStyle = useMemo(
    () => [styles.listContent, tasks.length === 0 && styles.listContentEmpty],
    [tasks.length]
  );

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ja.common.back}
            onPress={() => router.back()}
            style={styles.headerButton}
          >
            <Text style={styles.headerButtonText}>{ja.common.back}</Text>
          </Pressable>
          <Text style={styles.title}>{ja.tasks.title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ja.tasks.addTask}
            disabled={!canAddTask}
            onPress={openAddModal}
            style={[styles.addButton, !canAddTask && styles.disabledButton]}
          >
            <Text style={[styles.addButtonText, !canAddTask && styles.disabledButtonText]}>
              {ja.common.add}
            </Text>
          </Pressable>
        </View>

        {!canAddTask ? <Text style={styles.limitText}>{ja.tasks.limitReached}</Text> : null}

        <ScrollView contentContainerStyle={listContentStyle}>
          {tasks.length === 0 ? (
            <Text style={styles.emptyText}>{ja.tasks.empty}</Text>
          ) : (
            tasks.map((task) => (
              <View key={task.id} style={[styles.taskRow, task.status === 'done' && styles.doneRow]}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: task.status === 'done' }}
                  accessibilityLabel={
                    task.status === 'done' ? ja.tasks.undoTaskLabel : ja.tasks.completeTaskLabel
                  }
                  onPress={() => void handleToggleTask(task)}
                  style={[styles.check, task.status === 'done' && styles.checkDone]}
                >
                  <Text style={styles.checkText}>{task.status === 'done' ? '✓' : ''}</Text>
                </Pressable>

                <View style={styles.taskTextBlock}>
                  <Text
                    numberOfLines={2}
                    style={[styles.taskTitle, task.status === 'done' && styles.taskTitleDone]}
                  >
                    {task.title}
                  </Text>
                  <Text style={styles.taskMeta}>
                    {task.status === 'done' ? ja.tasks.completedVisual : ja.tasks.pendingVisual} ·{' '}
                    {ja.weight[task.weight]} · {ja.weightDescription[task.weight]}
                  </Text>
                </View>

                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ja.common.edit}
                    onPress={() => openEditModal(task)}
                    style={styles.rowActionButton}
                  >
                    <Text style={styles.rowActionText}>{ja.common.edit}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ja.tasks.deleteTaskLabel}
                    onPress={() => void handleDeleteTask(task)}
                    style={styles.rowActionButton}
                  >
                    <Text style={styles.rowActionText}>{ja.common.delete}</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </SafeAreaView>

      {modalVisible ? (
        <View pointerEvents="box-none" style={styles.sheetLayer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ja.common.cancel}
            onPress={closeModal}
            style={styles.sheetBackdrop}
          />
          <View
            accessibilityViewIsModal
            style={[styles.sheet, { bottom: keyboardInset, paddingBottom: sheetPaddingBottom }]}
          >
            <Text style={styles.sheetTitle}>{modalTitle}</Text>
            <TextInput
              ref={inputRef}
              value={title}
              maxLength={TASK_TITLE_MAX_LENGTH}
              onChangeText={setTitle}
              onSubmitEditing={() => void handleSave()}
              placeholder={ja.tasks.newTaskPlaceholder}
              placeholderTextColor={COLORS.subtleText}
              returnKeyType="done"
              style={styles.input}
            />

            <View style={styles.weightRow}>
              {WEIGHTS.map((candidate) => {
                const selected = candidate === weight;
                return (
                  <Pressable
                    key={candidate}
                    accessibilityRole="button"
                    onPress={() => setWeight(candidate)}
                    style={[styles.weightButton, selected && styles.weightButtonSelected]}
                  >
                    <Text style={[styles.weightText, selected && styles.weightTextSelected]}>
                      {ja.weight[candidate]}
                    </Text>
                    <Text
                      style={[
                        styles.weightDescription,
                        selected && styles.weightDescriptionSelected,
                      ]}
                    >
                      {ja.weightDescription[candidate]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.sheetActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={ja.common.cancel}
                onPress={closeModal}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>{ja.common.cancel}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={ja.common.save}
                onPress={() => void handleSave()}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>{ja.common.save}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: 18,
  },
  header: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerButton: {
    minWidth: 64,
    minHeight: 40,
    justifyContent: 'center',
  },
  headerButtonText: {
    color: COLORS.mutedText,
    fontSize: 14,
  },
  title: {
    flex: 1,
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  addButton: {
    minWidth: 64,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: COLORS.accent,
  },
  addButtonText: {
    color: COLORS.backgroundDeep,
    fontSize: 14,
    fontWeight: '700',
  },
  disabledButton: {
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
  },
  disabledButtonText: {
    color: COLORS.subtleText,
  },
  limitText: {
    color: COLORS.mutedText,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  listContent: {
    gap: 12,
    paddingBottom: 28,
  },
  listContentEmpty: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: COLORS.mutedText,
    fontSize: 15,
  },
  taskRow: {
    minHeight: 92,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: COLORS.panel,
  },
  doneRow: {
    borderColor: '#5b4c3a',
    backgroundColor: '#2b251f',
  },
  check: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.wood,
    borderRadius: 8,
    backgroundColor: '#372716',
  },
  checkDone: {
    borderColor: COLORS.flame,
    backgroundColor: '#4b2c1d',
  },
  checkText: {
    color: COLORS.flameLight,
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 24,
  },
  taskTextBlock: {
    flex: 1,
    gap: 6,
  },
  taskTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  taskTitleDone: {
    color: COLORS.mutedText,
    textDecorationLine: 'line-through',
  },
  taskMeta: {
    color: COLORS.subtleText,
    fontSize: 12,
    lineHeight: 18,
  },
  rowActions: {
    width: 54,
    gap: 8,
  },
  rowActionButton: {
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#332b33',
  },
  rowActionText: {
    color: COLORS.mutedText,
    fontSize: 12,
  },
  sheetLayer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    gap: 16,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    paddingHorizontal: 18,
    paddingTop: 20,
    backgroundColor: COLORS.background,
  },
  sheetTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    borderRadius: 8,
    paddingHorizontal: 14,
    color: COLORS.text,
    backgroundColor: COLORS.panel,
    fontSize: 16,
  },
  weightRow: {
    flexDirection: 'row',
    gap: 10,
  },
  weightButton: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    borderRadius: 8,
    backgroundColor: COLORS.panel,
  },
  weightButtonSelected: {
    borderColor: COLORS.accent,
    backgroundColor: '#1f3b35',
  },
  weightText: {
    color: COLORS.mutedText,
    fontSize: 18,
    fontWeight: '700',
  },
  weightTextSelected: {
    color: COLORS.text,
  },
  weightDescription: {
    color: COLORS.subtleText,
    fontSize: 11,
    lineHeight: 16,
  },
  weightDescriptionSelected: {
    color: COLORS.mutedText,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    lineHeight: 19,
  },
  sheetActions: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.panelBorder,
    borderRadius: 8,
  },
  secondaryButtonText: {
    color: COLORS.mutedText,
    fontSize: 15,
    fontWeight: '600',
  },
  primaryButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: COLORS.accent,
  },
  primaryButtonText: {
    color: COLORS.backgroundDeep,
    fontSize: 15,
    fontWeight: '800',
  },
});
