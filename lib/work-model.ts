// 업무노트 데이터 모델과 순수 로직 (UI 없음).
// 기존 저장 구조(projects / memos / summaries)는 그대로 두고 신규 필드는 모두 선택값으로 추가한다.

export type Project = { id: string; name: string; createdAt: string; color?: string; order?: number; status?: 'active' | 'closed'; closedAt?: string };
export const isClosed = (p: Project | undefined | null) => p?.status === 'closed';
export const activeProjects = (projects: Project[]) => projects.filter((p) => !isClosed(p));
/** 선택 목록용: 진행 중 프로젝트 + 현재 선택된 프로젝트(종료됐어도 값이 사라지지 않게). */
export const selectableProjects = (projects: Project[], currentId?: string | null) => projects.filter((p) => !isClosed(p) || p.id === currentId);
export const firstActiveId = (projects: Project[]) => (projects.find((p) => !isClosed(p)) ?? projects[0])?.id ?? '';

/* ───────── 프로젝트 색상·순서 ───────── */
export const PROJECT_COLORS = ['#2563eb', '#0d9488', '#c2410c', '#7c3aed', '#be185d', '#4d7c0f', '#0369a1', '#b45309', '#6d28d9', '#047857', '#b91c1c', '#475569'];
const hashId = (id: string) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h; };
/** 저장된 색이 없으면 프로젝트 id로 고정 색을 정한다(순서가 바뀌어도 변하지 않음). */
export const projectColor = (p: Project | undefined | null) => p?.color ?? PROJECT_COLORS[hashId(p?.id ?? '') % PROJECT_COLORS.length];
export const projectColorOf = (projects: Project[], id: string) => id ? projectColor(projects.find((p) => p.id === id)) : '#64748b';
/** 새 프로젝트: 아직 쓰이지 않은 색 중 첫 번째(모두 쓰였으면 가장 적게 쓰인 색). */
export const pickNewColor = (projects: Project[]) => {
  const used = new Map<string, number>(); projects.forEach((p) => used.set(projectColor(p), (used.get(projectColor(p)) ?? 0) + 1));
  return [...PROJECT_COLORS].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0];
};
/** order 값 기준 정렬(없으면 기존 배열 순서 유지). */
export const sortProjects = (projects: Project[]): Project[] => projects.map((p, i) => ({ p, k: p.order ?? i, i })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.p);
export const orderProjects = (projects: Project[], ids: string[]): Project[] => {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const seq = [...ids.filter((id) => byId.has(id)), ...projects.map((p) => p.id).filter((id) => !ids.includes(id))];
  return seq.map((id, i) => ({ ...byId.get(id)!, order: i }));
};

export const STATUSES = ['미착수', '진행중', '회신대기', '검수필요', '완료'] as const;
export type TaskStatus = (typeof STATUSES)[number];

export type TaskEvent = { at: string; kind: 'created' | 'status' | 'check' | 'done' | 'undone' | 'star'; status?: TaskStatus; note?: string };

/** 업무 하나에 이어 붙이는 진행 기록(협의·확인·정책 확정 등). 등록 순서대로 쌓인다. */
export type ProgressNote = { id: string; text: string; at: string; updatedAt?: string };

/** 기존 TodoItem·신규 Task가 공통으로 가지는 선택 필드. 값이 없어도 정상 동작해야 한다. */
export type TaskMeta = {
  status?: TaskStatus;
  prevStatus?: TaskStatus;
  owner?: string;
  collaborators?: string;
  requestedAt?: string;
  dueDate?: string;
  nextCheckDate?: string;
  lastCheckedAt?: string;
  followUp?: string;
  statusChangedAt?: string;
  completedAt?: string;
  events?: TaskEvent[];
  needsReview?: boolean;
  sourceMemoIds?: string[];
  starred?: boolean;
  /** 목록 내 사용자가 정한 순서(작을수록 위). 없으면 최신 등록순으로 맨 위에 둔다. */
  sortKey?: number;
  /** 업무 등록 때 하나로 합쳐진 원본 메모 줄들. 같은 줄의 중복 등록을 막는 데 쓴다. */
  sourceLines?: string[];
  /** 진행 기록. 없으면 빈 것으로 본다(기존 데이터 호환). */
  notes?: ProgressNote[];
};

export type TodoItem = { id: string; text: string; completed: boolean } & TaskMeta;
export type Task = TaskMeta & { id: string; projectId: string; title: string; completed: boolean; createdAt: string; updatedAt: string };

export type DailySummary = { id: string; projectId: string; date: string; rawText: string; currentStatus: string; decisions: string[]; progress: TodoItem[]; nextActions: TodoItem[]; note: string; createdAt: string; updatedAt: string };

export type MemoOrganize = 'unorganized' | 'analyzing' | 'pending' | 'done' | 'failed';
export type Suggestion = { title: string; project?: string | null; status: TaskStatus; owner?: string; collaborators?: string; dueDate?: string; nextCheckDate?: string; needsReview?: boolean; evidence?: string };
export type MemoAnalysis = { hash: string; at: string; source: 'ai' | 'manual'; suggestions: Suggestion[] };
export type Memo = {
  id: string; projectId: string; content: string; createdAt: string; updatedAt: string;
  organize?: MemoOrganize; analysisStartedAt?: string; analysisError?: string; analysis?: MemoAnalysis;
  organizedAt?: string; reference?: boolean; taskIds?: string[];
};

export type AppData = { projects: Project[]; memos: Memo[]; summaries: DailySummary[]; tasks: Task[] };

export type TaskRef = { kind: 'legacy'; summaryId: string; todoId: string } | { kind: 'task'; id: string };
export type TaskView = TaskMeta & {
  key: string; ref: TaskRef; projectId: string; projectName: string; title: string; completed: boolean;
  status: TaskStatus; createdDate: string; createdAt: string; editable: boolean;
};

