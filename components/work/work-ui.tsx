'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ClipboardCopy, ExternalLink, Info, PictureInPicture2, Plus, Search, Sparkles, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AI_PRIVACY_NOTE, buildManualPrompt, parseManualResult } from '@/lib/ai';
import {
  addDays, buildReport, buildReviewRows, byPriority, computeStats, daysBetween, doneToday, emptyRow, filterViews, flagsOf, formatDaily, formatWeekly, isInboxMemo, MEMO_STATE_LABEL, memoState,
  priorityRank, shortDate, STATUSES, TASK_STALE_DAYS, FILTER_LABEL, dateKey, type AppData, type Memo, type ReviewRow, type TaskFilter, type TaskPatch, type TaskStatus, type TaskView,
} from '@/lib/work-model';

export type WorkApi = {
  data: AppData; views: TaskView[]; today: string; mini: boolean; syncLabel: string;
  saveMemo: (text: string, projectId: string) => boolean;
  analyzeText: (text: string, projectId: string) => boolean;
  analyzeMemo: (memoId: string, force?: boolean) => void;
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
  openReview: (memoId: string, manual?: boolean) => void;
  openMini: () => void;
  openFull: () => void;
  openMiniHelp: () => void;
  goTodos: (filter: TaskFilter, projectId?: string | null) => void;
  goMemos: () => void;
  goProject: (projectId: string) => void;
  flash: (message: string) => void;
  copy: (text: string, message: string) => void;
};

const STATUS_CLASS: Record<TaskStatus, string> = { 미착수: 's0', 진행중: 's1', 회신대기: 's2', 검수필요: 's3', 완료: 's4' };

/* ───────── 업무 한 줄 ───────── */
export function TaskRow({ v, api, showProject = true }: { v: TaskView; api: WorkApi; showProject?: boolean }) {
  const f = flagsOf(v, api.today);
  const badges: { text: string; tone: 'red' | 'orange' | 'blue' | 'gray' }[] = [];
  if (!v.completed) {
    if (f.dueOverdue) badges.push({ text: `마감 ${daysBetween(v.dueDate ?? api.today, api.today)}일 지연`, tone: 'red' });
    if (f.checkOverdue) badges.push({ text: `확인일 ${daysBetween(v.nextCheckDate ?? api.today, api.today)}일 경과`, tone: 'orange' });
    if (f.dueToday) badges.push({ text: '오늘 마감', tone: 'blue' });
    if (f.checkToday) badges.push({ text: '오늘 확인', tone: 'blue' });
    if (!badges.length && v.nextCheckDate) badges.push({ text: `확인 ${shortDate(v.nextCheckDate)}`, tone: 'gray' });
    if (f.age >= TASK_STALE_DAYS) badges.push({ text: v.status === '회신대기' ? `회신 ${f.age}일째` : `${f.age}일 경과`, tone: 'gray' });
    if (v.needsReview) badges.push({ text: '확인 필요', tone: 'orange' });
  }
  const urgent = f.dueOverdue || f.checkOverdue;
  return <div className={`wk-row ${v.completed ? 'is-done' : ''} ${urgent ? 'is-urgent' : ''}`}>
    <Checkbox checked={v.completed} onCheckedChange={(checked) => api.setCompleted(v.key, checked === true)} aria-label={`${v.title} 완료`} />
    <div className="wk-main">
      <div className="wk-title">{v.title}</div>
      <div className="wk-sub">
        {showProject && <span className="wk-proj">{v.projectName}</span>}
        <span className="wk-date">등록 {shortDate(v.createdDate)}</span>
        {badges.map((b) => <span key={b.text} className={`wk-badge ${b.tone}`}>{b.text}</span>)}
      </div>
    </div>
    <select className={`wk-status ${STATUS_CLASS[v.status]}`} value={v.status} onChange={(e) => api.setStatus(v.key, e.target.value as TaskStatus)} aria-label={`${v.title} 상태`}>
      {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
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
  const run = (analyze: boolean) => {
    if (!text.trim()) { api.flash('메모 내용을 입력해주세요.'); ref.current?.focus(); return; }
    const ok = analyze ? api.analyzeText(text, projectId) : api.saveMemo(text, projectId);
    if (ok) { change(''); requestAnimationFrame(() => ref.current?.focus()); }
  };
  return <section className={`wk-quick ${scope === 'mini' ? 'mini' : ''}`} aria-label="빠른 업무메모">
    <div className="wk-quick-top">
      <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="프로젝트 선택">
        <option value="">프로젝트 미선택 (미분류)</option>
        {api.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {scope === 'full' && <button className="wk-ghost" onClick={api.openMini} title="작은 창으로 열기"><PictureInPicture2 size={14} /> 미니모드</button>}
    </div>
    <textarea ref={ref} value={text} rows={scope === 'mini' ? 3 : 4} placeholder="메모하거나 대화를 그대로 붙여넣으세요. 여러 업무를 한 번에 적어도 돼요." aria-label="업무메모 입력"
      onChange={(e) => change(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); run(false); } }} />
    <div className="wk-quick-actions">
      <span>Enter 저장 · Shift+Enter 줄바꿈</span>
      <button className="wk-secondary" onClick={() => run(true)} disabled={!text.trim()}><Sparkles size={14} /> AI 업무 정리</button>
      <button className="wk-primary" onClick={() => run(false)} disabled={!text.trim()}>메모 저장</button>
    </div>
  </section>;
}

