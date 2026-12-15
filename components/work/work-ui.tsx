'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, ClipboardCopy, ExternalLink, Info, ChevronLeft, MoreHorizontal, Plus, Search, Star, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  projectColorOf, isClosed, activeProjects, selectableProjects, addDays, buildDayLog, buildReport, lineCoveredBy, memoLabel, moveInZones, splitZones, uid, byPriority, computeStats, daysBetween, emptyRow, filterViews, flagsOf, formatDaily, formatWeekly, isInboxMemo,
  shortDate, STATUSES, dateKey, type AppData, type Memo, type OrderEntry, type ReviewRow, type TaskFilter, type TaskPatch, type TaskStatus, type TaskView,
} from '@/lib/work-model';

export type WorkApi = {
  data: AppData; views: TaskView[]; today: string; mini: boolean; syncLabel: string;
  saveMemo: (text: string, projectId: string) => boolean;
  deleteMemo: (memo: Memo) => void;
  toggleStar: (key: string) => void;
  reorderTasks: (order: OrderEntry[]) => void;
  setCompleted: (key: string, completed: boolean) => void;
  setStatus: (key: string, status: TaskStatus) => void;
  updateTask: (key: string, patch: TaskPatch, status?: TaskStatus) => void;
  checkTask: (key: string, note: string, nextCheckDate: string) => void;
  deleteTask: (key: string) => void;
  registerRows: (memoId: string | null, rows: ReviewRow[]) => { created: number; updated: number };
  markReference: (memoId: string) => void;
  setMemoProject: (memoId: string, projectId: string) => void;
  editMemo: (memo: Memo) => void;
  openDetail: (key: string) => void;
  openReview: (memoId: string) => void;
  openMini: () => void;
  openFull: () => void;
  openMiniHelp: () => void;
  goTodos: (filter: TaskFilter, projectId?: string | null) => void;
  goMemos: () => void;
  goProject: (projectId: string, tab?: 'memos' | 'open' | 'done' | 'ref') => void;
  flash: (message: string) => void;
  copy: (text: string, message: string) => void;
};


/* ───────── 업무 한 줄 ───────── */
type RowHandle = { onDown: (e: React.PointerEvent<HTMLElement>) => void; onMove: (e: React.PointerEvent<HTMLElement>) => void; onUp: (e: React.PointerEvent<HTMLElement>) => void; onCancel: () => void };
export function TaskRow({ v, api, showProject = true, simple = false, handle, dragging = false, onOpen }: { v: TaskView; api: WorkApi; showProject?: boolean; simple?: boolean; handle?: RowHandle; dragging?: boolean; onOpen?: () => void }) {
  const f = flagsOf(v, api.today);
  const badges: { text: string; tone: 'red' | 'orange' | 'blue' | 'gray' | 'purple' }[] = [];
  if (!simple) {
    if (!v.completed) {
      if (f.dueOverdue) badges.push({ text: `마감 ${daysBetween(v.dueDate ?? api.today, api.today)}일 지연`, tone: 'red' });
      if (f.checkOverdue) badges.push({ text: `확인일 ${daysBetween(v.nextCheckDate ?? api.today, api.today)}일 경과`, tone: 'orange' });
      if (f.dueToday) badges.push({ text: '오늘 마감', tone: 'blue' });
      if (f.checkToday) badges.push({ text: '오늘 확인', tone: 'blue' });
      if (!badges.length && v.nextCheckDate) badges.push({ text: `확인 ${shortDate(v.nextCheckDate)}`, tone: 'gray' });
      if (v.status === '진행중' || v.status === '회신대기' || v.status === '검수필요') badges.push({ text: v.status, tone: v.status === '검수필요' ? 'purple' : v.status === '회신대기' ? 'orange' : 'blue' });
    } else if (v.completedAt) badges.push({ text: `완료 ${shortDate(dateKey(v.completedAt))}`, tone: 'gray' });
  }
  const pc = { '--pc': projectColorOf(api.data.projects, v.projectId) } as React.CSSProperties;
  const urgent = !simple && (f.dueOverdue || f.checkOverdue);
  if (simple) return <div data-row-key={v.key} className={`wk-row compact ${v.starred ? 'is-pri' : ''} ${dragging ? 'dragging' : ''}`}
    onPointerDown={handle?.onDown} onPointerMove={handle?.onMove} onPointerUp={handle?.onUp} onPointerCancel={handle?.onCancel} onContextMenu={(e) => e.preventDefault()}>
    <Checkbox checked={v.completed} onCheckedChange={(checked) => api.setCompleted(v.key, checked === true)} aria-label={`${v.title} 완료`} />
    <button type="button" className="wk-main wk-main-btn" onClick={onOpen ?? (() => api.openDetail(v.key))}>
      <span className="wk-sub">{showProject && <span className="wk-proj" style={pc}>{v.projectName}</span>}<span className="wk-date">{shortDate(v.createdDate)}</span></span>
      <span className="wk-title">{v.title}</span>
    </button>
    <button className={`wk-star ${v.starred ? 'on' : ''}`} onClick={() => api.toggleStar(v.key)} aria-label={v.starred ? '우선 처리 해제' : '우선 처리로 지정'} aria-pressed={!!v.starred}><Star size={18} /></button>
  </div>;
  return <div data-row-key={v.key} className={`wk-row ${v.completed ? 'is-done' : ''} ${urgent ? 'is-urgent' : ''}`}>
    <Checkbox checked={v.completed} onCheckedChange={(checked) => api.setCompleted(v.key, checked === true)} aria-label={`${v.title} 완료`} />
    <div className="wk-main">
      <div className="wk-title">{v.title}</div>
      <div className="wk-sub">
        {showProject && <span className="wk-proj" style={pc}>{v.projectName}</span>}
        <span className="wk-date">등록 {shortDate(v.createdDate)}</span>
        {badges.map((b) => <span key={b.text} className={`wk-badge ${b.tone}`}>{b.text}</span>)}
      </div>
    </div>
    {!v.completed && <button className={`wk-star ${v.starred ? 'on' : ''}`} onClick={() => api.toggleStar(v.key)} aria-label={v.starred ? '우선 처리 해제' : '우선 처리로 지정'} aria-pressed={!!v.starred}><Star size={16} /></button>}
    <button className="wk-detail" onClick={() => api.openDetail(v.key)} aria-label={`${v.title} 상세보기`}>상세</button>
  </div>;
}