export const UNASSIGNED = '';
export const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/* ───────── 날짜 ───────── */
/** 날짜 기준은 항상 한국 시간(KST). 기기의 시간대 설정과 관계없이 같은 날짜로 계산한다. */
const kstFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const kstParts = (date: Date) => { const o: Record<string, string> = {}; kstFmt.formatToParts(date).forEach((p) => { o[p.type] = p.value; }); return o; };
export const dateKey = (value: string | Date) => {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  const p = kstParts(date);
  return `${p.year}-${p.month}-${p.day}`;
};
export const todayKey = () => dateKey(new Date());
export const addDays = (date: string, days: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
export const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000);
export const isDateString = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
export const shortDate = (date: string) => { const [, month, day] = date.split('-'); return `${Number(month)}/${Number(day)}`; };

/* ───────── 정규화 / 병합 ───────── */
export const validAppData = (value: unknown): value is Omit<AppData, 'tasks'> & { tasks?: Task[] } => {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<AppData>;
  return Array.isArray(c.projects) && Array.isArray(c.memos) && Array.isArray(c.summaries) && (c.tasks === undefined || Array.isArray(c.tasks));
};
export const normalizeData = (value: Omit<AppData, 'tasks'> & { tasks?: Task[] }): AppData => ({ ...value, projects: sortProjects(value.projects), tasks: value.tasks ?? [] });

const mergeById = <T extends { id: string }>(local: T[], remote: T[], updatedAt?: (item: T) => string) => {
  const merged = new Map(local.map((item) => [item.id, item]));
  remote.forEach((item) => {
    const current = merged.get(item.id);
    if (!current || !updatedAt || updatedAt(item) >= updatedAt(current)) merged.set(item.id, item);
  });
  return [...merged.values()];
};
/** 두 기기에서 같은 업무에 진행 기록을 적었을 때 한쪽이 사라지지 않게 합친다.
 *  이긴 쪽에 없는 기록은 (이긴 쪽이 마지막으로 저장한 뒤에 쓴 것일 때만) 살린다. 그 전 기록이 없다면 이긴 쪽에서 지운 것이다. */
const mergeNotes = (win: Task, a?: Task, b?: Task): Task => {
  const other = win === a ? b : a;
  if (!other?.notes?.length) return win;
  const have = new Set((win.notes ?? []).map((n) => n.id));
  const extra = other.notes.filter((n) => !have.has(n.id));
  if (!extra.length) return win;
  return { ...win, notes: [...(win.notes ?? []), ...extra].sort((x, y) => x.at.localeCompare(y.at)) };
};
export const mergeAppData = (local: AppData, remote: AppData): AppData => ({
  projects: sortProjects(mergeById(local.projects, remote.projects)),
  memos: mergeById(local.memos, remote.memos, (item) => item.updatedAt),
  summaries: mergeById(local.summaries, remote.summaries, (item) => item.updatedAt),
  tasks: mergeById(local.tasks, remote.tasks, (item) => item.updatedAt).map((t) => mergeNotes(t, local.tasks.find((x) => x.id === t.id), remote.tasks.find((x) => x.id === t.id))),
});

/* ───────── 메모 상태 ───────── */
export const ANALYZING_STALE_MS = 120000;
/** 기존(필드 없는) 메모는 'legacy'로 두어 미정리 집계에 자동 포함하지 않는다. */
export const memoState = (memo: Memo, now = Date.now()): MemoOrganize | 'legacy' => {
  if (!memo.organize) return 'legacy';
  if (memo.organize === 'analyzing' && (!memo.analysisStartedAt || now - Date.parse(memo.analysisStartedAt) > ANALYZING_STALE_MS)) return 'failed';
  return memo.organize;
};
/** 화면에 보이는 메모 정리 상태. 분석 중·실패 같은 내부 상태도 모두 ‘미정리’로 본다. 기존(필드 없는) 메모는 빈 문자열. */
export const memoLabel = (memo: Memo, now = Date.now()) => { const s = memoState(memo, now); return s === 'done' ? (memo.reference ? '참고용' : '등록완료') : s === 'legacy' ? '' : '미정리'; };
export const isInboxMemo = (memo: Memo, now = Date.now()) => { const s = memoState(memo, now); return s === 'unorganized' || s === 'analyzing' || s === 'pending' || s === 'failed'; };
export const MEMO_STATE_LABEL: Record<MemoOrganize | 'legacy', string> = { unorganized: '미정리', analyzing: '분석중', pending: '등록대기', done: '정리완료', failed: '분석실패', legacy: '기존 메모' };
export const hashText = (text: string) => { let h = 5381; for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return `${text.length}:${(h >>> 0).toString(36)}`; };
export const memoHash = (memo: Memo, projectNames: string[]) => hashText(`${memo.content}\u0000${[...projectNames].sort((a, b) => a.localeCompare(b)).join('|')}`);

/* ───────── 업무 뷰 (기존 다음 할 일 + 신규 업무 통합) ───────── */
export const latestSummaries = (summaries: DailySummary[]) => {
  const map = new Map<string, DailySummary>();
  summaries.forEach((summary) => {
    const key = `${summary.projectId}:${summary.date}`;
    const current = map.get(key);
    if (!current || summary.updatedAt >= current.updatedAt) map.set(key, summary);
  });
  return [...map.values()];
};
export const refKey = (ref: TaskRef) => (ref.kind === 'legacy' ? `L:${ref.summaryId}:${ref.todoId}` : `T:${ref.id}`);
const projectNameOf = (projects: Project[], id: string) => (id === UNASSIGNED ? '미분류' : projects.find((p) => p.id === id)?.name ?? '삭제된 프로젝트');
const resolveStatus = (completed: boolean, status?: TaskStatus): TaskStatus => (completed ? '완료' : status && status !== '완료' ? status : '미착수');

