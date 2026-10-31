import { MAX_TASKS_PER_DAY, TASK_TITLE_MAX_LENGTH } from '@/constants/tasks';
import { db } from '@/db/client';
import { applyDailyLogDelta, ensureDailyLog } from '@/db/repositories/dailyLogRepo';
import { getNumberSetting } from '@/db/repositories/settingsRepo';
import {
  countTasksByDate,
  createTaskForDate,
  deleteTask as deleteTaskRow,
  getTaskById,
  listTasksByDate,
  markTaskDone,
  markTaskPending,
  updateTaskDetails,
} from '@/db/repositories/taskRepo';
import { getBoundaryDateKey } from '@/lib/date';
import { nowMs } from '@/lib/id';
import type { CampSummary, CompletionAnimationPayload, Task, TaskWeight } from '@/types/models';

export type TaskServiceErrorCode = 'invalid_title' | 'task_limit' | 'task_not_found';

export class TaskServiceError extends Error {
  constructor(public readonly code: TaskServiceErrorCode) {
    super(code);
  }
}

function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ');
}

function validateTitle(title: string): string {
  const normalized = normalizeTitle(title);
  if (normalized.length < 1 || normalized.length > TASK_TITLE_MAX_LENGTH) {
    throw new TaskServiceError('invalid_title');
  }
  return normalized;
}

export async function getCurrentAppDate(): Promise<string> {
  const dayBoundaryHour = await getNumberSetting('day_boundary_hour');
  return getBoundaryDateKey(new Date(), dayBoundaryHour);
}

export async function listTodayTasks(): Promise<Task[]> {
  const date = await getCurrentAppDate();
  await ensureDailyLog(date);
  return listTasksByDate(date);
}

export async function getCampSummary(): Promise<CampSummary> {
  const date = await getCurrentAppDate();
  const tasks = await listTasksByDate(date);
  const log = await ensureDailyLog(date);

  return {
    date,
    heat: log.heat,
    fireState: log.fireState,
    completedCount: Math.min(log.completedCount, MAX_TASKS_PER_DAY),
    taskCount: tasks.length,
  };
}

export async function createTodayTask(title: string, weight: TaskWeight): Promise<Task> {
  const normalized = validateTitle(title);
  const date = await getCurrentAppDate();
  const count = await countTasksByDate(date);
  if (count >= MAX_TASKS_PER_DAY) {
    throw new TaskServiceError('task_limit');
  }

  await ensureDailyLog(date);
  return createTaskForDate(date, normalized, weight);
}

export async function updateTask(id: string, title: string, weight: TaskWeight): Promise<void> {
  const normalized = validateTitle(title);

  await db.withTransactionAsync(async () => {
    const task = await getTaskById(id);
    if (!task) throw new TaskServiceError('task_not_found');

    await updateTaskDetails(id, normalized, weight);

    if (task.status === 'done' && task.weight !== weight) {
      await applyDailyLogDelta(task.assignedDate, weight - task.weight, 0);
    }
  });
}

export async function completeTask(id: string): Promise<CompletionAnimationPayload | null> {
  let payload: CompletionAnimationPayload | null = null;

  await db.withTransactionAsync(async () => {
    const task = await getTaskById(id);
    if (!task) throw new TaskServiceError('task_not_found');
    if (task.status === 'done') return;

    await markTaskDone(id, nowMs());
    const delta = await applyDailyLogDelta(task.assignedDate, task.weight, 1);
    payload = {
      taskId: task.id,
      weight: task.weight,
      previousHeat: delta.previousHeat,
      nextHeat: delta.nextHeat,
      previousFireState: delta.previousFireState,
      nextFireState: delta.nextFireState,
      relit: delta.previousHeat === 0 && delta.nextHeat > 0,
    };
  });

  return payload;
}

export async function undoTaskCompletion(id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const task = await getTaskById(id);
    if (!task) throw new TaskServiceError('task_not_found');
    if (task.status === 'pending') return;

    await markTaskPending(id);
    await applyDailyLogDelta(task.assignedDate, -task.weight, -1);
  });
}

export async function deleteTask(id: string): Promise<void> {
  const task = await getTaskById(id);
  if (!task) throw new TaskServiceError('task_not_found');
  await deleteTaskRow(id);
}
