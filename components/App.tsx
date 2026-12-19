"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Anchor, type Block, type Day, type Kind, type Layer, type Status, type Task } from "@/lib/db";
import { KINDS, LAYERS, addDays, calcScore, dur, ensureDayCompat, plan, todayStr, uid, weekStart } from "@/lib/ui";
import { applyAnchor, exportJson, importJson, loadDemo, placeTask, resetAll } from "@/lib/actions";
import ErrorBoundary from "./ErrorBoundary";

type View = "today" | "week" | "settings";
const DOW = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const NEXT: Record<Status, Status> = { todo: "in_progress", in_progress: "done", done: "todo", rolled: "todo" };
const STATUS_TR: Record<Status, string> = { todo: "Bekliyor", in_progress: "Sürüyor", done: "Bitti", rolled: "Devredildi" };
const trDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
const DURS = [15, 30, 45, 60, 90];
const VIEWS: [View, string, string][] = [["today", "Bugün", "Bugün"], ["week", "Hafta", "Hafta"], ["settings", "Ayarlar", "Şablonlar ve Ayarlar"]];

export default function App() {
  const [date, setDate] = useState<string | null>(null);
  const [view, setView] = useState<View>("today");
  const [warn, setWarn] = useState("");
  useEffect(() => { setDate(todayStr()); }, []);
  useEffect(() => {
    if (!("indexedDB" in window)) { setWarn("Tarayıcın IndexedDB desteklemiyor; veriler kaydedilemez."); return; }
    db.open().catch(() => setWarn("Yerel veritabanı açılamadı (gizli sekme veya depolama engeli olabilir). Veriler kalıcı olmayabilir."));
    navigator.storage?.estimate?.().then((e) => { if (e.quota && e.usage && e.usage / e.quota > 0.8) setWarn("Tarayıcı depolama kotasının %80 inden fazlası dolu. Yedek al ve eski verileri temizle."); });
    navigator.storage?.persist?.();
  }, []);
  useEffect(() => {
    const keys: Record<string, string> = { n: "new-task", b: "new-block", p: "park-input" };
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      const id = keys[e.key.toLowerCase()];
      if (id) { setView("today"); setTimeout(() => document.getElementById(id)?.focus(), 30); e.preventDefault(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  if (!date) return null;
  return (
    <ErrorBoundary>
      <div className="flex min-h-screen flex-col">
        <div className="mx-auto w-full max-w-app flex-1 px-4 pb-28 pt-4 sm:px-6 sm:pb-8 sm:pt-8">
          <header className="sticky top-0 z-10 -mx-4 mb-5 border-b border-line bg-cream/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur sm:static sm:mx-0 sm:mb-8 sm:bg-transparent sm:px-0 sm:pb-5 sm:pt-0 sm:backdrop-blur-none">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="hidden text-[11px] uppercase tracking-[0.18em] text-mute sm:block">Gün planlayıcı</p>
                <h1 className="font-serif text-2xl font-normal sm:text-4xl">Day Track</h1>
              </div>
              <div className="flex items-center gap-2">
                <button className="btn min-w-12 px-3" aria-label="Önceki gün" onClick={() => setDate(addDays(date, -1))}>‹</button>
                <button className="btn px-3" onClick={() => setDate(todayStr())}>Bugün</button>
                <button className="btn min-w-12 px-3" aria-label="Sonraki gün" onClick={() => setDate(addDays(date, 1))}>›</button>
              </div>
            </div>
            <nav className="mt-4 hidden flex-wrap gap-x-5 gap-y-1 sm:flex" aria-label="Görünümler">
              {VIEWS.map(([v, , l]) => (
                <button key={v} className={`min-h-11 border-b text-xs uppercase tracking-[0.16em] ${view === v ? "border-fg text-fg" : "border-transparent text-mute hover:text-fg"}`} aria-current={view === v} onClick={() => setView(v)}>{l}</button>
              ))}
            </nav>
          </header>
          {warn && <p role="alert" className="mb-4 border border-rec p-3 text-sm text-rec">{warn}</p>}
          {view === "today" && <Today date={date} />}
          {view === "week" && <Week date={date} open={(d) => { setDate(d); setView("today"); }} />}
          {view === "settings" && <Settings date={date} />}
        </div>
        <footer className="mt-6 hidden border-t border-line px-4 py-8 text-sm text-mute sm:block sm:px-6">
          <div className="mx-auto max-w-app">
            <p className="font-serif text-xl text-fg">Day Track</p>
            <p className="mt-2 max-w-xl">Kısayollar: n yeni görev, b yeni blok, p park listesine at. Veriler yalnızca bu tarayıcıda saklanır.</p>
          </div>
        </footer>
        <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Görünümler">
          <div className="grid grid-cols-3">
            {VIEWS.map(([v, short]) => (
              <button key={v} className={`min-h-14 text-sm ${view === v ? "bg-wash font-medium text-fg" : "text-mute"}`} aria-current={view === v} onClick={() => setView(v)}>{short}</button>
            ))}
          </div>
        </nav>
      </div>
    </ErrorBoundary>
  );
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <h2 className="font-serif text-2xl font-normal leading-tight">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}
function LayerSel({ name, defaultValue = "deep_work" }: { name: string; defaultValue?: Layer }) {
  return (<select name={name} defaultValue={defaultValue} className="inp" aria-label="Bilişsel katman">{(Object.keys(LAYERS) as Layer[]).map((l) => <option key={l} value={l}>{LAYERS[l].label}</option>)}</select>);
}
function DurChips({ target }: { target: string }) {
  return (
    <div className="flex flex-wrap gap-1 sm:hidden">
      {DURS.map((m) => (
        <button key={m} type="button" className="chip" onClick={() => { const el = document.getElementById(target) as HTMLInputElement | null; if (el) el.value = String(m); }}>{m} dk</button>
      ))}
    </div>
  );
}
function Capacity({ day, blocks }: { day: Day; blocks: Block[] }) {
  const p = plan(day, blocks);
  const col = p.state === "over" ? "bg-bad" : p.state === "tight" ? "bg-rec" : "bg-deep";
  return (
    <div>
      <div className="relative h-2 overflow-hidden bg-wash" role="progressbar" aria-valuenow={Math.round(p.usedPct)} aria-valuemin={0} aria-valuemax={100} aria-label="Planlanan kapasite">
        <div className={`h-full ${col}`} style={{ width: `${p.usedPct}%` }} />
        <div className="absolute inset-y-0 right-0 border-l border-dashed border-fg/40" style={{ width: `${day.bufferTargetPct}%` }} title="Tampon bölgesi" />
      </div>
      <p className="mt-3 text-sm leading-relaxed">{p.planned} dk planlı / {p.cap} dk net kapasite. Tampon: <b>%{Math.max(0, p.bufferPct)}</b> (hedef %{day.bufferTargetPct})</p>
      {p.state === "over" && <p role="alert" className="mt-1 text-sm text-bad">Aşırı yüklenme: {p.planned - p.cap} dk fazla. Bir bloğu ertele veya sil.</p>}
      {p.state === "tight" && <p role="alert" className="mt-1 text-sm text-rec">Tampon hedefin altında. Beklenmedik işler için boşluk bırak.</p>}
    </div>
  );
}

function Today({ date }: { date: string }) {
  const day = useLiveQuery(() => db.days.get(date), [date]);
  const tasks = useLiveQuery(() => db.tasks.where("date").equals(date).sortBy("order"), [date]) ?? [];
  const blocks = useLiveQuery(() => db.blocks.where("date").equals(date).toArray(), [date]) ?? [];
  const anchors = useLiveQuery(() => db.anchors.toArray(), []) ?? [];
  const parked = useLiveQuery(() => db.tasks.where("kind").equals("parked").filter((t) => t.status !== "done").toArray(), []) ?? [];
  const [err, setErr] = useState("");
  useEffect(() => { ensureDayCompat(date); setErr(""); }, [date]);
  if (!day) return <p className="text-mute">Yükleniyor…</p>;
  const tomorrow = addDays(date, 1);
  const real = tasks.filter((t) => t.kind !== "parked");

  async function addTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    const title = String(f.get("title")).trim(), kind = f.get("kind") as Kind;
    if (!title) return setErr("Başlık boş olamaz. Bitmişlik tanımını yaz, örneğin: Sunum PDF olarak paylaşıldı.");
    if (kind === "mit" && real.some((t) => t.kind === "mit")) return setErr("Günde yalnızca 1 MIT olabilir.");
    if (kind === "core" && real.filter((t) => t.kind === "core").length >= 3) return setErr("En fazla 3 orta ölçekli görev eklenebilir.");
    await placeTask(date, title, f.get("layer") as Layer, Math.max(5, Number(f.get("min")) || 30), kind);
    setErr(""); form.reset();
  }
  async function addBlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    const title = String(f.get("title")).trim(), mins = Number(f.get("min"));
    if (!title) return setErr("Blok için başlık gerekli.");
    if (!(mins >= 5)) return setErr("Blok süresi en az 5 dk olmalı.");
    await db.blocks.add({ id: uid(), date, durationMinutes: Math.round(mins), title, layer: f.get("layer") as Layer, isAnchor: false, completed: false });
    setErr(""); form.reset();
  }
  async function addAnchorBlock(a: Anchor) {
    if (!a.active) return setErr("Bu şablon pasif. Ayarlardan aktifleştir.");
    const ok = await applyAnchor(date, a);
    if (!ok) return setErr("Bu çapa bugünün iş bloklarında zaten var.");
    setErr("");
  }
  async function park(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, title = String(new FormData(form).get("t")).trim();
    if (!title) return;
    await db.tasks.add({ id: uid(), date, title, kind: "parked", layer: "coordination", estimatedMinutes: 15, status: "todo", order: Date.now() });
    form.reset();
  }
  async function delTask(t: Task) {
    await db.tasks.delete(t.id);
    if (t.kind === "mit") await db.days.update(date, { mitTaskId: undefined });
  }
  async function toMit(t: Task) {
    if (real.some((x) => x.kind === "mit")) return setErr("Bugünün MIT slotu dolu.");
    await db.tasks.update(t.id, { date, kind: "mit" }); await db.days.update(date, { mitTaskId: t.id });
  }
  async function postpone(b: Block) { await db.blocks.add({ ...b, id: uid(), date: tomorrow, completed: false }); await db.blocks.delete(b.id); }
  async function setDay(patch: Partial<Day>) { await db.days.update(date, { ...patch, updatedAt: Date.now() }); }

  const groups: [Kind, string][] = [["mit", "MIT: günün ana teslimatı"], ["core", "Orta ölçekli görevler (en fazla 3)"], ["ops", "Operasyonel işler"]];
  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr] lg:gap-6">
      <div className="order-1 space-y-4">
        <Section title={trDate(date)} right={day.score !== undefined ? <span className="text-sm text-fg">Skor: {day.score}/100</span> : null}>
          <Capacity day={day} blocks={blocks} />
          <details className="mt-4 sm:hidden">
            <summary className="min-h-12 cursor-pointer py-3 text-sm text-mute">Kapasite ayarları</summary>
            <div className="grid gap-3 text-sm">
              <label className="flex flex-col gap-1">Net kapasite (dk)
                <input type="number" inputMode="numeric" min={60} step={15} className="inp" value={day.capacityMinutes} onChange={(e) => setDay({ capacityMinutes: Math.max(60, Number(e.target.value) || 60) })} /></label>
              <label className="flex flex-col gap-1">Tampon hedefi (%)
                <input type="number" inputMode="numeric" min={20} max={30} className="inp" value={day.bufferTargetPct} onChange={(e) => setDay({ bufferTargetPct: Math.min(30, Math.max(20, Number(e.target.value) || 25)) })} /></label>
            </div>
          </details>
          <div className="mt-4 hidden gap-3 text-sm sm:grid sm:grid-cols-2">
            <label className="flex items-center gap-2">Net kapasite (dk)
              <input type="number" min={60} step={15} className="inp w-24" value={day.capacityMinutes} onChange={(e) => setDay({ capacityMinutes: Math.max(60, Number(e.target.value) || 60) })} /></label>
            <label className="flex items-center gap-2">Tampon hedefi (%)
              <input type="number" min={20} max={30} className="inp w-20" value={day.bufferTargetPct} onChange={(e) => setDay({ bufferTargetPct: Math.min(30, Math.max(20, Number(e.target.value) || 25)) })} /></label>
          </div>
        </Section>
        {real.length === 0 && blocks.length === 0 && (
          <div className="card text-sm">
            <p className="mb-3 leading-relaxed">Bu gün boş. Önce MIT belirle, ya da örnek bir günle uygulamayı keşfet.</p>
            <button className="btn-p w-full sm:w-auto" onClick={() => loadDemo(date)}>Örnek günü yükle</button>
          </div>
        )}
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
        <Section title="Görevler">
          <form onSubmit={addTask} className="mb-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <input id="new-task" name="title" className="inp sm:min-w-48 sm:flex-1" placeholder="Ne bitmiş olacak?" aria-label="Görev başlığı" enterKeyHint="done" />
            <div className="grid grid-cols-2 gap-2 sm:contents">
              <select name="kind" className="inp" aria-label="Tür" defaultValue="core">{(["mit", "core", "ops"] as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}</select>
              <LayerSel name="layer" />
            </div>
            <div className="flex gap-2 sm:contents">
              <input id="task-min" name="min" type="number" inputMode="numeric" min={5} step={5} defaultValue={30} className="inp w-24" aria-label="Tahmini dakika" />
              <button className="btn-p flex-1 sm:flex-none">Ekle</button>
            </div>
            <DurChips target="task-min" />
          </form>
          {groups.map(([k, label]) => {
            const list = real.filter((t) => t.kind === k);
            return (
              <div key={k} className="mb-4">
                <h3 className="mb-1 text-[11px] uppercase tracking-[0.16em] text-mute">{label}</h3>
                {list.length === 0 ? <p className="text-sm text-mute">Henüz yok.</p> : (
                  <ul>{list.map((t) => (
                    <li key={t.id} className="row">
                      <div className="flex items-start gap-2">
                        <button className="btn shrink-0 px-2 text-xs" onClick={() => db.tasks.update(t.id, { status: NEXT[t.status] })} aria-label={`Durum: ${STATUS_TR[t.status]}. Değiştir`}>{STATUS_TR[t.status]}</button>
                        <span className={`min-w-0 flex-1 break-words pt-2 ${t.status === "done" ? "text-mute line-through" : ""}`}>{t.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:contents">
                        <span className={`text-xs ${LAYERS[t.layer].cls}`}>{LAYERS[t.layer].label}</span>
                        <span className="text-xs text-mute">{t.estimatedMinutes} dk</span>
                        <button className="btn ml-auto px-2 text-xs sm:ml-0" aria-label="Görevi sil" onClick={() => delTask(t)}>Sil</button>
                      </div>
                    </li>))}</ul>)}
              </div>);
          })}
        </Section>
      </div>
      <div className="order-2 space-y-4">
        <Section title="İş blokları">
          <form onSubmit={addBlock} className="mb-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <input id="new-block" name="title" className="inp sm:min-w-40 sm:flex-1" placeholder="İş adı" aria-label="Blok başlığı" enterKeyHint="done" />
            <LayerSel name="layer" />
            <div className="flex gap-2 sm:contents">
              <input id="block-min" name="min" type="number" inputMode="numeric" min={5} step={5} defaultValue={30} className="inp w-24" aria-label="Süre (dk)" />
              <button className="btn-p flex-1 sm:flex-none">Ekle</button>
            </div>
            <DurChips target="block-min" />
          </form>
          <div className="mb-5">
            <h3 className="mb-2 text-[11px] uppercase tracking-[0.16em] text-mute">Şablonlardan çapa ekle</h3>
            {anchors.length === 0 ? <p className="text-sm text-mute">Şablon yok. Ayarlar’dan çapa şablonu ekle, sonra buradan seç.</p> : (
              <ul className="space-y-2">{anchors.map((a) => {
                const added = blocks.some((b) => b.isAnchor && b.title === a.title);
                return (
                  <li key={a.id}>
                    <button type="button" className={`flex min-h-12 w-full items-center justify-between gap-3 border px-3 py-2 text-left text-sm ${added ? "border-line bg-wash text-mute" : "border-line hover:bg-wash"}`} disabled={added || !a.active} onClick={() => addAnchorBlock(a)}>
                      <span className="min-w-0 break-words">{a.title}<span className="text-mute">, {a.durationMinutes} dk</span>{!a.active ? " · pasif" : ""}</span>
                      <span className="shrink-0 text-xs">{added ? "Eklendi" : "Ekle"}</span>
                    </button>
                  </li>);
              })}</ul>)}
          </div>
          {blocks.length === 0 ? <p className="text-sm text-mute">Blok yok. İş ekle veya şablon listesinden çapa seç.</p> : (
            <ul>{blocks.map((b) => (
              <li key={b.id} className={`row ${b.isAnchor ? "border-dashed" : ""}`}>
                <div className="flex items-start gap-2">
                  <label className="flex min-h-11 items-center">
                    <input type="checkbox" checked={b.completed} aria-label="Tamamlandı" onChange={(e) => db.blocks.update(b.id, { completed: e.target.checked })} />
                  </label>
                  <span className={`min-w-0 flex-1 break-words pt-2 ${b.completed ? "text-mute line-through" : ""}`}>{b.title}{b.isAnchor ? " (çapa)" : ""}{dur(b) === 0 ? " – süre geçersiz" : ""}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:contents">
                  <input type="number" min={5} step={5} className="inp w-24 py-1" value={b.durationMinutes} aria-label="Süre (dk)" onChange={(e) => { const n = Number(e.target.value); if (n >= 5) db.blocks.update(b.id, { durationMinutes: Math.round(n) }); }} />
                  <span className="text-xs text-mute">dk</span>
                  <span className={`text-xs ${LAYERS[b.layer].cls}`}>{LAYERS[b.layer].label}</span>
                  {!b.isAnchor && <button className="btn px-2 text-xs" onClick={() => postpone(b)}>Ertele</button>}
                  <button className="btn px-2 text-xs" aria-label="Bloğu sil" onClick={() => db.blocks.delete(b.id)}>Sil</button>
                </div>
              </li>))}</ul>)}
          <p className="mt-3 text-xs leading-relaxed text-mute">Şablondan eklenen çapalar iş bloklarında görünür ve net kapasiteye dahil edilmez.</p>
        </Section>
        <Section title="Park listesi">
          <form onSubmit={park} className="mb-4 flex flex-col gap-2 sm:flex-row">
            <input id="park-input" name="t" className="inp sm:flex-1" placeholder="Aklına gelen yan iş" aria-label="Park edilecek iş" enterKeyHint="done" />
            <button className="btn-p w-full sm:w-auto">Park et</button>
          </form>
          {parked.length === 0 ? <p className="text-sm text-mute">Park listesi boş. Odak sırasında aklına gelenleri buraya at.</p> : (
            <ul>{parked.map((t) => (
              <li key={t.id} className="row">
                <span className="min-w-0 flex-1 break-words">{t.title}</span>
                <div className="flex flex-wrap gap-2 sm:contents">
                  <button className="btn px-2 text-xs" onClick={() => db.tasks.update(t.id, { date: tomorrow, kind: "ops" })}>Yarına</button>
                  <button className="btn px-2 text-xs" onClick={() => toMit(t)}>MIT yap</button>
                  <button className="btn px-2 text-xs" aria-label="Sil" onClick={() => db.tasks.delete(t.id)}>Sil</button>
                </div>
              </li>))}</ul>)}
        </Section>
      </div>
      <div className="order-3 lg:col-start-1">
        <Shutdown day={day} tasks={real} blocks={blocks} date={date} />
      </div>
    </div>
  );
}

function Shutdown({ day, tasks, blocks, date }: { day: Day; tasks: Task[]; blocks: Block[]; date: string }) {
  const [note, setNote] = useState(day.shutdownNote ?? "");
  const [msg, setMsg] = useState("");
  const score = calcScore(day, tasks, blocks);
  async function close(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), next = addDays(date, 1);
    const tops = ["t1", "t2", "t3"].map((k) => String(f.get(k)).trim()).filter(Boolean);
    for (const [i, title] of tops.entries()) await placeTask(next, title, "deep_work", 45, i === 0 ? "mit" : "core");
    let rolled = 0;
    if (f.get("roll")) {
      for (const t of tasks.filter((x) => x.status === "todo" || x.status === "in_progress")) {
        await db.tasks.update(t.id, { status: "rolled" });
        await placeTask(next, t.title, t.layer, t.estimatedMinutes, t.kind === "ops" ? "ops" : "core"); rolled++;
      }
    }
    await db.days.update(date, { shutdownNote: note, score, updatedAt: Date.now() });
    setMsg(`Gün kapandı. Skor ${score}/100. Yarına ${tops.length} ilk iş${rolled ? ` ve ${rolled} devredilen görev` : ""} aktarıldı.`);
    form.reset();
  }
  const mit = tasks.find((t) => t.kind === "mit");
  return (
    <Section title="Kapanış ritüeli" right={<span className="text-sm text-mute">Anlık skor: {score}/100</span>}>
      <ul className="mb-4 space-y-1 text-sm text-mute">
        <li>{mit ? (mit.status === "done" ? "MIT tamamlandı (+50)" : "MIT henüz bitmedi") : "Bugün için MIT belirlenmedi"}</li>
        <li>{plan(day, blocks).state === "ok" ? "Tampon korundu (+20)" : "Tampon korunamadı"}</li>
      </ul>
      <form onSubmit={close} className="space-y-2">
        <textarea className="inp w-full" rows={3} placeholder="Bugünden kısa not" aria-label="Kapanış notu" value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="pt-1 text-sm">Yarının ilk 3 işi</p>
        {[1, 2, 3].map((i) => <input key={i} name={`t${i}`} className="inp w-full" placeholder={i === 1 ? "1. iş (yarının MIT adayı)" : `${i}. iş`} aria-label={`Yarının ${i}. işi`} />)}
        <label className="flex min-h-12 items-center gap-2 text-sm"><input type="checkbox" name="roll" /> Bitmeyen görevleri yarına devret</label>
        <button className="btn-p w-full sm:w-auto">Günü kapat ve yarına aktar</button>
        {msg && <p role="status" className="text-sm text-fg">{msg}</p>}
      </form>
    </Section>
  );
}

function Week({ date, open }: { date: string; open: (d: string) => void }) {
  const start = weekStart(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const blocks = useLiveQuery(() => db.blocks.where("date").between(days[0], days[6], true, true).toArray(), [start]) ?? [];
  const rows = useLiveQuery(() => db.days.where("date").between(days[0], days[6], true, true).toArray(), [start]) ?? [];
  let tp = 0, tc = 0;
  return (
    <Section title="Haftalık kapasite">
      <ul>{days.map((d) => {
        const row = rows.find((r) => r.date === d);
        const p = plan(row ?? { capacityMinutes: 360, bufferTargetPct: 25 }, blocks.filter((b) => b.date === d));
        tp += p.planned; tc += p.cap;
        const col = p.state === "over" ? "bg-bad" : p.state === "tight" ? "bg-rec" : "bg-deep";
        return (
          <li key={d} className="border-b border-line">
            <button className="flex w-full flex-col gap-2 py-3 text-left hover:bg-wash sm:flex-row sm:items-center sm:gap-3 sm:px-1" onClick={() => open(d)}>
              <span className="text-sm sm:w-28">{DOW[new Date(d + "T00:00:00").getDay()]} {d.slice(8)}.{d.slice(5, 7)}</span>
              <span className="h-2 flex-1 overflow-hidden bg-wash"><span className={`block h-full ${col}`} style={{ width: `${p.usedPct}%` }} /></span>
              <span className="text-xs text-mute sm:w-44 sm:text-right">{p.planned}/{p.cap} dk, tampon %{Math.max(0, p.bufferPct)}{row?.score !== undefined ? `, skor ${row.score}` : ""}</span>
            </button>
          </li>);
      })}</ul>
      <p className="mt-4 text-sm">Hafta toplamı: {tp} dk planlı / {tc} dk kapasite ({Math.round((tp / Math.max(1, tc)) * 100)}%)</p>
    </Section>
  );
}

function Settings({ date }: { date: string }) {
  const anchors = useLiveQuery(() => db.anchors.toArray(), []) ?? [];
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  async function addAnchor(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    const title = String(f.get("title")).trim(), mins = Number(f.get("dur"));
    if (!title || !(mins >= 5)) return setErr("Başlık ve en az 5 dk süre gerekli.");
    await db.anchors.add({ id: uid(), title, durationMinutes: Math.round(mins), layer: f.get("layer") as Layer, active: true });
    setErr(""); form.reset();
  }
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    if (!window.confirm("Mevcut tüm veri yedekteki veriyle değiştirilecek. Devam edilsin mi?")) return;
    try { await importJson(await file.text()); setErr(""); setMsg("Yedek geri yüklendi."); } catch (x) { setMsg(""); setErr((x as Error).message); }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
      <Section title="Sabit çapa şablonları">
        <form onSubmit={addAnchor} className="mb-5 flex flex-col gap-2">
          <input name="title" className="inp w-full" placeholder="Örn. Antrenman" aria-label="Çapa başlığı" />
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <label className="flex min-h-12 items-center gap-2 text-sm">Süre <input id="anchor-min" name="dur" type="number" inputMode="numeric" min={5} step={5} defaultValue={30} className="inp w-24" aria-label="Süre (dk)" /> dk</label>
            <LayerSel name="layer" defaultValue="recovery" />
            <DurChips target="anchor-min" />
          </div>
          <button className="btn-p w-full sm:w-auto">Çapa ekle</button>
        </form>
        {err && <p role="alert" className="mb-3 text-sm text-bad">{err}</p>}
        {anchors.length === 0 ? <p className="text-sm text-mute">Çapa yok. Uyku, öğün, antrenman gibi sabit blokları tanımla.</p> : (
          <ul>{anchors.map((a) => (
            <li key={a.id} className="row">
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={a.active} aria-label="Aktif" onChange={(e) => db.anchors.update(a.id, { active: e.target.checked })} />
                <span className="min-w-0 break-words">{a.title}, {a.durationMinutes} dk</span>
              </label>
              <button className="btn px-2 text-xs sm:ml-auto" onClick={() => db.anchors.delete(a.id)}>Sil</button>
            </li>))}</ul>)}
      </Section>
      <Section title="Veri yönetimi">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button className="btn-p w-full sm:w-auto" onClick={() => exportJson()}>JSON yedeği indir</button>
          <label className="btn w-full cursor-pointer sm:w-auto">JSON yedeği yükle<input type="file" accept="application/json,.json" className="sr-only" onChange={onFile} /></label>
          <button className="btn w-full sm:w-auto" onClick={async () => { await loadDemo(date); setMsg("Örnek gün yüklendi."); }}>Örnek günü yükle</button>
          <button className="btn w-full border-bad text-bad sm:w-auto" onClick={async () => { if (window.confirm("Tüm yerel veri silinecek. Emin misin?")) { await resetAll(); setMsg("Tüm veri sıfırlandı."); } }}>Her şeyi sıfırla</button>
        </div>
        {err && <p role="alert" className="mt-3 text-sm text-bad">{err}</p>}
        {msg && <p role="status" className="mt-3 text-sm text-fg">{msg}</p>}
        <p className="mt-4 text-xs leading-relaxed text-mute">Veriler yalnızca bu tarayıcıda durur. Cihaz değiştirirken yedek al ve diğer cihazda yükle.</p>
      </Section>
    </div>
  );
}