export function buildViews(data: AppData): TaskView[] {
  const views: TaskView[] = [];
  latestSummaries(data.summaries).forEach((summary) => {
    summary.nextActions.forEach((item) => {
      const { id, text, completed, ...meta } = item;
      const ref: TaskRef = { kind: 'legacy', summaryId: summary.id, todoId: id };
      views.push({ ...meta, key: refKey(ref), ref, projectId: summary.projectId, projectName: projectNameOf(data.projects, summary.projectId), title: text, completed, status: resolveStatus(completed, meta.status), createdDate: summary.date, createdAt: summary.createdAt, editable: true });
    });
  });
  data.tasks.forEach((task) => {
    const { id, projectId, title, completed, createdAt, updatedAt: _u, ...meta } = task;
    const ref: TaskRef = { kind: 'task', id };
    views.push({ ...meta, key: refKey(ref), ref, projectId, projectName: projectNameOf(data.projects, projectId), title, completed, status: resolveStatus(completed, meta.status), createdDate: dateKey(createdAt), createdAt, editable: true });
  });
  return views;
}

/* ───────── 업무 변경 (patch 생성기) ───────── */
export type TaskPatch = Partial<TaskMeta> & { title?: string; completed?: boolean; projectId?: string };
const addEvent = (events: TaskEvent[] | undefined, event: TaskEvent) => [...(events ?? []), event].slice(-60);

/** 진행 기록 도우미 */
export const sortedNotes = (notes?: ProgressNote[]) => [...(notes ?? [])].sort((a, b) => a.at.localeCompare(b.at));
export const notesSummary = (notes?: ProgressNote[]): { count: number; last: string } | null => {
  if (!notes?.length) return null;
  const last = notes.reduce((m, n) => (n.at > m ? n.at : m), '');
  return { count: notes.length, last: dateKey(last) };
};
export const noteStamp = (iso: string) => { const o = kstParts(new Date(iso)); return `${Number(o.month)}/${Number(o.day)} ${o.hour === '24' ? '00' : o.hour}:${o.minute}`; };

export const completePatch = (cur: TaskView, completed: boolean, now: string): TaskPatch => {
  if (completed === cur.completed) return {};
  if (completed) return { completed: true, status: '완료', prevStatus: cur.status !== '완료' ? cur.status : cur.prevStatus, statusChangedAt: now, completedAt: now, events: addEvent(cur.events, { at: now, kind: 'done' }) };
  const restore = cur.prevStatus && cur.prevStatus !== '완료' ? cur.prevStatus : '미착수';
  return { completed: false, status: restore, statusChangedAt: now, completedAt: undefined, events: addEvent(cur.events, { at: now, kind: 'undone' }) };
};
export const statusPatch = (cur: TaskView, status: TaskStatus, now: string): TaskPatch => {
  if (status === '완료') return completePatch(cur, true, now);
  if (cur.completed) return { completed: false, status, prevStatus: undefined, statusChangedAt: now, completedAt: undefined, events: addEvent(cur.events, { at: now, kind: 'status', status }) };
  if (status === cur.status) return {};
  return { status, statusChangedAt: now, events: addEvent(cur.events, { at: now, kind: 'status', status }) };
};
/** 확인 처리: 완료가 아니라 "확인했다"는 기록만 남기고 상태는 유지한다. */
export const checkPatch = (cur: TaskView, note: string, nextCheckDate: string | undefined, now: string): TaskPatch => ({
  lastCheckedAt: dateKey(now), nextCheckDate: nextCheckDate || undefined, events: addEvent(cur.events, { at: now, kind: 'check', note: note.trim() || undefined }),
});

/** AI 정리 원문의 ‘다음 할 일’ 줄을 체크/이름변경/삭제한다. */
const rewriteTodoLine = (rawText: string, targetText: string, op: { done?: boolean; rename?: string; remove?: boolean }) => {
  const aliases: Record<string, string> = { '다음 할 일': 'nextActions', 다음할일: 'nextActions', '현재 상황': 'x', 현재상황: 'x', '결정 사항': 'x', 결정사항: 'x', '진행 사항': 'x', 진행사항: 'x', 메모: 'x' };
  let current: string | null = null;
  let changed = false;
  const out: string[] = [];
  rawText.replace(/\r\n/g, '\n').split('\n').forEach((line) => {
    const heading = line.trim().match(/^\[\s*([^\]]+?)\s*\]\s*$/);
    if (heading) { current = aliases[heading[1].replace(/\s+/g, ' ').trim()] ?? null; out.push(line); return; }
    const item = !changed && current === 'nextActions' ? line.match(/^(\s*[-*•]?\s*)\[([xX ])\](\s*)(.*)$/) : null;
    if (!item || item[4].trim() !== targetText) { out.push(line); return; }
    changed = true;
    if (op.remove) return;
    const mark = op.done === undefined ? item[2] : op.done ? 'x' : ' ';
    out.push(`${item[1]}[${mark}]${item[3]}${op.rename ?? item[4]}`);
  });
  return out.join('\n');
};

export function findView(data: AppData, ref: TaskRef) { const key = refKey(ref); return buildViews(data).find((v) => v.key === key); }

/** 단일 업무에 patch를 적용한다. 기존 AI 정리의 체크박스·원문 텍스트도 함께 맞춘다. */
export function patchTask(data: AppData, ref: TaskRef, make: (cur: TaskView) => TaskPatch, now: string): AppData {
  const cur = findView(data, ref);
  if (!cur) return data;
  const { title, completed, projectId, ...meta } = make(cur);
  if (ref.kind === 'legacy') {
    return { ...data, summaries: data.summaries.map((summary) => {
      if (summary.id !== ref.summaryId) return summary;
      const item = summary.nextActions.find((i) => i.id === ref.todoId);
      if (!item) return summary;
      const renamed = title !== undefined && title.trim() && title.trim() !== item.text ? title.trim() : undefined;
      const nextItem: TodoItem = { ...item, ...meta, ...(completed !== undefined ? { completed } : {}), ...(renamed ? { text: renamed } : {}) };
      let rawText = completed !== undefined && completed !== item.completed ? rewriteTodoLine(summary.rawText, item.text, { done: completed }) : summary.rawText;
      if (renamed) rawText = rewriteTodoLine(rawText, item.text, { rename: renamed });
      return { ...summary, rawText, nextActions: summary.nextActions.map((i) => (i.id === ref.todoId ? nextItem : i)), updatedAt: now };
    }) };
  }
  return { ...data, tasks: data.tasks.map((task) => (task.id === ref.id ? { ...task, ...meta, ...(title !== undefined ? { title } : {}), ...(completed !== undefined ? { completed } : {}), ...(projectId !== undefined ? { projectId } : {}), updatedAt: now } : task)) };
}

