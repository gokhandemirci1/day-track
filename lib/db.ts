import Dexie, { type Table } from "dexie";
export type Layer = "deep_work" | "coordination" | "recovery";
export type Kind = "mit" | "core" | "ops" | "parked";
export type Status = "todo" | "in_progress" | "done" | "rolled";
export interface Day { date: string; capacityMinutes: number; bufferTargetPct: number; mitTaskId?: string; shutdownNote?: string; score?: number; updatedAt: number }
export interface Task { id: string; date: string; title: string; kind: Kind; layer: Layer; estimatedMinutes: number; status: Status; order: number }
export interface Block { id: string; date: string; durationMinutes: number; title: string; layer: Layer; isAnchor: boolean; taskId?: string; completed: boolean }
export interface Anchor { id: string; title: string; durationMinutes: number; layer: Layer; active: boolean }

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fromRange = (start?: unknown, end?: unknown) => {
  if (typeof start !== "string" || typeof end !== "string") return 30;
  return Math.max(5, toMin(end) - toMin(start));
};

class DayOSDB extends Dexie {
  days!: Table<Day, string>; tasks!: Table<Task, string>; blocks!: Table<Block, string>; anchors!: Table<Anchor, string>;
  constructor() {
    super("day-os");
    this.version(1).stores({
      days: "date",
      tasks: "id, date, kind, status, [date+kind]",
      blocks: "id, date, taskId",
      anchors: "id, active",
    });
    this.version(2).stores({
      days: "date",
      tasks: "id, date, kind, status, [date+kind]",
      blocks: "id, date, taskId",
      anchors: "id, active",
    }).upgrade(async (tx) => {
      await tx.table("blocks").toCollection().modify((b: Record<string, unknown>) => {
        if (typeof b.durationMinutes !== "number") b.durationMinutes = fromRange(b.startTime, b.endTime);
        delete b.startTime;
        delete b.endTime;
      });
      await tx.table("anchors").toCollection().modify((a: Record<string, unknown>) => {
        if (typeof a.durationMinutes !== "number") a.durationMinutes = fromRange(a.startTime, a.endTime);
        delete a.daysOfWeek;
        delete a.startTime;
        delete a.endTime;
      });
    });
    this.version(3).stores({
      days: "date",
      tasks: "id, date, kind, status, [date+kind]",
      blocks: "id, date, taskId",
      anchors: "id, active",
    }).upgrade(async (tx) => {
      const tasks = await tx.table("tasks").toArray() as Task[];
      const blocks = await tx.table("blocks").toArray() as Block[];
      const add: Block[] = [];
      for (const t of tasks) {
        if (t.kind === "parked") continue;
        if (blocks.some((b) => b.taskId === t.id || (b.date === t.date && b.title === t.title && !b.isAnchor))) continue;
        add.push({ id: t.id, date: t.date, durationMinutes: Math.max(5, t.estimatedMinutes || 30), title: t.title, layer: t.layer, isAnchor: false, taskId: t.id, completed: t.status === "done" });
      }
      if (add.length) await tx.table("blocks").bulkAdd(add);
    });
  }
}
export const db = new DayOSDB();
