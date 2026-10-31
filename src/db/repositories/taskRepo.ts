import { db } from '@/db/client';
import { DEFAULT_TASK_WEIGHT } from '@/constants/tasks';
import { generateUuid, nowMs } from '@/lib/id';
import type { Task, TaskStatus, TaskWeight } from '@/types/models';

interface TaskRow {
  id: string;
  title: string;
  weight: number;
  status: TaskStatus;
  assigned_date: string;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
  sort_order: number;
}

function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    weight: row.weight as TaskWeight,
    status: row.status,
    assignedDate: row.assigned_date,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sortOrder: row.sort_order,
  };
}

export async function listTasksByDate(date: string): Promise<Task[]> {
  const rows = await db.getAllAsync<TaskRow>(
    `SELECT * FROM tasks
     WHERE assigned_date = ?
     ORDER BY sort_order ASC, created_at ASC`,
    date
  );
  return rows.map(toTask);
}

export async function countTasksByDate(date: string): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM tasks WHERE assigned_date = ?',
    date
  );
  return row?.count ?? 0;
}

export async function getTaskById(id: string): Promise<Task | null> {
  const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id = ?', id);
  return row ? toTask(row) : null;
}

export async function createTaskForDate(
  assignedDate: string,
  title: string,
  weight: TaskWeight = DEFAULT_TASK_WEIGHT
): Promise<Task> {
  const orderRow = await db.getFirstAsync<{ max_order: number | null }>(
    'SELECT MAX(sort_order) as max_order FROM tasks WHERE assigned_date = ?',
    assignedDate
  );
  const timestamp = nowMs();
  const task: Task = {
    id: generateUuid(),
    title,
    weight,
    status: 'pending',
    assignedDate,
    completedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    sortOrder: (orderRow?.max_order ?? -1) + 1,
  };

  await db.runAsync(
    `INSERT INTO tasks
      (id, title, weight, status, assigned_date, completed_at, created_at, updated_at, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    task.id,
    task.title,
    task.weight,
    task.status,
    task.assignedDate,
    task.completedAt,
    task.createdAt,
    task.updatedAt,
    task.sortOrder
  );

  return task;
}

export async function updateTaskDetails(
  id: string,
  title: string,
  weight: TaskWeight
): Promise<void> {
  await db.runAsync(
    'UPDATE tasks SET title = ?, weight = ?, updated_at = ? WHERE id = ?',
    title,
    weight,
    nowMs(),
    id
  );
}

export async function markTaskDone(id: string, completedAt: number): Promise<void> {
  await db.runAsync(
    `UPDATE tasks
     SET status = 'done', completed_at = ?, updated_at = ?
     WHERE id = ?`,
    completedAt,
    completedAt,
    id
  );
}

export async function markTaskPending(id: string): Promise<void> {
  await db.runAsync(
    `UPDATE tasks
     SET status = 'pending', completed_at = NULL, updated_at = ?
     WHERE id = ?`,
    nowMs(),
    id
  );
}

export async function deleteTask(id: string): Promise<void> {
  await db.runAsync('DELETE FROM tasks WHERE id = ?', id);
}