/** 키로 업무를 삭제한다. 기존 AI 정리 업무는 해당 정리의 ‘다음 할 일’에서 제거한다. */
export function removeTaskByKey(data: AppData, key: string, now: string): AppData {
  if (key.startsWith('T:')) return { ...data, tasks: data.tasks.filter((t) => `T:${t.id}` !== key) };
  const [, summaryId, todoId] = key.split(':');
  return { ...data, summaries: data.summaries.map((s) => {
    if (s.id !== summaryId) return s;
    const item = s.nextActions.find((i) => i.id === todoId);
    if (!item) return s;
    return { ...s, rawText: rewriteTodoLine(s.rawText, item.text, { remove: true }), nextActions: s.nextActions.filter((i) => i.id !== todoId), updatedAt: now };
  }) };
}

/* ───────── 우선 처리 영역 / 순서 ───────── */
/** 사용자가 정한 순서. 아직 순서가 없는 새 업무는 최신순으로 맨 위. */
export const orderCmp = (a: TaskView, b: TaskView) => {
  const x = a.sortKey; const y = b.sortKey;
  if (x === undefined && y === undefined) return b.createdAt.localeCompare(a.createdAt);
  if (x === undefined) return -1;
  if (y === undefined) return 1;
  return x - y;
};
export function splitZones(views: TaskView[]) {
  const open = views.filter((v) => !v.completed).sort(orderCmp);
  return { P: open.filter((v) => v.starred), G: open.filter((v) => !v.starred) };
}
export type OrderEntry = { key: string; starred: boolean };
export function moveInZones(P: string[], G: string[], key: string, zone: 'P' | 'G', before: string | null): OrderEntry[] {
  const p = P.filter((k) => k !== key); const g = G.filter((k) => k !== key);
  const list = zone === 'P' ? p : g;
  const at = before === null ? -1 : list.indexOf(before);
  list.splice(at < 0 ? list.length : at, 0, key);
  return [...p.map((k) => ({ key: k, starred: true })), ...g.map((k) => ({ key: k, starred: false }))];
}
/** 별표(우선 처리) 토글: 켜면 우선 처리 맨 위, 끄면 일반 맨 위. */
export function toggleStarOrder(views: TaskView[], key: string): OrderEntry[] {
  const { P, G } = splitZones(views);
  const pinned = P.some((v) => v.key === key);
  return moveInZones(P.map((v) => v.key), G.map((v) => v.key), key, pinned ? 'G' : 'P', (pinned ? G[0]?.key : P[0]?.key) ?? null);
}
/** 새 순서·고정 상태를 저장한다. 바뀐 업무만 갱신하고, 우선 처리 변경은 이력(star)에 남긴다. */
export function applyOrder(data: AppData, order: OrderEntry[], now: string): AppData {
  const pos = new Map(order.map((o, i) => [o.key, { i, starred: o.starred }]));
  const touch = <T extends TaskMeta>(item: T, key: string): T => {
    const p = pos.get(key);
    if (!p) return item;
    const was = !!item.starred;
    if (item.sortKey === p.i && was === p.starred) return item;
    return { ...item, sortKey: p.i, starred: p.starred, ...(was !== p.starred ? { events: addEvent(item.events, { at: now, kind: 'star', note: p.starred ? 'on' : 'off' }) } : {}) };
  };
  let changed = false;
  const tasks = data.tasks.map((t) => { const n = touch(t, `T:${t.id}`); if (n === t) return t; changed = true; return { ...n, updatedAt: now }; });
  const summaries = data.summaries.map((s) => {
    let touched = false;
    const nextActions = s.nextActions.map((i) => { const n = touch(i, `L:${s.id}:${i.id}`); if (n !== i) touched = true; return n; });
    if (!touched) return s;
    changed = true;
    return { ...s, nextActions, updatedAt: now };
  });
  return changed ? { ...data, tasks, summaries } : data;
}

/* ───────── 우선순위 / 집계 ───────── */
export const TASK_STALE_DAYS = 3;
export type Flags = { dueOverdue: boolean; checkOverdue: boolean; dueToday: boolean; checkToday: boolean; age: number };
export const flagsOf = (v: TaskView, today: string): Flags => ({
  dueOverdue: !v.completed && !!v.dueDate && v.dueDate < today,
  checkOverdue: !v.completed && !!v.nextCheckDate && v.nextCheckDate < today,
  dueToday: !v.completed && v.dueDate === today,
  checkToday: !v.completed && v.nextCheckDate === today,
  age: Math.max(0, daysBetween(v.createdDate, today)),
});
export const isOverdue = (v: TaskView, today: string) => { const f = flagsOf(v, today); return f.dueOverdue || f.checkOverdue; };
export const isCheckToday = (v: TaskView, today: string) => { const f = flagsOf(v, today); return f.dueToday || f.checkToday; };
/** 0 경과 · 1 오늘 확인 · 2 검수필요 · 3 장기 미처리 · 4 기타 */
export const priorityRank = (v: TaskView, today: string) => {
  const f = flagsOf(v, today);
  if (f.dueOverdue || f.checkOverdue) return 0;
  if (f.dueToday || f.checkToday) return 1;
  if (v.status === '검수필요') return 2;
  if (f.age >= TASK_STALE_DAYS) return 3;
  return 4;
};
const urgencyDate = (v: TaskView) => [v.dueDate, v.nextCheckDate].filter((d): d is string => !!d).sort((a, b) => a.localeCompare(b))[0] ?? '9999-12-31';
export const byPriority = (today: string) => (a: TaskView, b: TaskView) => priorityRank(a, today) - priorityRank(b, today) || urgencyDate(a).localeCompare(urgencyDate(b)) || a.createdAt.localeCompare(b.createdAt);
export const doneToday = (v: TaskView, today: string) => v.completed && !!v.completedAt && dateKey(v.completedAt) === today;