/* ───────── 미정리 메모 ───────── */
export function MemoCard({ memo, api, compact }: { memo: Memo; api: WorkApi; compact?: boolean }) {
  const state = memoState(memo);
  const [open, setOpen] = useState(false);
  const long = memo.content.length > 120 || memo.content.split('\n').length > 3;
  const when = new Date(memo.createdAt);
  const stamp = `${when.getMonth() + 1}/${when.getDate()} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
  const projectName = memo.projectId ? api.data.projects.find((p) => p.id === memo.projectId)?.name ?? '삭제된 프로젝트' : '미분류';
  return <article className={`wk-memo ${state}`}>
    <div className="wk-memo-head"><span className={`wk-state ${state}`}>{MEMO_STATE_LABEL[state]}</span><span className="wk-date">{stamp}</span>
      {compact ? <span className="wk-proj">{projectName}</span> : <select value={memo.projectId} onChange={(e) => api.setMemoProject(memo.id, e.target.value)} aria-label="프로젝트 변경"><option value="">미분류</option>{api.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
    </div>
    <div className={`wk-memo-text ${long && !open ? 'clamp' : ''}`}>{memo.content}</div>
    {long && <button className="wk-more" onClick={() => setOpen(!open)}>{open ? '접기' : '원문 전체 보기'}</button>}
    {state === 'failed' && memo.analysisError && <div className="wk-memo-error">{memo.analysisError}</div>}
    <div className="wk-memo-actions">
      {state === 'pending' ? <button className="wk-primary sm" onClick={() => api.openReview(memo.id)}>결과 확인</button>
        : state === 'analyzing' ? <button className="wk-secondary sm" disabled>분석 중…</button>
          : <button className="wk-primary sm" onClick={() => api.analyzeMemo(memo.id)}><Sparkles size={13} /> {state === 'failed' ? '다시 시도' : 'AI 업무 정리'}</button>}
      {state !== 'analyzing' && <button className="wk-secondary sm" onClick={() => api.openReview(memo.id, true)}>직접 등록</button>}
      <button className="wk-ghost sm" onClick={() => api.markReference(memo.id)}>참고용 정리완료</button>
      {!compact && <button className="wk-ghost sm" onClick={() => api.editMemo(memo)}>수정·삭제</button>}
    </div>
  </article>;
}

export function MemoInboxView({ api }: { api: WorkApi }) {
  const [tab, setTab] = useState<'new' | 'legacy'>('new');
  const [filter, setFilter] = useState<'all' | 'unorganized' | 'pending' | 'failed'>('all');
  const [legacyLimit, setLegacyLimit] = useState(20);
  const sorted = (list: Memo[]) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const inbox = sorted(api.data.memos.filter((m) => isInboxMemo(m)));
  const legacy = sorted(api.data.memos.filter((m) => memoState(m) === 'legacy'));
  const shown = inbox.filter((m) => { const s = memoState(m); return filter === 'all' || s === filter || (filter === 'unorganized' && s === 'analyzing'); });
  const count = (s: string) => inbox.filter((m) => memoState(m) === s).length;
  return <section className="wk-view">
    <header className="page-heading"><div><span className="eyebrow">업무메모</span><h1>미정리 메모</h1><p>메모만 저장하고 아직 업무 목록으로 정리하지 않은 메모예요. 날짜가 지나도 사라지지 않아요.</p></div><strong className="total-count">총 {inbox.length}건</strong></header>
    <div className="wk-tabs"><button className={tab === 'new' ? 'active' : ''} onClick={() => setTab('new')}>미정리 {inbox.length}</button><button className={tab === 'legacy' ? 'active' : ''} onClick={() => setTab('legacy')}>기존 메모 {legacy.length}</button></div>
    {tab === 'new' ? <>
      <div className="wk-chips">{([['all', '전체', inbox.length], ['unorganized', '미정리', count('unorganized') + count('analyzing')], ['pending', '등록대기', count('pending')], ['failed', '분석실패', count('failed')]] as const).map(([k, label, n]) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{label} <b>{n}</b></button>)}</div>
      {shown.length ? <div className="wk-memo-list">{shown.map((m) => <MemoCard key={m.id} memo={m} api={api} />)}</div> : <div className="wk-empty"><CheckCircle2 size={16} /> 모든 메모가 정리되었어요.</div>}
    </> : <>
      <p className="wk-hint"><Info size={14} /> 이 기능 추가 전에 작성한 메모예요. 자동으로 분석하지 않으며, 업무로 추출할 메모만 직접 골라 정리하세요.</p>
      {legacy.length ? <div className="wk-memo-list">{legacy.slice(0, legacyLimit).map((m) => <MemoCard key={m.id} memo={m} api={api} />)}</div> : <div className="wk-empty">기존 메모가 없어요.</div>}
      {legacy.length > legacyLimit && <button className="wk-secondary more" onClick={() => setLegacyLimit(legacyLimit + 30)}>더 보기 ({legacy.length - legacyLimit})</button>}
    </>}
  </section>;
}

/* ───────── 홈 ───────── */
const Kpi = ({ label, value, tone, onClick }: { label: string; value: number; tone?: string; onClick: () => void }) => <button className={`wk-kpi ${tone ?? ''}`} onClick={onClick}><span>{label}</span><strong>{value}</strong></button>;
const Chip = ({ label, value, onClick }: { label: string; value: number; onClick: () => void }) => <button className="wk-kpi-chip" onClick={onClick}>{label} <b>{value}</b></button>;

export function HomeView({ api }: { api: WorkApi }) {
  const { views, data, today } = api;
  const stats = useMemo(() => computeStats(views, data.memos, today), [views, data.memos, today]);
  const open = useMemo(() => views.filter((v) => !v.completed).sort(byPriority(today)), [views, today]);
  const focus = open.filter((v) => priorityRank(v, today) <= 3);
  const waiting = open.filter((v) => v.status === '회신대기' || v.status === '검수필요');
  const inbox = data.memos.filter((m) => isInboxMemo(m)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const done = views.filter((v) => doneToday(v, today));
  const counts = new Map<string, number>(); open.forEach((v) => counts.set(v.projectId, (counts.get(v.projectId) ?? 0) + 1));
  const projects = [...counts.entries()].map(([id, count]) => ({ id, count, name: id === '' ? '미분류' : data.projects.find((p) => p.id === id)?.name ?? '삭제된 프로젝트' })).sort((a, b) => b.count - a.count);
  const maxCount = Math.max(1, ...projects.map((p) => p.count));
  return <section className="wk-view wk-home">
    <header className="wk-home-head"><div><span className="eyebrow">오늘의 업무</span><h1>안녕하세요.</h1></div><button className="heading-action" onClick={() => api.goTodos('all')}>전체 업무 보기 <ChevronRight size={16} /></button></header>
    <div className="wk-kpis">
      <Kpi label="전체 미완료" value={stats.open} onClick={() => api.goTodos('all')} />
      <Kpi label="미정리 메모" value={stats.unorganized} tone={stats.unorganized ? 'warn' : ''} onClick={api.goMemos} />
      <Kpi label="오늘 확인할 업무" value={stats.checkToday} tone={stats.checkToday ? 'info' : ''} onClick={() => api.goTodos('checkToday')} />
      <Kpi label="확인일 경과" value={stats.overdue} tone={stats.overdue ? 'danger' : ''} onClick={() => api.goTodos('overdue')} />
    </div>
    <div className="wk-kpi-chips"><Chip label="회신대기" value={stats.waiting} onClick={() => api.goTodos('waiting')} /><Chip label="검수필요" value={stats.review} onClick={() => api.goTodos('review')} /><Chip label="오늘 완료" value={stats.doneToday} onClick={() => api.goTodos('doneToday')} /></div>

    <QuickMemo api={api} scope="full" />

    <section className="wk-section"><div className="wk-section-head"><h2>오늘 반드시 확인할 업무</h2>{focus.length > 8 && <button onClick={() => api.goTodos('all')}>전체보기 {focus.length}건 <ChevronRight size={14} /></button>}</div>
      {focus.length ? <TaskList items={focus} api={api} limit={8} empty="" /> : <div className="wk-empty"><CheckCircle2 size={16} /> {open.length ? '급하게 확인할 업무는 없어요.' : '남은 업무가 없어요.'}</div>}
    </section>

    <section className="wk-section"><div className="wk-section-head"><h2>미정리 업무메모 <b>{inbox.length}</b></h2>{inbox.length > 3 && <button onClick={api.goMemos}>전체보기 <ChevronRight size={14} /></button>}</div>
      {inbox.length ? <div className="wk-memo-list">{inbox.slice(0, 3).map((m) => <MemoCard key={m.id} memo={m} api={api} compact />)}</div> : <div className="wk-empty"><CheckCircle2 size={16} /> 모든 메모가 정리되었어요.</div>}
    </section>

    <section className="wk-section"><div className="wk-section-head"><h2>회신대기 · 검수필요 <b>{waiting.length}</b></h2>{waiting.length > 6 && <button onClick={() => api.goTodos('waiting')}>전체보기 <ChevronRight size={14} /></button>}</div>
      <TaskList items={waiting} api={api} limit={6} empty="회신을 기다리거나 검수할 업무가 없어요." />
    </section>

    <section className="wk-section"><div className="wk-section-head"><h2>프로젝트별 미완료</h2></div>
      {projects.length ? <div className="project-workload">{projects.map((p) => <button key={p.id || 'none'} onClick={() => api.goTodos('all', p.id)}><span className="workload-name">{p.name}</span><span className="workload-track"><i style={{ width: `${Math.max(10, (p.count / maxCount) * 100)}%` }} /></span><strong>{p.count}</strong><ChevronRight size={17} /></button>)}</div> : <div className="wk-empty"><CheckCircle2 size={16} /> 남은 업무가 없어요.</div>}
    </section>

    <section className="wk-section"><div className="wk-section-head"><h2>오늘 완료한 업무 <b>{done.length}</b></h2></div>
      <TaskList items={done} api={api} limit={8} empty="오늘 완료한 업무가 아직 없어요." />
    </section>
  </section>;
}

/* ───────── 미완료 업무 전체 ───────── */
export function TodosView({ api, filter, projectId, onFilter, onClearProject }: { api: WorkApi; filter: TaskFilter; projectId: string | null; onFilter: (f: TaskFilter) => void; onClearProject: () => void }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'priority' | 'oldest'>('priority');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const base = useMemo(() => filterViews(api.views, filter, api.today), [api.views, filter, api.today]);
  const stats = useMemo(() => computeStats(api.views, api.data.memos, api.today), [api.views, api.data.memos, api.today]);
  const q = search.trim().toLocaleLowerCase('ko-KR');
  const items = base.filter((v) => (projectId === null || v.projectId === projectId) && (!q || v.title.toLocaleLowerCase('ko-KR').includes(q) || v.projectName.toLocaleLowerCase('ko-KR').includes(q) || (v.owner ?? '').toLocaleLowerCase('ko-KR').includes(q)))
    .sort(sort === 'priority' ? byPriority(api.today) : (a, b) => a.createdAt.localeCompare(b.createdAt));
  const groups = new Map<string, TaskView[]>(); items.forEach((v) => groups.set(v.projectId, [...(groups.get(v.projectId) ?? []), v]));
  const order = (id: string) => { const i = api.data.projects.findIndex((p) => p.id === id); return i < 0 ? 999 : i; };
  const groupList = [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0]));
  const filters: [TaskFilter, number][] = [['all', stats.open], ['attention', stats.attention], ['overdue', stats.overdue], ['checkToday', stats.checkToday], ['waiting', stats.waiting], ['review', stats.review], ['doneToday', stats.doneToday]];
  const projectName = projectId === null ? null : projectId === '' ? '미분류' : api.data.projects.find((p) => p.id === projectId)?.name;
  return <section className="wk-view global-todos-view">
    <header className="page-heading"><div><span className="eyebrow">모든 프로젝트</span><h1>{filter === 'doneToday' ? '오늘 완료한 업무' : '미완료 업무'}</h1><p>상태 변경과 완료를 목록에서 바로 처리하세요. 미완료 업무는 완료할 때까지 사라지지 않아요.</p></div><strong className="total-count">{items.length}건</strong></header>
    <div className="wk-chips">{filters.map(([k, n]) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => onFilter(k)}>{FILTER_LABEL[k]} <b>{n}</b></button>)}</div>
    <div className="wk-toolbar"><label className="todo-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="업무·프로젝트·담당자 검색" aria-label="업무 검색" /></label><button className="wk-secondary sm" onClick={() => setSort(sort === 'priority' ? 'oldest' : 'priority')}>{sort === 'priority' ? '중요도순' : '오래된순'}</button></div>
    {projectName && <div className="active-filter"><span>{projectName}</span><button onClick={onClearProject}>전체 프로젝트 보기</button></div>}
    {groupList.length ? <div className="todo-project-groups">{groupList.map(([id, tasks]) => { const isCollapsed = collapsed.has(id); const name = tasks[0].projectName; return <section key={id || 'none'} className="todo-project-group"><button className="todo-project-heading" aria-expanded={!isCollapsed} onClick={() => setCollapsed((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; })}><span>{isCollapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}<strong>{name}</strong></span><b>{tasks.length}</b></button>{!isCollapsed && <TaskList items={tasks} api={api} empty="" showProject={false} />}</section>; })}</div>
      : <div className="wk-empty"><CheckCircle2 size={16} /> {filter === 'doneToday' ? '오늘 완료한 업무가 아직 없어요.' : stats.open === 0 ? '남은 업무가 없어요.' : '조건에 맞는 업무가 없어요.'}</div>}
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

/* ───────── 분석 결과 확인 / 수동 등록 ───────── */
export function ReviewDialog({ api, memoId, manual, onClose }: { api: WorkApi; memoId: string | null; manual: boolean; onClose: () => void }) {
  const memo = memoId ? api.data.memos.find((m) => m.id === memoId) : undefined;
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [showOrig, setShowOrig] = useState(false);
  const [paste, setPaste] = useState('');
  const [pasteError, setPasteError] = useState('');
  const initKey = useRef('');
  const suggestions = memo?.analysis?.suggestions;
  useEffect(() => {
    if (!memo) return;
    const key = `${memo.id}:${memo.analysis?.at ?? 'none'}:${manual}`;
    if (initKey.current === key) return;
    initKey.current = key;
    const built = !manual && suggestions ? buildReviewRows(memo, suggestions, api.data, api.views) : [];
    setRows(built.length || manual ? built : []);
    setShowOrig(false); setPaste(''); setPasteError('');
  }, [memo, manual, suggestions, api.data, api.views]);
  if (!memo) return null;
  const selected = rows.filter((r) => r.selected && r.action !== 'skip' && r.title.trim());
  const set = (id: string, patch: Partial<ReviewRow>) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const state = memoState(memo);
  const aiUnavailable = manual;
  const importPaste = () => {
    const parsed = parseManualResult(paste);
    if (!parsed) { setPasteError('업무를 읽지 못했어요. ChatGPT가 준 JSON 전체를 붙여넣어 주세요.'); return; }
    setPasteError('');
    setRows((list) => [...list, ...buildReviewRows(memo, parsed, api.data, api.views)]);
    setPaste('');
  };
  const register = () => {
    const result = api.registerRows(memo.id, rows);
    if (result.created + result.updated > 0) onClose();
  };
  const allSelected = rows.length > 0 && rows.every((r) => r.selected);
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="app-dialog wk-review"><DialogHeader><DialogTitle>{aiUnavailable || !suggestions ? '업무 등록' : 'AI 분석 결과 확인'}</DialogTitle>
    <DialogDescription>{aiUnavailable ? 'AI 업무 정리를 사용하려면 연결 설정이 필요해요. 아래에서 업무를 직접 추가하거나 ChatGPT 결과를 붙여넣을 수 있어요.' : '선택한 업무만 등록돼요. 내용을 고친 뒤 등록하세요. 원문에 없는 내용은 만들지 않아요.'}</DialogDescription></DialogHeader>
    <div className="wk-review-meta"><button className="wk-ghost sm" onClick={() => setShowOrig(!showOrig)}>{showOrig ? '원본 메모 접기' : '원본 메모 보기'}</button>
      <span>분석된 업무 {rows.length}건 · 선택 {selected.length}건</span>
      {rows.length > 0 && <button className="wk-ghost sm" onClick={() => setRows((list) => list.map((r) => ({ ...r, selected: !allSelected })))}>{allSelected ? '선택 해제' : '전체 선택'}</button>}
      {!aiUnavailable && state !== 'analyzing' && <button className="wk-ghost sm" onClick={() => { api.analyzeMemo(memo.id, true); onClose(); }}>다시 분석</button>}</div>
    {showOrig && <pre className="wk-orig">{memo.content}</pre>}
    <div className="wk-review-rows">
      {rows.length === 0 && <div className="wk-empty"><Info size={16} /> {suggestions && !aiUnavailable ? '등록할 업무를 찾지 못했어요. 메모를 확인해주세요.' : '등록할 업무가 없어요. 아래 버튼으로 추가하세요.'}</div>}
      {rows.map((r) => <div key={r.id} className={`wk-review-row ${r.selected ? '' : 'off'}`}>
        <div className="wk-review-line"><Checkbox checked={r.selected} onCheckedChange={(c) => set(r.id, { selected: c === true })} aria-label="등록 선택" />
          <input className="wk-title-input" value={r.title} onChange={(e) => set(r.id, { title: e.target.value })} placeholder="업무명" aria-label="업무명" />
          <button className="wk-icon" onClick={() => setRows((list) => list.filter((x) => x.id !== r.id))} aria-label="이 업무 제외"><X size={15} /></button></div>
        <div className="wk-review-fields">
          <select value={r.projectId} onChange={(e) => set(r.id, { projectId: e.target.value })} aria-label="프로젝트"><option value="">미분류</option>{api.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className={`wk-status ${STATUS_CLASS[r.status]}`} value={r.status} onChange={(e) => set(r.id, { status: e.target.value as TaskStatus })} aria-label="상태">{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <input value={r.owner} onChange={(e) => set(r.id, { owner: e.target.value })} placeholder="담당자" aria-label="담당자" />
          <input value={r.collaborators} onChange={(e) => set(r.id, { collaborators: e.target.value })} placeholder="협업자" aria-label="협업자" />
          <label>마감 <input type="date" value={r.dueDate} onChange={(e) => set(r.id, { dueDate: e.target.value })} /></label>
          <label>확인 <input type="date" value={r.nextCheckDate} onChange={(e) => set(r.id, { nextCheckDate: e.target.value })} /></label>
        </div>
        {(r.status === '회신대기' || r.status === '검수필요') && !r.nextCheckDate && <div className="wk-review-note">다음 확인일을 정해두면 놓치지 않아요. <button onClick={() => set(r.id, { nextCheckDate: addDays(api.today, 1) })}>내일</button><button onClick={() => set(r.id, { nextCheckDate: addDays(api.today, 3) })}>3일 후</button></div>}
        {r.needsReview && <div className="wk-review-note warn"><AlertTriangle size={13} /> 확인 필요: AI가 판단하기 어려운 업무예요. 내용을 확인해주세요.</div>}
        {r.evidence && <div className="wk-review-evidence">“{r.evidence}”</div>}
        {r.targetKey && <div className="wk-review-dup"><AlertTriangle size={13} /><span>{r.dupSameMemo ? '이 메모에서 이미 등록한 업무예요.' : '이미 등록된 유사 업무가 있어요. 기존 업무를 확인해주세요.'}<br /><small>{r.dupLabel}</small></span>
          <select value={r.action} onChange={(e) => set(r.id, { action: e.target.value as ReviewRow['action'], selected: e.target.value !== 'skip' })} aria-label="중복 처리"><option value="update">기존 업무 업데이트</option><option value="new">새 업무로 등록</option><option value="skip">등록 안 함</option></select></div>}
      </div>)}
    </div>
    <div className="wk-review-add"><button className="wk-secondary sm" onClick={() => setRows((list) => [...list, emptyRow(memo.projectId)])}><Plus size={13} /> 업무 직접 추가</button></div>
    {(aiUnavailable || rows.length === 0) && <details className="wk-manual"><summary>ChatGPT로 분석해서 가져오기</summary>
      <p>① 프롬프트를 복사해 ChatGPT에 붙여넣기 → ② 나온 JSON 결과를 아래에 붙여넣고 가져오기.</p>
      <button className="wk-secondary sm" onClick={() => api.copy(buildManualPrompt(memo.content, api.data.projects.map((p) => p.name), api.today), '분석용 프롬프트를 복사했어요')}><ClipboardCopy size={13} /> 프롬프트 복사</button>
      <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={4} placeholder='{"tasks":[...]}' aria-label="ChatGPT 결과" />
      {pasteError && <div className="wk-review-note warn">{pasteError}</div>}
      <button className="wk-secondary sm" onClick={importPaste} disabled={!paste.trim()}>결과 가져오기</button></details>}
    {!aiUnavailable && <p className="wk-privacy"><Info size={12} /> {AI_PRIVACY_NOTE}</p>}
    <DialogFooter className="wk-review-footer"><button className="button-secondary" onClick={() => { api.markReference(memo.id); onClose(); }}>업무 없이 참고용 정리완료</button><button className="button-secondary" onClick={onClose}>닫기</button><button className="button-primary" onClick={register} disabled={selected.length === 0}>선택한 {selected.length}건 등록</button></DialogFooter>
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
    if (v.editable && !f.title.trim()) return;
    api.updateTask(v.key, { ...(v.editable ? { title: f.title.trim(), projectId: f.projectId } : {}), owner: f.owner.trim() || undefined, collaborators: f.collaborators.trim() || undefined, requestedAt: f.requestedAt || undefined, dueDate: f.dueDate || undefined, nextCheckDate: f.nextCheckDate || undefined, followUp: f.followUp.trim() || undefined }, f.status);
    onClose();
  };
  const history = [...(v.events ?? [])].reverse().slice(0, 8);
  const eventLabel = (e: NonNullable<TaskView['events']>[number]) => e.kind === 'created' ? '등록' : e.kind === 'done' ? '완료' : e.kind === 'undone' ? '완료 해제' : e.kind === 'check' ? `확인${e.note ? `: ${e.note}` : ''}` : `상태 → ${e.status}`;
  const at = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="app-dialog wk-detail-dialog"><DialogHeader><DialogTitle>업무 상세</DialogTitle><DialogDescription>{v.projectName} · 등록 {v.createdDate}{v.completed && v.completedAt ? ` · 완료 ${dateKey(v.completedAt)}` : ''}</DialogDescription></DialogHeader>
    <div className="wk-form">
      <label className="full">업무명<input className="dialog-input" value={f.title} onChange={(e) => set('title', e.target.value)} disabled={!v.editable} /></label>
      {!v.editable && <p className="wk-hint full"><Info size={13} /> AI 정리에서 가져온 업무예요. 업무명은 해당 날짜의 AI 정리에서 수정할 수 있어요.</p>}
      {v.editable && <label>프로젝트<select value={f.projectId} onChange={(e) => set('projectId', e.target.value)}><option value="">미분류</option>{api.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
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
