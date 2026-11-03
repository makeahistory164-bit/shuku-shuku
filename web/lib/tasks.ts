import { createClient } from "@/lib/supabase/client";

// 薪の大きさは1種類に統一した（W-16）。データベースの列は残し、常にこの値を入れる
const TASK_WEIGHT = 2;

export type FireState = "ember" | "weak" | "normal" | "strong";

export interface Task {
  id: string;
  title: string;
  weight: number;
  status: "pending" | "done";
  assigned_date: string;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Today {
  date: string;
  heat: number;
  fire_state: FireState;
  completed_count: number;
  tasks: Task[];
}

export interface CompletionResult {
  task_id: string;
  previous_fire_state: FireState;
  next_fire_state: FireState;
  relit: boolean;
}

export interface CampMember {
  user_id: string;
  nickname: string | null;
  buddy_kind?: string;
}

export interface CampState {
  camp_id: string;
  name: string;
  date: string;
  wood_count: number;
  visitor_count: number;
  fire_state: FireState;
  members: CampMember[];
}

export interface TaskApi {
  syncTimezone(): Promise<void>;
  getToday(): Promise<Today>;
  getCampState(): Promise<CampState>;
  startWork(): Promise<void>;
  reportNickname(userId: string): Promise<void>;
  createTask(title: string): Promise<void>;
  updateTask(id: string, title: string): Promise<void>;
  completeTask(id: string): Promise<CompletionResult | null>;
  undoCompletion(id: string): Promise<void>;
  deleteTask(id: string): Promise<void>;
  restoreTask(task: Task): Promise<void>;
}

export function createTaskApi(): TaskApi {
  const supabase = createClient();

  async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw new Error(error.message);
    return data as T;
  }

  return {
    async syncTimezone() {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await rpc("update_profile", { p_timezone: timezone });
    },
    getToday: () => rpc<Today>("get_today"),
    getCampState: () => rpc<CampState>("get_camp_state"),
    startWork: () => rpc("start_work"),
    reportNickname: (userId) => rpc("report_nickname", { p_target: userId }),
    createTask: (title) => rpc("create_task", { p_title: title, p_weight: TASK_WEIGHT }),
    updateTask: (id, title) =>
      rpc("update_task", { p_id: id, p_title: title, p_weight: TASK_WEIGHT }),
    completeTask: (id) => rpc<CompletionResult | null>("complete_task", { p_id: id }),
    undoCompletion: (id) => rpc("undo_completion", { p_id: id }),
    deleteTask: (id) => rpc("delete_task", { p_id: id }),
    restoreTask: (task) =>
      rpc("restore_task", {
        p_id: task.id,
        p_title: task.title,
        p_weight: task.weight,
        p_status: task.status,
        p_assigned_date: task.assigned_date,
        p_completed_at: task.completed_at,
        p_sort_order: task.sort_order,
        p_created_at: task.created_at,
      }),
  };
}
