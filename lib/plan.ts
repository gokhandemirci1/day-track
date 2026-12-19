import type { Block, Day, Kind, Layer, Task } from "./db";
export const LAYERS: Record<Layer, { label: string; cls: string }> = {
  deep_work: { label: "Derin Odak", cls: "text-mute" },
  coordination: { label: "Koordinasyon", cls: "text-mute" },
  recovery: { label: "Toparlanma", cls: "text-mute" },
};
export const KINDS: Record<Kind, string> = { mit: "MIT (ana teslimat)", core: "Orta görev", ops: "Operasyonel", parked: "Park" };
export const DEFAULT_DAY = { capacityMinutes: 360, bufferTargetPct: 25 };
export const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const fmt = (d: Date) => d.toLocaleDateString("sv-SE");
export const todayStr = () => fmt(new Date());
export function addDays(date: string, n: number) { const [y, m, d] = date.split("-").map(Number); return fmt(new Date(y, m - 1, d + n)); }
export function weekStart(date: string) { const [y, m, d] = date.split("-").map(Number); const dow = new Date(y, m - 1, d).getDay(); return addDays(date, -((dow + 6) % 7)); }
export const dur = (b: Pick<Block, "durationMinutes">) => Math.max(0, b.durationMinutes || 0);
export function plan(d: Pick<Day, "capacityMinutes" | "bufferTargetPct">, blocks: Block[]) {
  const planned = blocks.filter((b) => !b.isAnchor).reduce((s, b) => s + dur(b), 0);
  const cap = Math.max(1, d.capacityMinutes);
  const bufferPct = Math.round((1 - planned / cap) * 100);
  const state: "over" | "tight" | "ok" = planned > cap ? "over" : bufferPct < d.bufferTargetPct ? "tight" : "ok";
  return { planned, cap, bufferPct, state, usedPct: Math.min(100, (planned / cap) * 100) };
}
// Skor: MIT 50 + tampon korundu 20 + orta/operasyonel görev oranı 20 + tamamlanan blok oranı 10
export function calcScore(d: Day, tasks: Task[], blocks: Block[]) {
  const mit = tasks.find((t) => t.kind === "mit");
  const rest = tasks.filter((t) => t.kind === "core" || t.kind === "ops");
  const work = blocks.filter((b) => !b.isAnchor);
  const mitPts = mit?.status === "done" ? 50 : 0;
  const bufPts = work.length && plan(d, blocks).state === "ok" ? 20 : 0;
  const restPts = rest.length ? (rest.filter((t) => t.status === "done").length / rest.length) * 20 : 0;
  const blkPts = work.length ? (work.filter((b) => b.completed).length / work.length) * 10 : 0;
  return Math.round(mitPts + bufPts + restPts + blkPts);
}