export function TaskList({ items, api, empty, limit, showProject = true }: { items: TaskView[]; api: WorkApi; empty: string; limit?: number; showProject?: boolean }) {
  const shown = limit ? items.slice(0, limit) : items;
  if (!items.length) return <div className="wk-empty"><CheckCircle2 size={16} /> {empty}</div>;
  return <div className="wk-list">{shown.map((v) => <TaskRow key={v.key} v={v} api={api} showProject={showProject} />)}</div>;
}

/* ───────── 빠른 업무메모 ───────── */
export function QuickMemo({ api, scope }: { api: WorkApi; scope: 'full' | 'mini' }) {
  const draftKey = `quick-work-notes:draft:v1:${scope}`;
  const [text, setText] = useState(() => { try { return localStorage.getItem(draftKey) ?? ''; } catch { return ''; } });
  const [projectId, setProjectId] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const change = (value: string) => { setText(value); try { if (value) localStorage.setItem(draftKey, value); else localStorage.removeItem(draftKey); } catch { /* ignore */ } };
  const save = () => {
    if (!text.trim()) { api.flash('메모 내용을 입력해주세요.'); ref.current?.focus(); return; }
    if (api.saveMemo(text, projectId)) { change(''); requestAnimationFrame(() => ref.current?.focus()); }
  };
  return <section className={`wk-quick ${scope === 'mini' ? 'mini' : ''}`} aria-label="업무메모 작성">
    <div className="wk-quick-top">
      <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="프로젝트 선택">
        <option value="">프로젝트 선택 (미선택 시 미분류)</option>
        {activeProjects(api.data.projects).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
    <textarea ref={ref} value={text} rows={scope === 'mini' ? 3 : 4} placeholder="메모하거나 대화를 그대로 붙여넣으세요. 여러 업무를 한 번에 적어도 돼요." aria-label="업무메모 입력"
      onChange={(e) => change(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} />
    <div className="wk-quick-actions">
      <span>Enter 저장 · Shift+Enter 줄바꿈</span>
      <button className="wk-primary" onClick={save} disabled={!text.trim()}>메모 저장</button>
    </div>
  </section>;
}

/* ───────── 미정리 메모 ───────── */
export function MemoCard({ memo, api, compact }: { memo: Memo; api: WorkApi; compact?: boolean }) {
  const label = memoLabel(memo);
  const [open, setOpen] = useState(false);
  const long = memo.content.length > 120 || memo.content.split('\n').length > 3;
  const when = new Date(memo.createdAt);
  const stamp = `${when.getMonth() + 1}/${when.getDate()} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
  const projectName = memo.projectId ? api.data.projects.find((p) => p.id === memo.projectId)?.name ?? '삭제된 프로젝트' : '미분류';
  const tone = label === '미정리' ? '' : label === '등록완료' ? 'ok' : 'legacy';
  return <article className="wk-memo">
    <div className="wk-memo-head"><span className="wk-proj" style={{ '--pc': projectColorOf(api.data.projects, memo.projectId ?? '') } as React.CSSProperties}>{projectName}</span><span className="wk-date">{stamp}</span>{label && <span className={`wk-state ${tone}`}>{label}</span>}
      <DropdownMenu><DropdownMenuTrigger className="icon-button wk-memo-more" aria-label="메모 더보기"><MoreHorizontal size={17} /></DropdownMenuTrigger><DropdownMenuContent align="end" className="menu-content"><DropdownMenuItem onClick={() => api.editMemo(memo)}>수정</DropdownMenuItem><DropdownMenuItem variant="destructive" onClick={() => api.deleteMemo(memo)}>삭제</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
    <div className={`wk-memo-text ${long && !open ? 'clamp' : ''}`}>{memo.content}</div>
    {long && <button className="wk-more" onClick={() => setOpen(!open)}>{open ? '접기' : '원문 전체 보기'}</button>}
    {!compact || label !== '참고용' ? <div className="wk-memo-actions"><button className={label === '미정리' || label === '' ? 'wk-primary sm' : 'wk-secondary sm'} onClick={() => api.openReview(memo.id)}>{label === '등록완료' ? '업무 추가 등록' : '업무 등록'}</button></div> : null}
  </article>;
}

export function MemoInboxView({ api, initialFilter = 'unorganized' }: { api: WorkApi; initialFilter?: 'all' | 'unorganized' | 'done' | 'ref' }) {
  const [filter, setFilter] = useState<'all' | 'unorganized' | 'done' | 'ref'>(initialFilter);
  const [limit, setLimit] = useState(30);
  const all = [...api.data.memos].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const kind = (m: Memo) => { const l = memoLabel(m); return l === '미정리' ? 'unorganized' : l === '등록완료' ? 'done' : l === '참고용' ? 'ref' : 'legacy'; };
  const count = (k: string) => all.filter((m) => kind(m) === k).length;
  const shown = all.filter((m) => filter === 'all' || kind(m) === filter);
  return <section className="wk-view">
    <header className="page-heading"><div><span className="eyebrow">업무메모</span><h1>업무메모</h1><p>미정리 메모는 날짜가 지나도 사라지지 않아요. 업무 등록을 눌러 미완료 업무로 정리하세요.</p></div></header>
    <div className="wk-chips">{([['unorganized', '미정리', count('unorganized')], ['done', '등록완료', count('done')], ['ref', '참고용', count('ref')], ['all', '전체', all.length]] as const).map(([k, label, n]) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => { setFilter(k); setLimit(30); }}>{label} <b>{n}</b></button>)}</div>
    {shown.length ? <div className="wk-memo-list">{shown.slice(0, limit).map((m) => <MemoCard key={m.id} memo={m} api={api} />)}</div> : <div className="wk-empty"><CheckCircle2 size={16} /> {filter === 'unorganized' ? '모든 메모가 정리되었어요.' : '해당하는 메모가 없어요.'}</div>}
    {shown.length > limit && <button className="wk-secondary more" onClick={() => setLimit(limit + 30)}>더 보기 ({shown.length - limit})</button>}
  </section>;
}

/* ───────── 홈 ───────── */

function DayLogCopy({ api }: { api: WorkApi }) {
  const [date, setDate] = useState(api.today);
  const text = useMemo(() => buildDayLog(api.data, date, api.today), [api.data, date, api.today]);
  const shift = (days: number) => setDate((d) => addDays(d, days));
  return <section className="wk-section wk-daylog"><div className="wk-section-head"><h2>일자별 업무 기록</h2></div>
    <div className="wk-day-controls">
      <button className="wk-icon" onClick={() => shift(-1)} aria-label="이전 날짜"><ChevronLeft size={18} /></button>
      <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="조회 날짜" />
      <button className="wk-icon" onClick={() => shift(1)} aria-label="다음 날짜"><ChevronRight size={18} /></button>
      <button className="wk-primary sm" onClick={() => api.copy(text, `${date} 업무 기록을 복사했어요`)}><ClipboardCopy size={13} /> 전체 복사</button>
    </div>
    <details className="wk-day-preview"><summary>내용 보기</summary><pre>{text}</pre></details>
  </section>;
}

export function HomeView({ api }: { api: WorkApi }) {
  const { views, data, today } = api;
  const stats = useMemo(() => computeStats(views, data.memos, today), [views, data.memos, today]);
  const counts = new Map<string, number>(); views.forEach((v) => { if (!v.completed) counts.set(v.projectId, (counts.get(v.projectId) ?? 0) + 1); });
  const projects = [...counts.entries()].filter(([id]) => !isClosed(data.projects.find((p) => p.id === id))).map(([id, count]) => ({ id, count, name: id === '' ? '미분류' : data.projects.find((p) => p.id === id)?.name ?? '삭제된 프로젝트' })).sort((a, b) => { const ia = data.projects.findIndex((p) => p.id === a.id); const ib = data.projects.findIndex((p) => p.id === b.id); return (ia < 0 ? 9999 : ia) - (ib < 0 ? 9999 : ib); });
  const maxCount = Math.max(1, ...projects.map((p) => p.count));
  const recent = [...data.memos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  return <section className="wk-view wk-home">
    <QuickMemo api={api} scope="full" />
    <div className="wk-kpis two">
      <button className="wk-kpi" onClick={() => api.goTodos('all')}><span>미완료 업무</span><strong>{stats.open}</strong></button>
      <button className={`wk-kpi ${stats.unorganized ? 'warn' : ''}`} onClick={api.goMemos}><span>미정리 메모</span><strong>{stats.unorganized}</strong></button>
    </div>
    <section className="wk-section"><div className="wk-section-head"><h2>프로젝트별 미완료</h2></div>
      {projects.length ? <div className="project-workload">{projects.map((p) => <button key={p.id || 'none'} style={{ '--pc': projectColorOf(data.projects, p.id) } as React.CSSProperties} onClick={() => api.goProject(p.id, 'open')}><span className="workload-name">{p.name}</span><span className="workload-track"><i style={{ width: `${Math.max(10, (p.count / maxCount) * 100)}%` }} /></span><strong>{p.count}</strong><ChevronRight size={17} /></button>)}</div> : <div className="wk-empty"><CheckCircle2 size={16} /> 남은 업무가 없어요.</div>}
    </section>
    <DayLogCopy api={api} />
    <section className="wk-section"><div className="wk-section-head"><h2>최근 업무메모</h2>{data.memos.length > 8 && <button onClick={api.goMemos}>전체보기 <ChevronRight size={14} /></button>}</div>
      {recent.length ? <div className="wk-memo-list">{recent.map((m) => <MemoCard key={m.id} memo={m} api={api} />)}</div> : <div className="wk-empty">아직 메모가 없어요. 위에 첫 메모를 남겨보세요.</div>}
    </section>
  </section>;
}

/* ───────── 미완료 업무 전체 ───────── */
type DragState = { key: string; target: { zone: 'P' | 'G'; before: string | null } | null };
export function TodosView({ api, projectId, onProject }: { api: WorkApi; projectId: string | null; onProject: (id: string | null) => void }) {
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pointerY = useRef(0);
  const lastEnd = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (searchOpen) searchRef.current?.focus(); }, [searchOpen]);
  const scroller = useRef<number | null>(null);
  const { P, G } = useMemo(() => splitZones(api.views), [api.views]);
  const q = search.trim().toLocaleLowerCase('ko-KR');
  const match = (v: TaskView) => (projectId === null || v.projectId === projectId) && (!q || v.title.toLocaleLowerCase('ko-KR').includes(q) || v.projectName.toLocaleLowerCase('ko-KR').includes(q));
  const vp = P.filter(match); const vg = G.filter(match);
  const total = P.length + G.length;
  const setDragState = (next: DragState | null) => { dragRef.current = next; setDrag(next); };
  const stopScroll = () => { if (scroller.current !== null) { window.clearInterval(scroller.current); scroller.current = null; } };
  useEffect(() => stopScroll, []);

  const press = useRef<{ key: string; x: number; y: number; id: number; el: HTMLElement; timer: number | null; touch: boolean } | null>(null);
  const blockScroll = useRef((e: TouchEvent) => { if (e.cancelable) e.preventDefault(); });
  const clearPress = () => { const p = press.current; if (p?.timer != null) window.clearTimeout(p.timer); press.current = null; };
  const activate = () => {
    const p = press.current;
    if (!p) return;
    if (p.timer != null) { window.clearTimeout(p.timer); p.timer = null; }
    try { p.el.setPointerCapture(p.id); } catch { /* ignore */ }
    pointerY.current = p.y;
    setDragState({ key: p.key, target: null });
    document.addEventListener('touchmove', blockScroll.current, { passive: false });
    stopScroll();
    scroller.current = window.setInterval(() => { const y = pointerY.current; if (y < 90) window.scrollBy(0, -14); else if (y > window.innerHeight - 90) window.scrollBy(0, 14); }, 16);
  };
  const down = (v: TaskView) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.wk-star, [role="checkbox"]')) return;
    clearPress();
    const touch = e.pointerType !== 'mouse';
    press.current = { key: v.key, x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget, touch, timer: touch ? window.setTimeout(() => { navigator.vibrate?.(15); activate(); }, 380) : null };
  };
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const p = press.current;
    if (p && !dragRef.current) {
      const far = Math.hypot(e.clientX - p.x, e.clientY - p.y) > (p.touch ? 9 : 5);
      if (far) { if (p.touch) clearPress(); else activate(); }
      return;
    }
    const cur = dragRef.current;
    if (!cur) return;
    pointerY.current = e.clientY;
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const zoneEl = el?.closest<HTMLElement>('[data-zone]');
    if (!zoneEl) return;
    const zone = zoneEl.dataset.zone as 'P' | 'G';
    const keys = (zone === 'P' ? vp : vg).map((v) => v.key).filter((k) => k !== cur.key);
    const rowEl = el?.closest<HTMLElement>('[data-row-key]');
    const rowKey = rowEl?.dataset.rowKey;
    let before: string | null;
    if (rowEl && rowKey && rowKey !== cur.key) {
      const r = rowEl.getBoundingClientRect();
      before = e.clientY < r.top + r.height / 2 ? rowKey : keys[keys.indexOf(rowKey) + 1] ?? null;
    } else if (rowEl) { const own = (zone === 'P' ? vp : vg).map((v) => v.key); before = own[own.indexOf(cur.key) + 1] ?? null; }
    else {
      const first = zoneEl.querySelector<HTMLElement>('[data-row-key]');
      before = first && keys.length && e.clientY < first.getBoundingClientRect().top ? keys[0] : null;
    }
    if (cur.target?.zone === zone && cur.target.before === before) return;
    setDragState({ ...cur, target: { zone, before } });
  };
  const up = () => {
    stopScroll();
    clearPress();
    document.removeEventListener('touchmove', blockScroll.current);
    const cur = dragRef.current;
    setDragState(null);
    if (cur) { lastEnd.current = true; window.setTimeout(() => { lastEnd.current = false; }, 400); }
    if (!cur?.target) return;
    const { zone, before } = cur.target;
    const visible = (zone === 'P' ? vp : vg).map((v) => v.key).filter((k) => k !== cur.key);
    const full = (zone === 'P' ? P : G).map((v) => v.key).filter((k) => k !== cur.key);
    // 필터·검색 중이어도 보이는 업무 기준 위치를 전체 순서의 위치로 바꿔 저장한다.
    const resolved = before ?? (visible.length ? full[full.indexOf(visible[visible.length - 1]) + 1] ?? null : null);
    api.reorderTasks(moveInZones(P.map((v) => v.key), G.map((v) => v.key), cur.key, zone, resolved));
  };
  const cancel = () => { stopScroll(); clearPress(); document.removeEventListener('touchmove', blockScroll.current); if (dragRef.current) { lastEnd.current = true; window.setTimeout(() => { lastEnd.current = false; }, 400); } setDragState(null); };
  const handleFor = (v: TaskView): RowHandle => ({ onDown: down(v), onMove: move, onUp: up, onCancel: cancel });
  const rows = (list: TaskView[], zone: 'P' | 'G') => {
    const t = drag?.target?.zone === zone ? drag.target : null;
    return <>{list.map((v) => <div key={v.key} className="wk-slot">{t && t.before === v.key && v.key !== drag?.key && <div className="wk-drop-line" />}<TaskRow v={v} api={api} simple handle={handleFor(v)} dragging={drag?.key === v.key} onOpen={() => { if (!lastEnd.current) api.openDetail(v.key); }} /></div>)}{t && t.before === null && <div className="wk-drop-line" />}</>;
  };
  return <section className="wk-view global-todos-view compact-todos">
    <div className="wk-toolbar"><select className="wk-select" value={projectId ?? '__all'} onChange={(e) => onProject(e.target.value === '__all' ? null : e.target.value)} aria-label="프로젝트 선택"><option value="__all">전체 프로젝트</option>{selectableProjects(api.data.projects, projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="">미분류</option></select>
      <button className={`wk-search-btn ${searchOpen || search ? 'on' : ''}`} onClick={() => setSearchOpen((o) => !o)} aria-label="업무 검색" aria-expanded={searchOpen}><Search size={18} /></button></div>
    {searchOpen && <label className="todo-search wk-search-box"><Search size={16} /><input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="업무 검색" aria-label="업무 검색" /></label>}
    {total === 0 ? <div className="wk-empty"><CheckCircle2 size={16} /> 남은 업무가 없어요.</div> : <>
      <section className={`wk-zone priority ${vp.length ? '' : 'empty'} ${drag?.target?.zone === 'P' ? 'over' : ''}`} data-zone="P" aria-label="우선 처리">
        {vp.length ? <><h2><Star size={13} /> 우선 처리 <b>{vp.length}</b></h2><div className="wk-list">{rows(vp, 'P')}</div></> : drag?.target?.zone === 'P' ? <div className="wk-drop-line" /> : null}
      </section>
      <section className="wk-zone plain" data-zone="G" aria-label="미완료 업무">
        {vg.length ? <div className="wk-list">{rows(vg, 'G')}</div> : <div className="wk-zone-empty">{drag?.target?.zone === 'G' ? <div className="wk-drop-line" /> : null}{vp.length ? '' : '조건에 맞는 업무가 없어요.'}</div>}
      </section></>}
  </section>;
}

/* ───────── 업무보고 ───────── */
export function ReportView({ api }: { api: WorkApi }) {
  const [from, setFrom] = useState(api.today);
  const [to, setTo] = useState(api.today);
  const [projectId, setProjectId] = useState<string | null>(null);
  const entries = useMemo(() => buildReport(api.data, from, to, projectId), [api.data, from, to, projectId]);
  const daily = formatDaily(entries, from, to);
  const weekly = formatWeekly(entries, from, to);
  const weekStart = () => { const d = new Date(`${api.today}T12:00:00`); const diff = (d.getDay() + 6) % 7; return addDays(api.today, -diff); };
  const invalid = from > to;
  return <section className="wk-view">
    <header className="page-heading"><div><span className="eyebrow">업무보고</span><h1>일일 · 주간 업무보고</h1><p>실제로 완료·수행한 업무만 집계해요. 등록만 한 업무나 회신대기 상태 자체는 완료로 세지 않아요.</p></div></header>
    <div className="wk-report-controls">
      <div className="wk-chips"><button onClick={() => { setFrom(api.today); setTo(api.today); }}>오늘</button><button onClick={() => { setFrom(weekStart()); setTo(api.today); }}>이번 주</button><button onClick={() => { setFrom(addDays(api.today, -6)); setTo(api.today); }}>최근 7일</button></div>
      <label>시작 <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>종료 <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <select value={projectId ?? '__all'} onChange={(e) => setProjectId(e.target.value === '__all' ? null : e.target.value)} aria-label="프로젝트 필터"><option value="__all">전체 프로젝트</option><option value="">미분류</option>{api.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    </div>
    {invalid ? <div className="wk-empty"><AlertTriangle size={16} /> 시작일이 종료일보다 늦어요.</div> : <>
      <div className="wk-report-actions"><button className="wk-primary" onClick={() => api.copy(daily, '일일업무일지를 복사했어요')}><ClipboardCopy size={14} /> 일일업무일지 복사</button><button className="wk-secondary" onClick={() => api.copy(weekly, '주간업무보고를 복사했어요')}><ClipboardCopy size={14} /> 주간업무보고 복사</button></div>
      <div className="wk-report-grid"><div><h3>일일업무일지</h3><pre>{daily}</pre></div><div><h3>주간업무보고</h3><pre>{weekly}</pre></div></div>
    </>}
  </section>;
}

/* ───────── 미니모드 ───────── */
export function MiniView({ api }: { api: WorkApi }) {
  type MiniFilter = 'attention' | 'all' | 'memos' | 'waiting' | 'review' | 'doneToday';
  const [filter, setFilter] = useState<MiniFilter>('attention');
  const stats = computeStats(api.views, api.data.memos, api.today);
  const inbox = api.data.memos.filter((m) => isInboxMemo(m)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tabs: [MiniFilter, string, number][] = [['attention', '확인 필요', stats.attention], ['all', '전체 미완료', stats.open], ['memos', '미정리 메모', stats.unorganized], ['waiting', '회신대기', stats.waiting], ['review', '검수필요', stats.review], ['doneToday', '오늘 완료', stats.doneToday]];
  const items = filter === 'memos' ? [] : filterViews(api.views, filter as TaskFilter, api.today).sort(byPriority(api.today));
  return <main className="wk-mini">
    <header className="wk-mini-head"><strong>업무노트</strong><span className="wk-mini-sync">{api.syncLabel}</span><button className="wk-ghost sm" onClick={api.openMiniHelp} aria-label="항상 위에 고정하는 방법"><Info size={14} /></button><button className="wk-ghost sm" onClick={api.openFull}><ExternalLink size={13} /> 전체 열기</button></header>
    <div className="wk-mini-stats"><span>미완료 <b>{stats.open}</b></span><span className={stats.unorganized ? 'warn' : ''}>미정리 <b>{stats.unorganized}</b></span><span className={stats.attention ? 'danger' : ''}>확인 필요 <b>{stats.attention}</b></span></div>
    <QuickMemo api={api} scope="mini" />
    <div className="wk-chips mini">{tabs.map(([k, label, n]) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{label} <b>{n}</b></button>)}</div>
    <div className="wk-mini-body">
      {filter === 'memos' ? (inbox.length ? <div className="wk-memo-list">{inbox.map((m) => <MemoCard key={m.id} memo={m} api={api} compact />)}</div> : <div className="wk-empty"><CheckCircle2 size={16} /> 모든 메모가 정리되었어요.</div>)
        : <TaskList items={items} api={api} empty={filter === 'doneToday' ? '오늘 완료한 업무가 아직 없어요.' : filter === 'attention' ? '지금 확인할 업무는 없어요.' : '남은 업무가 없어요.'} />}
    </div>
  </main>;
}

export function MiniHelpDialog({ open, onOpenChange, miniUrl, onCopy, onLaunch }: { open: boolean; onOpenChange: (o: boolean) => void; miniUrl: string; onCopy: () => void; onLaunch: () => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="app-dialog wide"><DialogHeader><DialogTitle>미니모드 사용 안내</DialogTitle><DialogDescription>미니모드는 작은 독립 창으로 열려요. 브라우저만으로는 창을 운영체제 최상단에 고정할 수 없어서 아래 방법을 함께 쓰세요.</DialogDescription></DialogHeader>
    <div className="wk-help"><p><b>미니모드 주소</b></p><code>{miniUrl}</code>
      <ol><li><b>앱처럼 설치</b>: 미니모드 창에서 Chrome/Edge 메뉴(⋮) → <i>저장 및 공유 → 앱으로 설치</i>(또는 바로가기 만들기 → 창으로 열기). 설치 후에는 독립 창으로 열려요.</li>
        <li><b>항상 위에 고정</b>: Windows PowerToys를 설치하고 미니모드 창을 선택한 뒤 <kbd>Win</kbd>+<kbd>Ctrl</kbd>+<kbd>T</kbd>(Always On Top).</li>
        <li><b>Windows 시작 시 자동 실행</b>: 설치한 앱의 바로가기를 <kbd>Win</kbd>+<kbd>R</kbd> → <code>shell:startup</code> 폴더에 복사.</li></ol>
      <p className="wk-hint"><Info size={14} /> 새 창을 열었다고 해서 최상단에 고정되는 것은 아니에요.</p></div>
    <DialogFooter><button className="button-secondary" onClick={onCopy}>주소 복사</button><button className="button-primary" onClick={onLaunch}>미니모드 열기</button></DialogFooter></DialogContent></Dialog>;
}

/* ───────── 업무 등록 ───────── */
type RegItem = { id: string; text: string; lines: string[]; selected: boolean; registered: boolean };
export function ReviewDialog({ api, memoId, onClose }: { api: WorkApi; memoId: string | null; manual?: boolean; onClose: () => void }) {
  const memo = memoId ? api.data.memos.find((m) => m.id === memoId) : undefined;
  const [projectId, setProjectId] = useState(() => memo?.projectId ?? '');
  const [items, setItems] = useState<RegItem[]>(() => {
    if (!memo) return [];
    const mine = api.data.tasks.filter((t) => t.sourceMemoIds?.includes(memo.id));
    // 화면 너비에 따른 자동 줄바꿈이 아니라 실제 줄바꿈(Enter) 기준으로만 나눈다. 빈 줄은 제외.
    return memo.content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((text) => { const registered = lineCoveredBy(text, mine); return { id: uid(), text, lines: [text], selected: !registered, registered }; });
  });
  if (!memo) return null;
  const set = (id: string, patch: Partial<RegItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const valid = items.filter((i) => i.selected && !i.registered && i.text.trim());
  const selectable = items.filter((i) => !i.registered);
  const allSelected = selectable.length > 0 && selectable.every((i) => i.selected);
  const pickedForMerge = items.filter((i) => i.selected && !i.registered);
  const merge = () => setItems((list) => {
    const ids = new Set(pickedForMerge.map((i) => i.id));
    const first = pickedForMerge[0];
    const text = pickedForMerge.map((i) => i.text.trim()).filter(Boolean).join(' / ');
    const lines = pickedForMerge.flatMap((i) => i.lines);
    return list.flatMap((i) => (i.id === first.id ? [{ ...i, text, lines, selected: true }] : ids.has(i.id) ? [] : [i]));
  });
  const register = () => {
    // 합쳐서 등록해도 원본 줄을 sourceLines로 남겨 같은 줄이 다시 등록되지 않게 한다.
    const rows = valid.map((i) => ({ ...emptyRow(projectId), title: i.text.trim(), sourceLines: i.lines }));
    if (projectId !== memo.projectId) api.setMemoProject(memo.id, projectId);
    const result = api.registerRows(memo.id, rows);
    if (result.created > 0) { onClose(); api.goProject(projectId, 'open'); }
  };
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="app-dialog wk-review"><DialogHeader><DialogTitle>업무 등록</DialogTitle>
    <DialogDescription>미완료로 관리할 업무를 선택하세요. 원본 메모는 별도로 보관됩니다.</DialogDescription></DialogHeader>
    <div className="wk-review-meta"><select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="프로젝트"><option value="">미분류</option>{selectableProjects(api.data.projects, projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <button className="wk-ghost sm" onClick={() => setItems((list) => list.map((i) => ({ ...i, selected: i.registered ? false : !allSelected })))}>{allSelected ? '전체 해제' : '전체 선택'}</button>
      <button className="wk-ghost sm" onClick={merge} disabled={pickedForMerge.length < 2}>선택 항목 합치기</button></div>
    <div className="wk-reg-list">
      {items.length === 0 && <div className="wk-empty">분리할 내용이 없어요. 아래에서 업무를 직접 추가하세요.</div>}
      {items.map((i) => <div key={i.id} className={`wk-reg-item ${i.selected && !i.registered ? '' : 'off'}`}>
        <Checkbox checked={i.selected && !i.registered} disabled={i.registered} onCheckedChange={(c) => set(i.id, { selected: c === true })} aria-label="등록 선택" />
        <textarea value={i.text} rows={1} onChange={(e) => set(i.id, { text: e.target.value })} disabled={i.registered} aria-label="업무 내용" />
        {i.registered ? <span className="wk-badge gray">등록됨</span> : <button className="wk-icon" onClick={() => setItems((list) => list.filter((x) => x.id !== i.id))} aria-label="항목 삭제"><X size={15} /></button>}
      </div>)}
    </div>
    <div className="wk-review-add"><button className="wk-secondary sm" onClick={() => setItems((list) => [...list, { id: uid(), text: '', lines: [], selected: true, registered: false }])}><Plus size={13} /> 항목 추가</button></div>
    <DialogFooter className="wk-review-footer"><button className="button-secondary" onClick={() => { api.markReference(memo.id); onClose(); }}>참고용 메모로 보관</button><button className="button-primary" onClick={register} disabled={valid.length === 0}>미완료 업무 {valid.length}건 등록</button></DialogFooter>
  </DialogContent></Dialog>;
}

/* ───────── 업무 상세 ───────── */
export function TaskDetailDialog({ api, taskKey, onClose }: { api: WorkApi; taskKey: string; onClose: () => void }) {
  const v = api.views.find((x) => x.key === taskKey);
  const [f, setF] = useState({ title: '', projectId: '', status: '미착수' as TaskStatus, owner: '', collaborators: '', requestedAt: '', dueDate: '', nextCheckDate: '', followUp: '' });
  const [note, setNote] = useState('');
  const [nextCheck, setNextCheck] = useState('');
  const loaded = useRef('');
  useEffect(() => {
    if (!v || loaded.current === taskKey) return;
    loaded.current = taskKey;
    setF({ title: v.title, projectId: v.projectId, status: v.status, owner: v.owner ?? '', collaborators: v.collaborators ?? '', requestedAt: v.requestedAt ?? '', dueDate: v.dueDate ?? '', nextCheckDate: v.nextCheckDate ?? '', followUp: v.followUp ?? '' });
    setNote(''); setNextCheck('');
  }, [v, taskKey]);
  if (!v) return null;
  const sources = (v.sourceMemoIds ?? []).map((id) => api.data.memos.find((m) => m.id === id));
  const set = <K extends keyof typeof f>(key: K, value: (typeof f)[K]) => setF((cur) => ({ ...cur, [key]: value }));
  const quick = (days: number) => setNextCheck(addDays(api.today, days));
  const save = () => {
    if (!f.title.trim()) return;
    api.updateTask(v.key, { title: f.title.trim(), ...(v.ref.kind === 'task' ? { projectId: f.projectId } : {}), owner: f.owner.trim() || undefined, collaborators: f.collaborators.trim() || undefined, requestedAt: f.requestedAt || undefined, dueDate: f.dueDate || undefined, nextCheckDate: f.nextCheckDate || undefined, followUp: f.followUp.trim() || undefined }, f.status);
    onClose();
  };
  const history = [...(v.events ?? [])].reverse().slice(0, 8);
  const eventLabel = (e: NonNullable<TaskView['events']>[number]) => e.kind === 'created' ? '등록' : e.kind === 'done' ? '완료' : e.kind === 'undone' ? '완료 해제' : e.kind === 'check' ? `확인${e.note ? `: ${e.note}` : ''}` : `상태 → ${e.status}`;
  const at = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="app-dialog wk-detail-dialog"><DialogHeader><DialogTitle>업무 상세</DialogTitle><DialogDescription>{v.projectName} · 등록 {v.createdDate}{v.completed && v.completedAt ? ` · 완료 ${dateKey(v.completedAt)}` : ''}</DialogDescription></DialogHeader>
    <div className="wk-form">
      <label className="full">업무명<input className="dialog-input" value={f.title} onChange={(e) => set('title', e.target.value)} /></label>
      {v.ref.kind === 'task' && <label>프로젝트<select value={f.projectId} onChange={(e) => set('projectId', e.target.value)}><option value="">미분류</option>{selectableProjects(api.data.projects, f.projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>상태<select value={f.status} onChange={(e) => set('status', e.target.value as TaskStatus)}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
      <label>담당자<input value={f.owner} onChange={(e) => set('owner', e.target.value)} /></label>
      <label>협업자<input value={f.collaborators} onChange={(e) => set('collaborators', e.target.value)} /></label>
      <label>요청일<input type="date" value={f.requestedAt} onChange={(e) => set('requestedAt', e.target.value)} /></label>
      <label>마감일<input type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></label>
      <label>다음 확인일<input type="date" value={f.nextCheckDate} onChange={(e) => set('nextCheckDate', e.target.value)} /></label>
      <label className="full">후속 확인 내용<input value={f.followUp} onChange={(e) => set('followUp', e.target.value)} placeholder="예: 수정 배포 여부 확인" /></label>
    </div>
    {!v.completed && <div className="wk-check-box"><strong>확인 처리 <small>(완료가 아니라 “확인했다”는 기록이에요)</small></strong>
      <div className="wk-check-line"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="확인 내용 (예: 아직 개발 중이라고 답변받음)" aria-label="확인 내용" /><input type="date" value={nextCheck} onChange={(e) => setNextCheck(e.target.value)} aria-label="다음 확인일" /></div>
      <div className="wk-check-line"><span className="wk-quickdates"><button onClick={() => quick(1)}>내일</button><button onClick={() => quick(3)}>3일 후</button><button onClick={() => quick(7)}>다음 주</button></span><button className="wk-primary sm" onClick={() => { api.checkTask(v.key, note, nextCheck); set('nextCheckDate', nextCheck); setNote(''); setNextCheck(''); }}>확인 처리</button></div>
      {v.lastCheckedAt && <small>마지막 확인일 {v.lastCheckedAt}</small>}</div>}
    {sources.length > 0 && <div className="wk-sources"><strong>원본 메모</strong>{sources.map((m, i) => <pre key={m?.id ?? i}>{m ? m.content : '삭제된 메모예요.'}</pre>)}</div>}
    {history.length > 0 && <div className="wk-history"><strong>이력</strong>{history.map((e, i) => <div key={i}><time>{at(e.at)}</time><span>{eventLabel(e)}</span></div>)}</div>}
    <DialogFooter>{v.editable && <button className="button-secondary danger" onClick={() => { api.deleteTask(v.key); onClose(); }}>삭제</button>}<button className="button-secondary" onClick={onClose}>닫기</button><button className="button-primary" onClick={save}>저장</button></DialogFooter>
  </DialogContent></Dialog>;
}