export type TaskFilter = 'all' | 'starred' | 'done' | 'attention' | 'overdue' | 'checkToday' | 'waiting' | 'review' | 'doneToday';
export const FILTER_LABEL: Record<TaskFilter, string> = { starred: '중요', done: '완료', all: '전체 미완료', attention: '확인 필요', overdue: '확인일 경과', checkToday: '오늘 확인', waiting: '회신대기', review: '검수필요', doneToday: '오늘 완료' };
export function filterViews(views: TaskView[], filter: TaskFilter, today: string) {
  const open = views.filter((v) => !v.completed);
  switch (filter) {
    case 'all': return open;
    case 'starred': return open.filter((v) => v.starred);
    case 'done': return views.filter((v) => v.completed);
    case 'attention': return open.filter((v) => priorityRank(v, today) <= 2);
    case 'overdue': return open.filter((v) => isOverdue(v, today));
    case 'checkToday': return open.filter((v) => isCheckToday(v, today));
    case 'waiting': return open.filter((v) => v.status === '회신대기');
    case 'review': return open.filter((v) => v.status === '검수필요');
    case 'doneToday': return views.filter((v) => doneToday(v, today));
  }
}
export function computeStats(views: TaskView[], memos: Memo[], today: string) {
  const open = views.filter((v) => !v.completed);
  return {
    open: open.length,
    unorganized: memos.filter((m) => isInboxMemo(m)).length,
    checkToday: open.filter((v) => isCheckToday(v, today)).length,
    overdue: open.filter((v) => isOverdue(v, today)).length,
    waiting: open.filter((v) => v.status === '회신대기').length,
    review: open.filter((v) => v.status === '검수필요').length,
    doneToday: views.filter((v) => doneToday(v, today)).length,
    attention: open.filter((v) => priorityRank(v, today) <= 2).length,
  };
}

/* ───────── 유사 업무 / 중복 ───────── */
const norm = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
const bigrams = (s: string) => { const set = new Set<string>(); for (let i = 0; i < s.length - 1; i += 1) set.add(s.slice(i, i + 2)); return set; };
export const similarity = (a: string, b: string) => {
  const x = norm(a); const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))) return 0.9;
  const bx = bigrams(x); const by = bigrams(y);
  if (!bx.size || !by.size) return 0;
  let inter = 0; bx.forEach((g) => { if (by.has(g)) inter += 1; });
  return inter / (bx.size + by.size - inter);
};
export const DUP_THRESHOLD = 0.55;
export function findDuplicate(title: string, projectId: string, views: TaskView[], memoId?: string): { view: TaskView; sameMemo: boolean } | null {
  let best: { view: TaskView; score: number; sameMemo: boolean } | null = null;
  views.forEach((v) => {
    const sameMemo = !!memoId && !!v.sourceMemoIds?.includes(memoId);
    if (v.completed && !sameMemo) return;
    let score = similarity(title, v.title);
    if (sameMemo) { if (score < 0.8) return; } else if (score < DUP_THRESHOLD) return;
    if (v.projectId === projectId) score += 0.1;
    if (!best || score > best.score) best = { view: v, score, sameMemo };
  });
  return best ? { view: (best as { view: TaskView }).view, sameMemo: (best as { sameMemo: boolean }).sameMemo } : null;
}

/* ───────── AI 분석 결과 → 검토 행 ───────── */
export type ReviewRow = {
  id: string; selected: boolean; title: string; projectId: string; status: TaskStatus; owner: string; collaborators: string; dueDate: string; nextCheckDate: string;
  needsReview: boolean; evidence: string; action: 'new' | 'update' | 'skip'; sourceLines?: string[]; targetKey?: string; dupLabel?: string; dupSameMemo?: boolean;
};
const clean = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** 외부에서 받은(신뢰할 수 없는) 분석 결과를 검증·정리한다. 원문에 없는 값을 만들지 않는다. */
export function normalizeSuggestions(raw: unknown): Suggestion[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { tasks?: unknown }).tasks) ? (raw as { tasks: unknown[] }).tasks : [];
  return list.slice(0, 40).flatMap((item): Suggestion[] => {
    if (!item || typeof item !== 'object') return [];
    const o = item as Record<string, unknown>;
    const title = clean(o.title ?? o.name, 160);
    if (!title) return [];
    const statusValid = (STATUSES as readonly string[]).includes(o.status as string);
    const date = (v: unknown) => (isDateString(v) ? v : undefined);
    return [{
      title, project: clean(o.project, 80) || null, status: statusValid ? (o.status as TaskStatus) : '미착수',
      owner: clean(o.owner, 60) || undefined, collaborators: clean(o.collaborators, 100) || undefined,
      dueDate: date(o.dueDate), nextCheckDate: date(o.nextCheckDate),
      needsReview: o.needsReview === true || !statusValid, evidence: clean(o.evidence, 200) || undefined,
    }];
  });
}
const matchProject = (name: string | null | undefined, projects: Project[]) => {
  if (!name) return UNASSIGNED;
  const n = norm(name);
  if (!n) return UNASSIGNED;
  const exact = projects.find((p) => norm(p.name) === n);
  if (exact) return exact.id;
  const part = projects.find((p) => { const pn = norm(p.name); return pn.length >= 2 && (n.includes(pn) || pn.includes(n)); });
  return part?.id ?? UNASSIGNED; // 등록되지 않은 프로젝트는 만들지 않고 미분류로 둔다
};
export function buildReviewRows(memo: Memo, suggestions: Suggestion[], data: AppData, views: TaskView[]): ReviewRow[] {
  return suggestions.map((s) => {
    const projectId = memo.projectId || matchProject(s.project, data.projects);
    const dup = findDuplicate(s.title, projectId, views, memo.id);
    const row: ReviewRow = { id: uid(), selected: true, title: s.title, projectId, status: s.status, owner: s.owner ?? '', collaborators: s.collaborators ?? '', dueDate: s.dueDate ?? '', nextCheckDate: s.nextCheckDate ?? '', needsReview: !!s.needsReview, evidence: s.evidence ?? '', action: 'new' };
    if (dup) {
      row.targetKey = dup.view.key; row.dupLabel = `${dup.view.projectName} · ${dup.view.title} (${dup.view.status})`; row.dupSameMemo = dup.sameMemo;
      if (dup.sameMemo) { row.action = 'skip'; row.selected = false; }
      else if (dup.view.status !== s.status || s.dueDate || s.nextCheckDate) row.action = 'update';
      else { row.action = 'skip'; row.selected = false; }
    }
    return row;
  });
}
export const emptyRow = (projectId: string): ReviewRow => ({ id: uid(), selected: true, title: '', projectId, status: '미착수', owner: '', collaborators: '', dueDate: '', nextCheckDate: '', needsReview: false, evidence: '', action: 'new' });

