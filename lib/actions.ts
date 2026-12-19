import { db, type Anchor, type Block, type Day, type Kind, type Layer, type Task } from "./db";
import { DEFAULT_DAY, uid } from "./plan";
export const SCHEMA_VERSION = 3;
export async function ensureDay(date: string) {
  if (!(await db.days.get(date))) await db.days.put({ ...DEFAULT_DAY, date, updatedAt: Date.now() });
}
/** Hedef güne kurallara uyarak görev yerleştirir: tek MIT, en fazla 3 orta görev, kalan operasyonel. */
export async function placeTask(date: string, title: string, layer: Layer, mins: number, want: Kind) {
  await ensureDay(date);
  const same = await db.tasks.where("date").equals(date).toArray();
  let kind: Kind = "ops";
  if (want === "mit" && !same.some((t) => t.kind === "mit")) kind = "mit";
  else if (want !== "ops" && same.filter((t) => t.kind === "core").length < 3) kind = "core";
  const t: Task = { id: uid(), date, title, kind, layer, estimatedMinutes: mins, status: "todo", order: Date.now() };
  await db.tasks.add(t);
  if (kind === "mit") await db.days.update(date, { mitTaskId: t.id, updatedAt: Date.now() });
  return t;
}
export async function addWork(date: string, title: string, layer: Layer, mins: number, completed = true) {
  await ensureDay(date);
  const b: Block = { id: uid(), date, durationMinutes: Math.max(5, Math.round(mins)), title, layer, isAnchor: false, completed };
  await db.blocks.add(b);
  return b;
}
export async function applyAnchor(date: string, anchor: Anchor) {
  await ensureDay(date);
  const have = await db.blocks.where("date").equals(date).toArray();
  if (have.some((b) => b.isAnchor && b.title === anchor.title)) return false;
  await db.blocks.add({ id: uid(), date, durationMinutes: anchor.durationMinutes, title: anchor.title, layer: anchor.layer, isAnchor: true, completed: true });
  return true;
}
export async function applyAnchors(date: string) {
  await ensureDay(date);
  const list = await db.anchors.filter((a) => a.active).toArray();
  let n = 0;
  for (const a of list) if (await applyAnchor(date, a)) n++;
  return n;
}
export async function exportJson() {
  const [days, tasks, blocks, anchors] = await Promise.all([db.days.toArray(), db.tasks.toArray(), db.blocks.toArray(), db.anchors.toArray()]);
  const data = { app: "day-track", schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), days, tasks, blocks, anchors };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = `day-track-yedek-${new Date().toLocaleDateString("sv-SE")}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type R = Record<string, unknown>;
const D = /^\d{4}-\d{2}-\d{2}$/, T = /^([01]\d|2[0-3]):[0-5]\d$/;
const str = (v: unknown): v is string => typeof v === "string";
const num = (v: unknown) => typeof v === "number" && isFinite(v);
const one = (v: unknown, a: string[]) => str(v) && a.includes(v);
const LY = ["deep_work", "coordination", "recovery"];
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const rangeMins = (start: unknown, end: unknown) => (str(start) && T.test(start) && str(end) && T.test(end) ? Math.max(5, toMin(end) - toMin(start)) : 0);
const durationOf = (r: R) => (num(r.durationMinutes) && (r.durationMinutes as number) > 0 ? Math.round(r.durationMinutes as number) : rangeMins(r.startTime, r.endTime));
const CHECKS: Record<string, (r: R) => boolean> = {
  days: (r) => str(r.date) && D.test(r.date) && num(r.capacityMinutes) && num(r.bufferTargetPct) && num(r.updatedAt),
  tasks: (r) => str(r.id) && str(r.date) && D.test(r.date) && str(r.title) && one(r.kind, ["mit", "core", "ops", "parked"]) && one(r.layer, LY) && num(r.estimatedMinutes) && one(r.status, ["todo", "in_progress", "done", "rolled"]) && num(r.order),
  blocks: (r) => str(r.id) && str(r.date) && D.test(r.date) && durationOf(r) > 0 && str(r.title) && one(r.layer, LY) && typeof r.isAnchor === "boolean" && typeof r.completed === "boolean",
  anchors: (r) => str(r.id) && str(r.title) && durationOf(r) > 0 && one(r.layer, LY) && typeof r.active === "boolean",
};
function normalizeBlock(r: R): Block {
  return { id: r.id as string, date: r.date as string, durationMinutes: durationOf(r), title: r.title as string, layer: r.layer as Layer, isAnchor: r.isAnchor as boolean, taskId: str(r.taskId) ? r.taskId : undefined, completed: r.completed as boolean };
}
function normalizeAnchor(r: R): Anchor {
  return { id: r.id as string, title: r.title as string, durationMinutes: durationOf(r), layer: r.layer as Layer, active: r.active as boolean };
}
export async function importJson(text: string) {
  let j: R;
  try { j = JSON.parse(text) as R; } catch { throw new Error("Dosya geçerli bir JSON değil."); }
  if (!j || (j.app !== "day-track" && j.app !== "day-os")) throw new Error("Bu dosya Day Track yedeği değil.");
  if (![1, 2, SCHEMA_VERSION].includes(Number(j.schemaVersion))) throw new Error(`Desteklenmeyen şema sürümü: ${String(j.schemaVersion)} (beklenen ${SCHEMA_VERSION}).`);
  for (const k of Object.keys(CHECKS)) {
    const list = j[k];
    if (!Array.isArray(list)) throw new Error(`"${k}" listesi eksik.`);
    const i = list.findIndex((r) => !r || typeof r !== "object" || !CHECKS[k](r as R));
    if (i >= 0) throw new Error(`"${k}" listesinde ${i + 1}. kayıt bozuk. İçe aktarma iptal edildi, mevcut veri korundu.`);
  }
  const blocks = (j.blocks as R[]).map(normalizeBlock);
  const anchors = (j.anchors as R[]).map(normalizeAnchor);
  const tasks = j.tasks as Task[];
  for (const t of tasks) {
    if (t.kind === "parked") continue;
    if (blocks.some((b) => b.taskId === t.id || (b.date === t.date && b.title === t.title && !b.isAnchor))) continue;
    blocks.push({ id: t.id, date: t.date, durationMinutes: Math.max(5, t.estimatedMinutes || 30), title: t.title, layer: t.layer, isAnchor: false, taskId: t.id, completed: t.status === "done" });
  }
  await db.transaction("rw", db.days, db.tasks, db.blocks, db.anchors, async () => {
    await Promise.all([db.days.clear(), db.tasks.clear(), db.blocks.clear(), db.anchors.clear()]);
    await db.days.bulkAdd(j.days as Day[]); await db.tasks.bulkAdd(tasks);
    await db.blocks.bulkAdd(blocks); await db.anchors.bulkAdd(anchors);
  });
}
export async function resetAll() {
  await db.transaction("rw", db.days, db.tasks, db.blocks, db.anchors, () => Promise.all([db.days.clear(), db.tasks.clear(), db.blocks.clear(), db.anchors.clear()]));
}
export async function loadDemo(date: string) {
  if ((await db.anchors.count()) === 0) {
    const mk = (title: string, durationMinutes: number, layer: Layer): Anchor => ({ id: uid(), title, durationMinutes, layer, active: true });
    await db.anchors.bulkAdd([mk("Sabah rutini", 60, "recovery"), mk("Ekip toplantısı", 30, "coordination"), mk("Öğle yemeği", 45, "recovery"), mk("Antrenman", 60, "recovery"), mk("Duş", 30, "recovery")]);
  }
  await ensureDay(date);
  await db.days.update(date, { capacityMinutes: 360, bufferTargetPct: 25 });
  const b = (durationMinutes: number, title: string, layer: Layer): Block => ({ id: uid(), date, durationMinutes, title, layer, isAnchor: false, completed: true });
  await db.blocks.bulkAdd([b(90, "Teklif dosyası müşteriye gönderildi", "deep_work"), b(45, "Haftalık rapor taslağı hazır", "coordination"), b(90, "Mimari kararlar belgesi güncellendi", "deep_work"), b(30, "Fatura ve e-postalar işlendi", "coordination")]);
}