/** 선택된 검토 행을 실제 업무로 등록하거나 기존 업무를 갱신한다. */
export function registerRows(data: AppData, memoId: string | null, rows: ReviewRow[], nowIso: string): { data: AppData; created: number; updated: number } {
  const memo = memoId ? data.memos.find((m) => m.id === memoId) : undefined;
  const doneAt = memo?.createdAt ?? nowIso;
  let next = data; let created = 0; let updated = 0;
  const taskIds: string[] = [];
  rows.filter((r) => r.selected && r.action !== 'skip' && r.title.trim()).forEach((row) => {
    if (row.action === 'update' && row.targetKey) {
      const target = buildViews(next).find((v) => v.key === row.targetKey);
      if (!target) return;
      next = patchTask(next, target.ref, (cur) => ({
        ...statusPatch(cur, row.status, nowIso),
        ...(row.owner.trim() ? { owner: row.owner.trim() } : {}), ...(row.collaborators.trim() ? { collaborators: row.collaborators.trim() } : {}),
        ...(row.dueDate ? { dueDate: row.dueDate } : {}), ...(row.nextCheckDate ? { nextCheckDate: row.nextCheckDate } : {}),
        sourceMemoIds: memoId && !cur.sourceMemoIds?.includes(memoId) ? [...(cur.sourceMemoIds ?? []), memoId] : cur.sourceMemoIds,
      }), nowIso);
      updated += 1;
      return;
    }
    // 두 창에서 같은 메모를 동시에 등록해도 같은 업무가 두 번 생기지 않도록 막는다.
    if (memoId && !row.dupSameMemo && data.tasks.some((t) => t.sourceMemoIds?.includes(memoId) && norm(t.title) === norm(row.title))) return;
    const done = row.status === '완료';
    const task: Task = {
      id: uid(), projectId: row.projectId, title: row.title.trim(), completed: done, status: row.status, createdAt: nowIso, updatedAt: nowIso, statusChangedAt: nowIso,
      owner: row.owner.trim() || undefined, collaborators: row.collaborators.trim() || undefined, dueDate: row.dueDate || undefined, nextCheckDate: row.nextCheckDate || undefined,
      needsReview: row.needsReview || undefined, sourceMemoIds: memoId ? [memoId] : undefined, sourceLines: row.sourceLines?.length ? row.sourceLines : undefined, completedAt: done ? doneAt : undefined,
      events: done ? [{ at: nowIso, kind: 'created' }, { at: doneAt, kind: 'done' }] : [{ at: nowIso, kind: 'created' }],
    };
    next = { ...next, tasks: [...next.tasks, task] };
    taskIds.push(task.id); created += 1;
  });
  if (memoId) next = { ...next, memos: next.memos.map((m) => (m.id === memoId ? { ...m, organize: 'done' as const, reference: undefined, organizedAt: nowIso, analysisError: undefined, taskIds: [...(m.taskIds ?? []), ...taskIds], updatedAt: nowIso } : m)) };
  return { data: next, created, updated };
}

/* ───────── 업무보고 ───────── */
export type ReportEntry = { projectId: string; projectName: string; title: string; kind: 'done' | 'work' | 'plan'; date: string; note?: string; status?: TaskStatus };
const inRange = (date: string, from: string, to: string) => date >= from && date <= to;
export function buildReport(data: AppData, from: string, to: string, projectId: string | null): ReportEntry[] {
  const views = buildViews(data);
  const entries: ReportEntry[] = [];
  const keep = (id: string) => projectId === null || id === projectId;
  const seenDone = new Set<string>();
  views.forEach((v) => {
    if (!keep(v.projectId)) return;
    const doneDate = v.completed ? (v.completedAt ? dateKey(v.completedAt) : v.ref.kind === 'legacy' ? v.createdDate : '') : '';
    if (doneDate && inRange(doneDate, from, to)) { entries.push({ projectId: v.projectId, projectName: v.projectName, title: v.title, kind: 'done', date: doneDate, status: '완료' }); seenDone.add(v.key); return; }
    // 실제 수행 이력(확인·요청 전달·검수 진행)만 수행 업무로 집계한다. 단순 등록은 제외.
    (v.events ?? []).forEach((e) => {
      const d = dateKey(e.at);
      const acted = e.kind === 'check' || (e.kind === 'status' && (e.status === '진행중' || e.status === '회신대기' || e.status === '검수필요'));
      if (acted && inRange(d, from, to)) entries.push({ projectId: v.projectId, projectName: v.projectName, title: v.title, kind: 'work', date: d, note: e.note, status: e.status ?? v.status });
    });
    if (!v.completed && ((v.nextCheckDate && inRange(v.nextCheckDate, from, to)) || (v.dueDate && inRange(v.dueDate, from, to)))) entries.push({ projectId: v.projectId, projectName: v.projectName, title: v.title, kind: 'plan', date: [v.dueDate, v.nextCheckDate].filter((d): d is string => !!d && inRange(d, from, to)).sort()[0], status: v.status });
  });
  latestSummaries(data.summaries).forEach((s) => {
    if (!keep(s.projectId) || !inRange(s.date, from, to)) return;
    const name = projectNameOf(data.projects, s.projectId);
    s.progress.forEach((p) => entries.push({ projectId: s.projectId, projectName: name, title: p.text, kind: 'done', date: s.date, status: '완료' }));
  });
  return entries;
}
const groupByProject = (entries: ReportEntry[]) => { const map = new Map<string, ReportEntry[]>(); entries.forEach((e) => map.set(e.projectName, [...(map.get(e.projectName) ?? []), e])); return [...map.entries()]; };
const uniqueTitles = (entries: ReportEntry[]) => { const seen = new Set<string>(); return entries.filter((e) => { const k = `${e.kind}:${e.title}`; if (seen.has(k)) return false; seen.add(k); return true; }); };
const workLine = (e: ReportEntry) => `${e.title}${e.note ? ` - ${e.note}` : e.status && e.status !== '완료' ? ` (${e.status})` : ''}`;

export function formatDaily(entries: ReportEntry[], from: string, to: string) {
  const title = from === to ? from : `${from} ~ ${to}`;
  const section = (label: string, kind: ReportEntry['kind']) => {
    const list = uniqueTitles(entries.filter((e) => e.kind === kind));
    if (!list.length) return '';
    return `■ ${label}\n${groupByProject(list).map(([name, items]) => `[${name}]\n${items.map((e) => `- ${workLine(e)}`).join('\n')}`).join('\n\n')}`;
  };
  const body = [section('완료 업무', 'done'), section('진행·수행 업무', 'work'), section('예정 업무', 'plan')].filter(Boolean).join('\n\n');
  return `[일일업무일지] ${title}\n\n${body || '집계된 업무가 없습니다.'}`;
}
export function formatWeekly(entries: ReportEntry[], from: string, to: string) {
  const actual = uniqueTitles(entries.filter((e) => e.kind !== 'plan'));
  const plan = uniqueTitles(entries.filter((e) => e.kind === 'plan'));
  const main = groupByProject(actual).map(([name, items]) => `[${name}]\n${items.map((e, i) => `${i + 1}. ${workLine(e)}${e.kind === 'done' ? ' 완료' : ''}`).join('\n')}`).join('\n\n');
  const next = plan.length ? `\n\n■ 예정\n${groupByProject(plan).map(([name, items]) => `[${name}]\n${items.map((e) => `- ${e.title}`).join('\n')}`).join('\n\n')}` : '';
  return `[주간업무보고] ${from} ~ ${to}\n\n${main || '집계된 업무가 없습니다.'}${next}`;
}

/* ───────── 일자별 업무 기록 (GPT 일일업무일지용 복사) ───────── */
export const weekdayKo = (date: string) => ['일', '월', '화', '수', '목', '금', '토'][new Date(`${date}T12:00:00Z`).getUTCDay()];
/** 해당 날짜가 속한 주의 월요일~금요일. */
export const weekRange = (date: string) => { const monday = addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7)); return { from: monday, to: addDays(monday, 4) }; };
const dotDate = (d: string) => `${d.replace(/-/g, '.')}(${weekdayKo(d)})`;
const flatText = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
/** 이 줄이 이미 업무로 등록된 줄인지(합쳐 등록한 경우 포함) 판단한다. */
export const lineCoveredBy = (line: string, tasks: Task[]) => {
  const f = flatText(line);
  if (!f) return true;
  return tasks.some((t) => (t.sourceLines ?? []).some((l) => flatText(l) === f) || flatText(t.title) === f || (f.length >= 4 && flatText(t.title).includes(f)));
};

export type LogKind = 'day' | 'week';
/** 일간(하루) 또는 주간(월~금) 업무 기록을 프로젝트별 한 덩어리 텍스트로 만든다. 원문은 줄이거나 요약하지 않는다. */
export function buildLog(data: AppData, kind: LogKind, anchor: string, today: string): { text: string; empty: boolean; from: string; to: string } {
  const { from, to } = kind === 'day' ? { from: anchor, to: anchor } : weekRange(anchor);
  const views = buildViews(data);
  const endMs = new Date(`${to}T23:59:59+09:00`).getTime();
  const inRange = (iso?: string) => { if (!iso) return false; const k = dateKey(iso); return k >= from && k <= to; };
  const dayOf = (iso: string) => dateKey(iso);
  const upTo = (e: TaskEvent) => new Date(e.at).getTime() <= endMs;
  const live = to >= today; // 오늘·미래까지 포함하면 현재 상태가 곧 그 시점 상태
  const md = (d: string) => shortDate(d);

  const active = views.filter((v) => (v.createdDate >= from && v.createdDate <= to) || inRange(v.completedAt) || (v.notes ?? []).some((n) => inRange(n.at)) || (v.lastCheckedAt && v.lastCheckedAt >= from && v.lastCheckedAt <= to) || (v.events ?? []).some((e) => inRange(e.at)));
  const activeKeys = new Set(active.map((v) => v.key));
  let unknownPriority = false; let unknownDone = false;

  const stateAt = (v: TaskView): string => {
    const evs = (v.events ?? []).filter((e) => (e.kind === 'done' || e.kind === 'undone') && upTo(e));
    if (evs.length) return evs[evs.length - 1].kind === 'done' ? '완료' : '미완료';
    if (!v.completed) return '미완료';
    if (v.completedAt) return dateKey(v.completedAt) <= to ? '완료' : '미완료';
    if (live) return '완료';
    unknownDone = true; return '완료';
  };
  const priorityAt = (v: TaskView): boolean => {
    const evs = (v.events ?? []).filter((e) => e.kind === 'star' && upTo(e));
    if (evs.length) return evs[evs.length - 1].note === 'on';
    if (live) return !!v.starred;
    if (v.starred) unknownPriority = true;
    return false;
  };
  /** 이 업무를 기록에 올릴 대표 날짜: 완료일 > 등록일 > 기간 내 마지막 활동일 */
  const recordDate = (v: TaskView, state: string): string => {
    if (state === '완료' && v.completedAt && inRange(v.completedAt)) return dayOf(v.completedAt);
    if (v.createdDate >= from && v.createdDate <= to) return v.createdDate;
    const days = (v.events ?? []).filter((e) => inRange(e.at)).map((e) => dayOf(e.at)).concat((v.notes ?? []).filter((n) => inRange(n.at)).map((n) => dayOf(n.at))).concat(v.lastCheckedAt && v.lastCheckedAt >= from && v.lastCheckedAt <= to ? [v.lastCheckedAt] : []).sort();
    return days[days.length - 1] ?? from;
  };

  type Item = { date: string; order: number; text: string };
  type Block = { name: string; tasks: Item[]; memos: Item[] };
  const blocks = new Map<string, Block>();
  const block = (projectId: string) => { let b = blocks.get(projectId); if (!b) { b = { name: projectNameOf(data.projects, projectId), tasks: [], memos: [] }; blocks.set(projectId, b); } return b; };

  data.memos.filter((m) => inRange(m.createdAt)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((m) => {
    const mine = data.tasks.filter((t) => t.sourceMemoIds?.includes(m.id));
    const lines = m.content.split(/\r?\n/).filter((l) => l.trim());
    // 등록된 업무가 같은 기록에 나오면 원문은 다시 쓰지 않고, 업무로 옮기지 않은 줄만 남긴다.
    const covered = mine.length > 0 && mine.every((t) => activeKeys.has(`T:${t.id}`));
    const label = memoLabel(m);
    const shown = covered ? lines.filter((l) => !lineCoveredBy(l, mine)) : lines;
    if (!shown.length) return;
    const tag = covered ? '업무로 옮기지 않은 메모' : label === '미정리' ? '미정리 메모' : label === '참고용' ? '참고용 메모' : '메모';
    const d = dayOf(m.createdAt);
    block(m.projectId).memos.push({ date: d, order: 0, text: `- ${md(d)} [${tag}] ${shown[0].trim()}${shown.slice(1).map((l) => `\n    ${l.trim()}`).join('')}` });
  });

  const star = (v: TaskView) => (priorityAt(v) ? 0 : 1);
  active.forEach((v) => {
    const state = stateAt(v);
    const d = recordDate(v, state);
    const notes: string[] = [];
    if (v.createdDate < from) notes.push(`등록 ${md(v.createdDate)}`);
    if (kind === 'week' && state === '완료' && v.completedAt && inRange(v.completedAt) && d !== dayOf(v.completedAt)) notes.push(`${md(dayOf(v.completedAt))} 완료`);
    (v.events ?? []).filter((e) => inRange(e.at)).forEach((e) => {
      const when = kind === 'week' ? `${md(dayOf(e.at))} ` : '';
      if (e.kind === 'status' && e.status && e.status !== '완료') notes.push(`${when}${e.status}로 변경`);
      if (e.kind === 'check') notes.push(`${when}확인${e.note ? `: ${e.note}` : ''}`);
    });
    const pri = priorityAt(v);
    // 선택 기간 안의 진행 기록만, 시간순으로 업무 아래에 붙인다(원문 전체).
    const progress = sortedNotes(v.notes).filter((n) => inRange(n.at)).map((n) => `\n    ㄴ ${noteStamp(n.at)} ${n.text.trim().split(/\r?\n/).map((l, i) => (i ? `        ${l}` : l)).join('\n')}`).join('');
    block(v.projectId).tasks.push({ date: d, order: star(v) * 1e6 + (v.sortKey ?? 5e5), text: `- ${md(d)} [${state}]${pri ? '[우선 처리]' : ''} ${v.title}${notes.length ? ` (${notes.join(' · ')})` : ''}${progress}` });
  });
  // 완료 업무로 기록된 AI 정리의 ‘진행 사항’(그날 이미 끝낸 일)
  latestSummaries(data.summaries).filter((s) => s.date >= from && s.date <= to).forEach((s) => s.progress.forEach((p) => block(s.projectId).tasks.push({ date: s.date, order: 9e6, text: `- ${md(s.date)} [완료] ${p.text}` })));

  const byDate = (x: Item, y: Item) => x.date.localeCompare(y.date) || x.order - y.order;
  const order = [...data.projects.map((p) => p.id), UNASSIGNED];
  const sorted = [...blocks.entries()].sort((a, b) => { const x = order.indexOf(a[0]); const y = order.indexOf(b[0]); return (x < 0 ? 999 : x) - (y < 0 ? 999 : y); });
  const body = sorted.map(([, b]) => [`[${b.name}]`, ...b.tasks.sort(byDate).map((i) => i.text), ...b.memos.sort(byDate).map((i) => i.text)].join('\n')).join('\n\n');
  const notes = [unknownPriority ? '※ 이 기간의 우선 처리 여부는 이력이 저장돼 있지 않아 표시하지 않았습니다.' : '', unknownDone ? '※ 일부 완료 업무는 완료일이 기록돼 있지 않아 날짜를 확인할 수 없습니다.' : ''].filter(Boolean).join('\n');
  const head = kind === 'day' ? `■ 일일 업무 기록\n날짜: ${dotDate(from)}` : `■ 주간 업무 기록\n기간: ${dotDate(from)} ~ ${dotDate(to)}`;
  const empty = !body;
  return { text: [head, body || (kind === 'day' ? '이 날짜에 기록된 메모나 업무가 없습니다.' : '이 기간에 기록된 메모나 업무가 없습니다.'), notes].filter(Boolean).join('\n\n'), empty, from, to };
}
