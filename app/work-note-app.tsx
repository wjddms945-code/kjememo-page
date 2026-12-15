'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Clipboard, Cloud, CloudOff, Copy, FileText, FolderOpen, Home as HomeIcon, Inbox, ListChecks, LogOut, MoreHorizontal, PictureInPicture2, Plus, RefreshCw, Sparkles } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import {
  activeProjects, firstActiveId, isClosed, orderProjects, pickNewColor, projectColor, PROJECT_COLORS, applyOrder, buildViews, byPriority, memoLabel, removeTaskByKey, toggleStarOrder, checkPatch, computeStats, dateKey, mergeAppData, normalizeData, patchTask, registerRows, statusPatch, completePatch, todayKey, uid, validAppData,
  type AppData, type DailySummary, type Memo, type Project, type TaskFilter, type TaskPatch, type TaskView, type TodoItem,
} from '@/lib/work-model';
import { ProjectGrip, useProjectReorder } from '@/components/work/project-order';
import { ProjectManageView } from '@/components/work/project-manage';
import { HomeView, MemoCard, MemoInboxView, MiniHelpDialog, MiniView, ReportView, ReviewDialog, TaskDetailDialog, TaskList, TodosView, type WorkApi } from '@/components/work/work-ui';

type AppView = 'home' | 'todos' | 'project' | 'memos' | 'report' | 'projects';
type AppMode = 'full' | 'mini';

const STORAGE_KEY = 'quick-work-notes:v1';
const SYNC_META_KEY = 'quick-work-notes:sync:v1';
const MINI_WINDOW = 'work-note-mini';
type SyncStatus = 'local' | 'connecting' | 'syncing' | 'synced' | 'offline' | 'error';
type SyncMeta = { userId?: string; dirty: boolean; lastSyncedAt?: string };
const iso = (date: string, time: string) => `${date}T${time}:00+09:00`;
const sampleSummary = `[현재 상황]
Azure 이관 이후 GNB 개발 진행을 권장받았으며,
디자인 결과 확인 후 개발 일정을 산정하기로 함.

[결정 사항]
- Azure 이관 완료 후 GNB 작업 진행

[진행 사항]
- [x] 개발팀 작업 방향 확인
- [x] 디자인팀에 현재 시안 전달

[다음 할 일]
- [ ] 디자인 결과물 확인
- [ ] 개발 일정 재확인
- [ ] 대표님 추가 의견 확인

[메모]
디자인 결과 도착 시 범위 확정 후 개발자에게 일정 다시 요청`;

function parseSummary(rawText: string, previous?: DailySummary) {
  const aliases: Record<string, string> = { '현재 상황': 'currentStatus', 현재상황: 'currentStatus', '결정 사항': 'decisions', 결정사항: 'decisions', '진행 사항': 'progress', 진행사항: 'progress', '다음 할 일': 'nextActions', 다음할일: 'nextActions', 메모: 'note' };
  const sections: Record<string, string[]> = { currentStatus: [], decisions: [], progress: [], nextActions: [], note: [] };
  let current: string | null = null;
  rawText.replace(/\r\n/g, '\n').split('\n').forEach((line) => {
    const match = line.trim().match(/^\[\s*([^\]]+?)\s*\]\s*$/);
    if (match) current = aliases[match[1].replace(/\s+/g, ' ').trim()] ?? null;
    else if (current) sections[current].push(line);
  });
  const text = (lines: string[]) => lines.join('\n').trim();
  const list = (lines: string[]) => lines.map((line) => line.trim().replace(/^[-*•]\s*/, '').trim()).filter(Boolean);
  const oldTodos = [...(previous?.progress ?? []), ...(previous?.nextActions ?? [])];
  const todos = (lines: string[], defaultCompleted: boolean) => list(lines).map((line) => {
    const checked = line.match(/^\[([xX ])\]\s*(.*)$/);
    const itemText = checked ? checked[2].trim() : line;
    const old = oldTodos.find((item) => item.text === itemText);
    return { ...old, id: old?.id ?? uid(), text: itemText, completed: old?.completed ?? (checked ? checked[1].toLowerCase() === 'x' : defaultCompleted) } as TodoItem;
  });
  return { currentStatus: text(sections.currentStatus), decisions: list(sections.decisions), progress: todos(sections.progress, true), nextActions: todos(sections.nextActions, false), note: text(sections.note) };
}

const initialData = (): AppData => {
  const projects = ['GNB 리뉴얼', 'AI 검색', '앱 메인 리뉴얼', '강의쉐어', '알림장', '기타 업무'].map((name, index) => ({ id: `project-${index + 1}`, name, createdAt: iso('2026-08-28', `09:0${index}`) }));
  const rows = [
    ['memo-1', '2026-09-03', '14:27', '개발팀 확인. Azure 이관 후 진행 추천받음.\n이관 완료 후 GNB 작업 진행하는 방향이 좋다고 함.'],
    ['memo-2', '2026-09-03', '14:18', '디자인팀에 현재 버전 시안 전달 요청함.\n결과물 확인 후 개발 일정 다시 받기로 함.'],
    ['memo-3', '2026-09-03', '14:02', '결과물 받으면 프로그램/월간유아/쇼핑몰 위치 변경 포함\n전체 GNB 수정 범위 다시 확인할 예정.'],
    ['memo-4', '2026-09-03', '13:40', '2026-09-03 13:17 [김나영] 지예프로님이 채림프로님한테 전달(?) 하신대요\n2026-09-03 13:17 [김정은] 네엡 감사합니다!\n2026-09-03 13:17 [김나영] 뭘 전달하신다는 건지는 모르겠지만...\n2026-09-03 13:18 [김정은] 아하 넵넵\n2026-09-03 13:22 [김정은] 파트장님 근데 캐릭터 버전 확인 가능할까요?'],
    ['memo-5', '2026-09-02', '16:12', '대표님 GNB 추가 의견 확인 필요'],
    ['memo-6', '2026-09-02', '11:05', '기획안에서 메뉴 순서가 바뀐 부분 표시해두기'],
    ['memo-7', '2026-09-01', '17:40', '개발은 Azure 이관 후 진행하는 방향으로 다시 확인'],
  ];
  const memos = rows.map(([id, date, time, content]) => ({ id, projectId: projects[0].id, content, createdAt: iso(date, time), updatedAt: iso(date, time) }));
  const parsed = parseSummary(sampleSummary);
  return { projects, memos, tasks: [], summaries: [{ id: 'summary-1', projectId: projects[0].id, date: '2026-09-03', rawText: sampleSummary, ...parsed, createdAt: iso('2026-09-03', '15:00'), updatedAt: iso('2026-09-03', '15:00') }] };
};

const formatTime = (value: string) => new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
const formatDateTitle = (date: string) => { const value = new Date(`${date}T12:00:00`); return `${value.getMonth() + 1}월 ${value.getDate()}일 (${new Intl.DateTimeFormat('ko-KR', { weekday: 'short' }).format(value).replace('요일', '')})`; };


const readSyncMeta = (): SyncMeta => {
  try { return JSON.parse(localStorage.getItem(SYNC_META_KEY) ?? '{"dirty":false}') as SyncMeta; }
  catch { return { dirty: false }; }
};
const writeSyncMeta = (meta: SyncMeta) => localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
/** 저장소의 최신 데이터를 읽는다. 다른 창이 먼저 저장한 변경을 덮어쓰지 않기 위해 모든 수정의 기준으로 사용한다. */
const readStoredData = (): AppData | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return validAppData(parsed) ? normalizeData(parsed) : null;
  } catch { return null; }
};
/** 원격 데이터 적용. 구버전이 저장한 데이터에 tasks가 없으면 이 기기의 업무 목록을 유지한다. */
const adoptRemote = (local: AppData | null, remote: Parameters<typeof normalizeData>[0]): AppData => ({ ...normalizeData(remote), tasks: remote.tasks ?? local?.tasks ?? [] });
const makeMemo = (content: string, projectId: string): Memo => { const now = new Date().toISOString(); return { id: uid(), projectId, content, createdAt: now, updatedAt: now, organize: 'unorganized' }; };
const appUrl = (mini: boolean) => `${window.location.origin}${window.location.pathname}${mini ? '?mode=mini' : ''}`;

const EMPTY_PROJECTS: Project[] = [];
export default function Home() {
  const [data, setData] = useState<AppData | null>(null);
  const [mode, setMode] = useState<AppMode>('full');
  const [appView, setAppView] = useState<AppView>('home');
  const [selectedProjectId, setSelectedProjectId] = useState('project-1');
  const [draft, setDraft] = useState('');
  const [openDates, setOpenDates] = useState<Set<string>>(new Set(['2026-09-03']));
  const [openSummaries, setOpenSummaries] = useState<Set<string>>(new Set(['2026-09-03']));
  const [expandedMemos, setExpandedMemos] = useState<Set<string>>(new Set());
  const [todoProjectFilter, setTodoProjectFilter] = useState<string | null>(null);
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [review, setReview] = useState<{ memoId: string; manual: boolean } | null>(null);
  const [miniHelpOpen, setMiniHelpOpen] = useState(false);
  const [, setTick] = useState(0);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [dialog, setDialog] = useState<'project' | 'memo' | 'summary' | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectColorDraft, setProjectColorDraft] = useState(PROJECT_COLORS[0]);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingMemoId, setEditingMemoId] = useState<string | null>(null);
  const [memoText, setMemoText] = useState('');
  const [memoProjectId, setMemoProjectId] = useState('');
  const [summaryDate, setSummaryDate] = useState('');
  const [summaryText, setSummaryText] = useState('');
  const [closeTarget, setCloseTarget] = useState<{ id: string; name: string; open: number } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'project' | 'memo' | 'summary' | 'task'; id: string; label: string } | null>(null);
  const [toast, setToast] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(isSupabaseConfigured ? 'connecting' : 'local');
  const [syncDialogOpen, setSyncDialogOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const selectedProjectRef = useRef(selectedProjectId);
  const dataRef = useRef<AppData | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const initialSyncUserRef = useRef<string | null>(null);
  const syncingUserRef = useRef<string | null>(null);
  const uploadTimerRef = useRef<number | null>(null);
  const [projectTab, setProjectTab] = useState<'memos' | 'open' | 'done' | 'ref'>('memos');

  const pushState = useCallback(async (userId: string) => {
    const client = getSupabaseClient();
    const payload = dataRef.current;
    if (!client || !payload || !navigator.onLine) { setSyncStatus('offline'); return; }
    const snapshot = JSON.stringify(payload);
    setSyncStatus('syncing');
    const { data: saved, error } = await client
      .from('app_states')
      .upsert({ user_id: userId, payload }, { onConflict: 'user_id' })
      .select('updated_at')
      .single();
    if (error) { setSyncStatus('error'); throw error; }
    if (snapshot === JSON.stringify(dataRef.current)) {
      writeSyncMeta({ userId, dirty: false, lastSyncedAt: saved.updated_at });
      setSyncStatus('synced');
    }
  }, []);

  const queueUpload = useCallback((userId: string, delay = 800) => {
    if (uploadTimerRef.current !== null) window.clearTimeout(uploadTimerRef.current);
    if (!navigator.onLine) { setSyncStatus('offline'); return; }
    setSyncStatus('syncing');
    uploadTimerRef.current = window.setTimeout(() => {
      uploadTimerRef.current = null;
      void pushState(userId).catch(() => undefined);
    }, delay);
  }, [pushState]);

  const persist = useCallback((next: AppData) => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { return false; }
    dataRef.current = next;
    setData(next);
    return true;
  }, []);

  /** 모든 사용자 변경은 여기로: 최신 저장본 읽기 → 변경 적용 → 즉시 저장 → 동기화 예약. 실제로 저장됐을 때만 true. */
  const commit = useCallback((updater: (current: AppData) => AppData) => {
    const base = readStoredData() ?? dataRef.current;
    if (!base) return false;
    const next = updater(base);
    if (next === base) return true;
    if (!persist(next)) { setToast('저장하지 못했어요. 다시 시도해주세요.'); return false; }
    const activeSession = sessionRef.current;
    const previous = readSyncMeta();
    writeSyncMeta({ ...previous, userId: activeSession?.user.id ?? previous.userId, dirty: true });
    if (activeSession && initialSyncUserRef.current === activeSession.user.id) queueUpload(activeSession.user.id);
    return true;
  }, [persist, queueUpload]);

  useEffect(() => {
    const mini = new URLSearchParams(window.location.search).get('mode') === 'mini';
    setMode(mini ? 'mini' : 'full');
    if (mini) document.title = '업무노트 미니';
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = mini ? 'manifest-mini.webmanifest' : 'manifest.webmanifest';
    document.head.appendChild(manifest);
    let loaded = readStoredData();
    if (!loaded) {
      // 읽을 수 없는 저장본이 있으면 샘플로 덮어쓰기 전에 원문을 보관한다.
      try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) localStorage.setItem(`${STORAGE_KEY}:backup`, raw); } catch { /* ignore */ }
      loaded = initialData();
    }
    dataRef.current = loaded;
    setData(loaded);
    setSelectedProjectId(firstActiveId(loaded.projects));
    return () => { manifest.remove(); };
  }, []);
  useEffect(() => {
    // 같은 브라우저의 다른 창(전체 화면 ↔ 미니모드) 변경 반영. 업로드는 변경한 창이 담당한다.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      const next = readStoredData();
      if (!next) return;
      dataRef.current = next;
      setData(next);
    };
    const refresh = () => setTick((value) => value + 1);
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('storage', onStorage); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => { if (syncStatus === 'error') setToast('이 기기에 저장되었어요. 동기화 상태를 확인해주세요.'); }, [syncStatus]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 2600); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);
  useEffect(() => { selectedProjectRef.current = selectedProjectId; }, [selectedProjectId]);


  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) { setSyncStatus('local'); return; }
    let active = true;
    const finishSession = (nextSession: Session | null) => {
      if (!active) return;
      sessionRef.current = nextSession;
      setSession(nextSession);
      setSyncStatus(nextSession ? 'syncing' : 'local');
    };
    void (async () => {
      const search = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const callbackError = search.get('error_description') ?? hash.get('error_description');
      const code = search.get('code');
      const accessToken = hash.get('access_token');
      const refreshToken = hash.get('refresh_token');
      const hasCallback = Boolean(callbackError || code || accessToken || refreshToken);

      if (callbackError) {
        setAuthMessage(`로그인 링크를 확인하지 못했어요: ${callbackError}`);
        setSyncDialogOpen(true);
        finishSession(null);
      } else {
        const result = code
          ? await client.auth.exchangeCodeForSession(code)
          : accessToken && refreshToken
            ? await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
            : await client.auth.getSession();
        if (result.error) {
          setAuthMessage('로그인 링크가 만료됐거나 이미 사용됐어요. 새 링크를 한 번만 받아주세요.');
          setSyncDialogOpen(true);
          finishSession(null);
        } else {
          finishSession(result.data.session);
          if (hasCallback && result.data.session) {
            setAuthMessage('');
            setSyncDialogOpen(false);
            setToast('로그인됐어요. 기록을 동기화합니다.');
          }
        }
      }
      if (hasCallback) window.history.replaceState({}, document.title, window.location.pathname);
    })().catch(() => {
      setAuthMessage('로그인 정보를 저장하지 못했어요. 새 링크를 한 번만 받아주세요.');
      setSyncDialogOpen(true);
      finishSession(null);
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      window.setTimeout(() => {
        if (!active) return;
        sessionRef.current = nextSession;
        setSession(nextSession);
        if (!nextSession) {
          initialSyncUserRef.current = null;
          syncingUserRef.current = null;
          setSyncStatus('local');
        }
      }, 0);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session || !data || initialSyncUserRef.current === session.user.id || syncingUserRef.current === session.user.id) return;
    const client = getSupabaseClient();
    if (!client) return;
    syncingUserRef.current = session.user.id;
    setSyncStatus('syncing');
    void (async () => {
      const { data: remoteRow, error } = await client
        .from('app_states')
        .select('payload, updated_at')
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (error) throw error;
      // 조회하는 동안 작성된 내용이 사라지지 않도록 응답을 받은 뒤의 최신 상태를 기준으로 판단한다.
      const stored = readStoredData();
      // 저장된 적 없는(샘플만 보이는) 기기는 서버의 실제 데이터를 그대로 받아오고 샘플은 올리지 않는다.
      const pristine = !stored;
      const local = stored ?? dataRef.current ?? data;
      const meta = readSyncMeta();

      let next = local;
      let shouldUpload = !remoteRow;
      if (remoteRow && validAppData(remoteRow.payload)) {
        if (meta.userId === session.user.id) {
          if (meta.dirty) shouldUpload = true;
          else next = adoptRemote(local, remoteRow.payload);
        } else if (pristine) next = adoptRemote(null, remoteRow.payload);
        else {
          next = mergeAppData(local, normalizeData(remoteRow.payload));
          shouldUpload = JSON.stringify(next) !== JSON.stringify(remoteRow.payload);
        }
      }

      initialSyncUserRef.current = session.user.id;
      if (JSON.stringify(next) !== JSON.stringify(dataRef.current)) {
        persist(next);
        if (!next.projects.some((item) => item.id === selectedProjectRef.current)) setSelectedProjectId(firstActiveId(next.projects));
      }
      if (shouldUpload) await pushState(session.user.id);
      else {
        writeSyncMeta({ userId: session.user.id, dirty: false, lastSyncedAt: remoteRow?.updated_at });
        setSyncStatus('synced');
      }
    })().catch(() => setSyncStatus('error')).finally(() => { syncingUserRef.current = null; });
  }, [data, persist, pushState, session]);

  useEffect(() => {
    if (!session) return;
    const client = getSupabaseClient();
    if (!client) return;
    const channel = client
      .channel(`app-state:${session.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_states', filter: `user_id=eq.${session.user.id}` }, (event) => {
        const row = event.new as { payload?: unknown; updated_at?: string };
        if (!validAppData(row.payload)) return;
        const meta = readSyncMeta();
        const next = adoptRemote(dataRef.current, row.payload);
        if (meta.dirty || JSON.stringify(next) === JSON.stringify(dataRef.current)) return;
        persist(next);
        if (selectedProjectRef.current && !next.projects.some((item) => item.id === selectedProjectRef.current)) setSelectedProjectId(firstActiveId(next.projects));
        writeSyncMeta({ userId: session.user.id, dirty: false, lastSyncedAt: row.updated_at });
        setSyncStatus('synced');
      })
      .subscribe((status) => { if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setSyncStatus('error'); });
    return () => { void client.removeChannel(channel); };
  }, [persist, session]);

  useEffect(() => {
    const online = () => {
      const activeSession = sessionRef.current;
      const current = dataRef.current;
      if (activeSession && current) queueUpload(activeSession.user.id, 0);
      else setSyncStatus('local');
    };
    const offline = () => setSyncStatus('offline');
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      if (uploadTimerRef.current !== null) window.clearTimeout(uploadTimerRef.current);
    };
  }, [queueUpload]);

  useEffect(() => {
    const context = (document as Document & { modelContext?: { registerTool: (tool: unknown, options?: { signal?: AbortSignal }) => void | Promise<void> } }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const register = context.registerTool({
      name: 'create_work_memo',
      title: '업무 기록 추가',
      description: '현재 선택된 프로젝트에 원문 그대로 새 업무 기록을 추가합니다.',
      inputSchema: { type: 'object', properties: { content: { type: 'string', minLength: 1 } }, required: ['content'], additionalProperties: false },
      annotations: { readOnlyHint: false, untrustedContentHint: true },
      execute(input: unknown) {
        const content = typeof input === 'object' && input !== null && 'content' in input ? (input as { content?: unknown }).content : undefined;
        if (typeof content !== 'string' || !content.trim()) throw new Error('content는 비어 있지 않은 문자열이어야 합니다.');
        const projectId = selectedProjectRef.current;
        const memo = makeMemo(content, projectId);
        const now = memo.createdAt;
        if (!commit((current) => ({ ...current, memos: [...current.memos, memo] }))) throw new Error('저장하지 못했습니다.');
        setOpenDates((current) => new Set(current).add(dateKey(now)));
        return { status: 'created', projectId, date: dateKey(now) };
      },
    }, { signal: lifecycle.signal });
    void Promise.resolve(register).catch(() => undefined);
    return () => lifecycle.abort();
  }, [commit]);

  const project: Project | undefined = selectedProjectId === '' ? { id: '', name: '미분류', createdAt: '' } : data?.projects.find((item) => item.id === selectedProjectId);
  const projectMemos = useMemo(() => (data?.memos ?? []).filter((memo) => memo.projectId === selectedProjectId), [data, selectedProjectId]);
  const grouped = useMemo(() => { const map = new Map<string, Memo[]>(); projectMemos.forEach((memo) => { const key = dateKey(memo.createdAt); map.set(key, [...(map.get(key) ?? []), memo]); }); return [...map.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, memos]) => ({ date, memos: memos.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) })); }, [projectMemos]);
  const latestSummaries = useMemo(() => {
    const summaries = new Map<string, DailySummary>();
    (data?.summaries ?? []).forEach((summary) => {
      const key = `${summary.projectId}:${summary.date}`;
      const current = summaries.get(key);
      if (!current || summary.updatedAt >= current.updatedAt) summaries.set(key, summary);
    });
    return [...summaries.values()];
  }, [data]);
  const selectedSummariesByDate = useMemo(() => new Map(latestSummaries.filter((summary) => summary.projectId === selectedProjectId).map((summary) => [summary.date, summary])), [latestSummaries, selectedProjectId]);
  const views = useMemo(() => (data ? buildViews(data) : []), [data]);
  const today = todayKey();
  const stats = useMemo(() => computeStats(views, data?.memos ?? [], today), [data, today, views]);
  const projectTodoCounts = useMemo(() => {
    const counts = new Map<string, number>();
    views.forEach((item) => { if (!item.completed) counts.set(item.projectId, (counts.get(item.projectId) ?? 0) + 1); });
    return counts;
  }, [views]);
  const projectDone = useMemo(() => views.filter((item) => item.completed && item.projectId === selectedProjectId).sort((x, y) => (y.completedAt ?? '').localeCompare(x.completedAt ?? '')), [selectedProjectId, views]);
  const projectRef = useMemo(() => (data?.memos ?? []).filter((memo) => memo.projectId === selectedProjectId && memoLabel(memo) === '참고용').sort((x, y) => y.createdAt.localeCompare(x.createdAt)), [data, selectedProjectId]);
  const unresolved = useMemo(() => views.filter((item) => !item.completed && item.projectId === selectedProjectId).sort(byPriority(today)), [selectedProjectId, today, views]);
  const reorder = useProjectReorder(activeProjects(data?.projects ?? EMPTY_PROJECTS), (ids) => commit((current) => ({ ...current, projects: orderProjects(current.projects, ids) })));
  if (!data) return <main className="loading">업무 노트를 여는 중…</main>;

  const updateData = commit;
  const flash = (message: string) => setToast(message);
  const patchMemo = (memoId: string, patch: Partial<Memo>) => commit((current) => ({ ...current, memos: current.memos.map((memo) => memo.id === memoId ? { ...memo, ...patch, updatedAt: new Date().toISOString() } : memo) }));
  const addMemo = (content: string, projectId: string) => { const memo = makeMemo(content, projectId); return commit((current) => ({ ...current, memos: [...current.memos, memo] })) ? memo : null; };
  const saveMemo = () => { if (!draft.trim()) return; const memo = addMemo(draft, selectedProjectId); if (!memo) return; setDraft(''); setOpenDates((current) => new Set(current).add(dateKey(memo.createdAt))); requestAnimationFrame(() => inputRef.current?.focus()); flash('메모가 저장되었습니다.'); };
  const openProjectDialog = (item?: Project) => { setEditingProjectId(item?.id ?? null); setProjectName(item?.name ?? ''); setProjectColorDraft(item ? projectColor(item) : pickNewColor(dataRef.current?.projects ?? [])); setDialog('project'); };
  const saveProject = () => { const name = projectName.trim(); if (!name) return; if (editingProjectId) updateData((current) => ({ ...current, projects: current.projects.map((item) => item.id === editingProjectId ? { ...item, name, color: projectColorDraft } : item) })); else { const id = uid(); updateData((current) => ({ ...current, projects: [...current.projects, { id, name, createdAt: new Date().toISOString(), color: projectColorDraft, order: current.projects.reduce((m, p, i) => Math.max(m, (p.order ?? i) + 1), 0) }] })); setSelectedProjectId(id); setAppView('project'); } setDialog(null); };
  const openMemoDialog = (memo: Memo) => { setEditingMemoId(memo.id); setMemoText(memo.content); setMemoProjectId(memo.projectId); setDialog('memo'); };
  const saveEditedMemo = () => { if (!editingMemoId || !memoText.trim()) return; const previous = data.memos.find((memo) => memo.id === editingMemoId); const stale = previous?.organize === 'pending' && previous.content !== memoText; if (!patchMemo(editingMemoId, { content: memoText, projectId: memoProjectId, ...(stale ? { organize: 'unorganized' as const } : {}) })) return; setDialog(null); flash('수정했어요'); };
  const openSummaryDialog = (date: string) => { const summary = selectedSummariesByDate.get(date); setSummaryDate(date); setSummaryText(summary?.rawText ?? ''); setDialog('summary'); };
  const saveSummary = () => { const rawText = summaryText.trim(); if (!rawText) return; const previous = selectedSummariesByDate.get(summaryDate); const now = new Date().toISOString(); const next: DailySummary = { id: previous?.id ?? uid(), projectId: selectedProjectId, date: summaryDate, rawText, ...parseSummary(rawText, previous), createdAt: previous?.createdAt ?? now, updatedAt: now }; updateData((current) => ({ ...current, summaries: [...current.summaries.filter((item) => item.projectId !== selectedProjectId || item.date !== summaryDate), next] })); setOpenSummaries((current) => new Set(current).add(summaryDate)); setDialog(null); flash('AI 정리를 저장했어요'); };
  const setCompleted = (key: string, completed: boolean) => { if (changeTask(key, (cur, now) => completePatch(cur, completed, now))) flash(completed ? '업무가 완료 처리되었습니다.' : '업무가 미완료 상태로 변경되었습니다.'); };
  const setTodoCompleted = (summaryId: string, todoId: string, completed: boolean) => setCompleted(`L:${summaryId}:${todoId}`, completed);
  const changeTask = (key: string, make: (cur: TaskView, now: string) => TaskPatch) => {
    const ref = views.find((item) => item.key === key)?.ref;
    if (!ref) return false;
    const now = new Date().toISOString();
    return commit((current) => patchTask(current, ref, (cur) => make(cur, now), now));
  };
  const askCloseProject = (p: Project) => setCloseTarget({ id: p.id, name: p.name, open: projectTodoCounts.get(p.id) ?? 0 });
  const closeProject = () => { if (!closeTarget || closeTarget.open > 0) return; const id = closeTarget.id; commit((current) => ({ ...current, projects: current.projects.map((p) => p.id === id ? { ...p, status: 'closed' as const, closedAt: new Date().toISOString() } : p) })); setCloseTarget(null); if (selectedProjectId === id && appView === 'project') { setSelectedProjectId(firstActiveId((dataRef.current?.projects ?? []).filter((p) => p.id !== id))); setAppView('projects'); } flash('프로젝트를 종료했어요.'); };
  const resumeProject = (id: string) => { commit((current) => ({ ...current, projects: current.projects.map((p) => { if (p.id !== id) return p; const { status: _s, closedAt: _c, ...rest } = p; return rest; }) })); flash('프로젝트를 다시 시작했어요.'); };
  const openProjectView = (projectId: string, tab: 'memos' | 'open' | 'done' | 'ref' = 'memos') => { setSelectedProjectId(projectId); setProjectTab(tab); setAppView('project'); setProjectPickerOpen(false); };
  const openTodosView = (_filter: TaskFilter = 'all', projectId: string | null = null) => { setTodoProjectFilter(projectId); setAppView('todos'); setProjectPickerOpen(false); };
  const confirmDelete = () => {
    if (!deleteTarget) return;
    const { type, id } = deleteTarget;
    const ok = commit((current) => {
      if (type === 'memo') return { ...current, memos: current.memos.filter((item) => item.id !== id) };
      if (type === 'summary') return { ...current, summaries: current.summaries.filter((item) => item.id !== id) };
      if (type === 'task') return removeTaskByKey(current, id, new Date().toISOString());
      return { projects: current.projects.filter((item) => item.id !== id), memos: current.memos.filter((item) => item.projectId !== id), summaries: current.summaries.filter((item) => item.projectId !== id), tasks: current.tasks.filter((item) => item.projectId !== id) };
    });
    setDeleteTarget(null);
    if (!ok) return;
    if (type === 'project' && selectedProjectId === id) setSelectedProjectId(firstActiveId(dataRef.current?.projects ?? []));
    if (type === 'memo') setDialog(null);
    flash('삭제했어요');
  };
  const copyText = async (text: string, message: string) => { try { await navigator.clipboard.writeText(text); flash(message); } catch { flash('복사하지 못했어요'); } };
  const rawCopy = (date: string, memos: Memo[]) => { const ordered = [...memos].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()); return `[${project?.name ?? ''}]\n${date} 업무 기록\n\n${ordered.map((memo) => `${formatTime(memo.createdAt)}\n${memo.content}`).join('\n\n')}`; };
  const gptCopy = (date: string, memos: Memo[]) => `아래는 ${project?.name ?? ''} 프로젝트의 ${date} 업무 기록입니다.

업무 내용을 사실 중심으로 정리해주세요.

반드시 아래 형식을 사용해주세요.

[현재 상황]
전체 진행 상황을 1~3문장으로 요약

[결정 사항]
- 결정된 내용

[진행 사항]
- [x] 완료된 내용

[다음 할 일]
- [ ] 앞으로 해야 할 내용

[메모]
필요한 참고사항

원문에 없는 내용을 추측해서 추가하지 마세요.

--- 업무 기록 ---
${rawCopy(date, memos)}`;
  const syncLabel = !isSupabaseConfigured ? '동기화 설정 필요' : !session ? '동기화 연결' : syncStatus === 'synced' ? '동기화됨' : syncStatus === 'syncing' || syncStatus === 'connecting' ? '동기화 중' : syncStatus === 'offline' ? '오프라인 저장 중' : syncStatus === 'error' ? '동기화 확인 필요' : '이 기기에 저장됨';
  const signInWithGoogle = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setAuthBusy(true);
    setAuthMessage('');
    const redirectTo = window.location.href.split(/[?#]/)[0];
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, queryParams: { prompt: 'select_account' } },
    });
    if (error) {
      setAuthBusy(false);
      setAuthMessage(`Google 로그인을 시작하지 못했어요: ${error.message}`);
    }
  };
  const sendMagicLink = async () => {
    const address = email.trim();
    const client = getSupabaseClient();
    if (!address || !client) return;
    setAuthBusy(true);
    setAuthMessage('');
    const redirectTo = window.location.href.split(/[?#]/)[0];
    const { error } = await client.auth.signInWithOtp({ email: address, options: { emailRedirectTo: redirectTo, shouldCreateUser: false } });
    setAuthBusy(false);
    if (error) {
      const rateLimited = error.message.toLowerCase().includes('rate limit');
      setAuthMessage(rateLimited ? '메일 발송 횟수를 초과했어요. 마지막 요청 후 1시간 뒤 한 번만 다시 눌러주세요.' : `로그인 링크를 보내지 못했어요: ${error.message}`);
      return;
    }
    setResendSeconds(60);
    setAuthMessage('메일을 보냈어요. 가장 최근 메일의 로그인 링크를 한 번만 눌러주세요.');
  };
  const signOut = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setSyncDialogOpen(false);
    flash('로그아웃했어요. 기록은 이 기기에 남아 있어요.');
  };
  const syncNow = () => {
    if (!session) return;
    queueUpload(session.user.id, 0);
    flash('동기화를 시작했어요');
  };

  const openMini = () => { const opened = window.open(appUrl(true), MINI_WINDOW, 'popup=yes,width=370,height=760'); if (!opened) { flash('팝업이 차단됐어요. 이 사이트의 팝업을 허용해주세요.'); setMiniHelpOpen(true); } else opened.focus(); };
  const api: WorkApi = {
    data, views, today, mini: mode === 'mini', syncLabel,
    saveMemo: (text, projectId) => { const memo = addMemo(text, projectId); if (memo) flash('메모가 저장되었습니다.'); return !!memo; },
    deleteMemo: (memo) => setDeleteTarget({ type: 'memo', id: memo.id, label: '이 메모' }),
    toggleStar: (key) => { commit((current) => { const now = new Date().toISOString(); return applyOrder(current, toggleStarOrder(buildViews(current), key), now); }); },
    reorderTasks: (order) => { commit((current) => applyOrder(current, order, new Date().toISOString())); },
    setCompleted,
    setStatus: (key, status) => { if (changeTask(key, (cur, now) => statusPatch(cur, status, now))) flash(status === '완료' ? '업무가 완료 처리되었습니다.' : '업무 상태가 변경되었습니다.'); },
    updateTask: (key, patch, status) => { if (changeTask(key, (cur, now) => ({ ...patch, ...(status && status !== cur.status ? statusPatch(cur, status, now) : {}) }))) flash('업무 정보를 저장했어요.'); },
    checkTask: (key, note, nextCheckDate) => { if (changeTask(key, (cur, now) => checkPatch(cur, note, nextCheckDate, now))) flash('업무 확인 내역이 기록되었습니다.'); },
    deleteTask: (key) => setDeleteTarget({ type: 'task', id: key, label: '이 업무' }),
    registerRows: (memoId, rows) => {
      let result = { created: 0, updated: 0 };
      const ok = commit((current) => { const next = registerRows(current, memoId, rows, new Date().toISOString()); result = { created: next.created, updated: next.updated }; return next.created + next.updated > 0 ? next.data : current; });
      if (!ok) return { created: 0, updated: 0 };
      const count = result.created + result.updated;
      flash(count ? `미완료 업무 ${count}건이 등록되었습니다.` : '등록할 업무를 선택해주세요.');
      return result;
    },
    markReference: (memoId) => { if (patchMemo(memoId, { organize: 'done', reference: true, organizedAt: new Date().toISOString(), analysisError: undefined })) flash('참고용 메모로 정리했어요.'); },
    setMemoProject: (memoId, projectId) => { if (patchMemo(memoId, { projectId })) flash('프로젝트를 변경했어요.'); },
    editMemo: openMemoDialog,
    openDetail: setDetailKey,
    openReview: (memoId) => setReview({ memoId, manual: false }),
    openMini,
    openFull: () => { window.open(appUrl(false), 'work-note-full'); },
    openMiniHelp: () => setMiniHelpOpen(true),
    goTodos: openTodosView,
    goMemos: () => { setAppView('memos'); setProjectPickerOpen(false); },
    goProject: openProjectView,
    flash,
    copy: (text, message) => void copyText(text, message),
  };
  const hasUnassigned = data.memos.some((memo) => memo.projectId === '') || data.tasks.some((task) => task.projectId === '');
  const mobileTitle = appView === 'home' ? '홈' : appView === 'todos' ? '미완료 업무' : appView === 'memos' ? '미정리 메모' : appView === 'report' ? '업무보고' : appView === 'projects' ? '프로젝트 관리' : project?.name ?? '프로젝트 선택';

  const overlays = <>
    <Dialog open={syncDialogOpen} onOpenChange={setSyncDialogOpen}><DialogContent className="app-dialog sync-dialog"><DialogHeader><DialogTitle>기기 간 동기화</DialogTitle><DialogDescription>기록은 이 기기의 localStorage에 먼저 저장되고, 로그인하면 Supabase에도 안전하게 복사됩니다.</DialogDescription></DialogHeader>
      {!isSupabaseConfigured ? <div className="sync-info warning"><CloudOff size={18} /><div><strong>Supabase 연결 정보가 아직 없어요.</strong><p>프로젝트 URL과 공개용 키를 연결하면 동기화를 사용할 수 있어요.</p></div></div> : session ? <div className="sync-account"><div className="sync-info"><Cloud size={18} /><div><strong>{syncLabel}</strong><p>{session.user.email}</p></div></div><p className="sync-help">휴대폰과 PC에서 같은 Google 계정으로 로그인하면 같은 업무 기록이 표시됩니다.</p><DialogFooter><button className="button-secondary signout-button" onClick={() => void signOut()}><LogOut size={14} /> 로그아웃</button><button className="button-primary sync-now-button" onClick={syncNow} disabled={syncStatus === 'syncing'}><RefreshCw size={14} /> 지금 동기화</button></DialogFooter></div> : <div className="sync-login"><button className="google-login-button" onClick={() => void signInWithGoogle()} disabled={authBusy}><span className="google-mark" aria-hidden="true">G</span>{authBusy ? 'Google 연결 중…' : 'Google로 로그인'}</button><p>휴대폰과 PC에서 같은 Google 계정을 선택하세요. 한 번 연결하면 로그인 메일을 다시 받을 필요가 없어요.</p>{authMessage && <output className="auth-message">{authMessage}</output>}<details className="email-fallback"><summary>이메일 링크로 로그인</summary><div className="email-fallback-fields"><label htmlFor="sync-email">로그인 이메일</label><input id="sync-email" className="dialog-input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && resendSeconds === 0 && void sendMagicLink()} placeholder="name@example.com" /><p>Google 로그인을 사용할 수 없을 때만 이용하세요.</p><button className="button-secondary email-login-button" onClick={() => void sendMagicLink()} disabled={!email.trim() || authBusy || resendSeconds > 0}>{authBusy ? '보내는 중…' : resendSeconds > 0 ? `${resendSeconds}초 후 다시 가능` : '로그인 링크 보내기'}</button></div></details><DialogFooter><button className="button-secondary" onClick={() => setSyncDialogOpen(false)}>나중에</button></DialogFooter></div>}
    </DialogContent></Dialog>
    <Dialog open={dialog === 'project'} onOpenChange={(open) => !open && setDialog(null)}><DialogContent className="app-dialog"><DialogHeader><DialogTitle>{editingProjectId ? '프로젝트 수정' : '새 프로젝트'}</DialogTitle><DialogDescription>업무를 모아둘 프로젝트 이름을 입력하세요.</DialogDescription></DialogHeader><input className="dialog-input" autoFocus value={projectName} onChange={(e) => setProjectName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveProject()} placeholder="프로젝트 이름" /><div className="proj-colors" role="radiogroup" aria-label="프로젝트 색상">{PROJECT_COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={projectColorDraft === c} aria-label={`색상 ${c}`} className={projectColorDraft === c ? 'on' : ''} style={{ background: c }} onClick={() => setProjectColorDraft(c)} />)}</div><DialogFooter><button className="button-secondary" onClick={() => setDialog(null)}>취소</button><button className="button-primary" onClick={saveProject} disabled={!projectName.trim()}>저장</button></DialogFooter></DialogContent></Dialog>
    <Dialog open={dialog === 'memo'} onOpenChange={(open) => !open && setDialog(null)}><DialogContent className="app-dialog wide"><DialogHeader><DialogTitle>기록 수정</DialogTitle><DialogDescription>원문과 프로젝트를 수정합니다. 작성 시간은 유지돼요.</DialogDescription></DialogHeader><select className="dialog-input" value={memoProjectId} onChange={(e) => setMemoProjectId(e.target.value)} aria-label="메모 프로젝트"><option value="">미분류</option>{data.projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><textarea className="dialog-textarea" value={memoText} onChange={(e) => setMemoText(e.target.value)} rows={8} /><DialogFooter><button className="button-secondary danger" onClick={() => editingMemoId && setDeleteTarget({ type: 'memo', id: editingMemoId, label: '이 기록' })}>삭제</button><button className="button-secondary" onClick={() => setDialog(null)}>취소</button><button className="button-primary" onClick={saveEditedMemo} disabled={!memoText.trim()}>저장</button></DialogFooter></DialogContent></Dialog>
    <Dialog open={dialog === 'summary'} onOpenChange={(open) => !open && setDialog(null)}><DialogContent className="app-dialog summary-dialog"><DialogHeader><DialogTitle>{formatDateTitle(summaryDate || '2026-09-03')} AI 정리</DialogTitle><DialogDescription>ChatGPT에서 정리한 결과 전체를 그대로 붙여넣으세요. 원문 기록은 바뀌지 않아요.</DialogDescription></DialogHeader><textarea className="dialog-textarea summary-input" value={summaryText} onChange={(e) => setSummaryText(e.target.value)} placeholder={'[현재 상황]\n\n[결정 사항]\n- \n\n[진행 사항]\n- [x] \n\n[다음 할 일]\n- [ ] \n\n[메모]'} rows={18} /><DialogFooter><button className="button-secondary" onClick={() => setDialog(null)}>취소</button><button className="button-primary" onClick={saveSummary} disabled={!summaryText.trim()}>저장</button></DialogFooter></DialogContent></Dialog>
    <AlertDialog open={!!closeTarget} onOpenChange={(open) => !open && setCloseTarget(null)}><AlertDialogContent className="app-alert"><AlertDialogHeader><AlertDialogTitle>프로젝트를 종료할까요?</AlertDialogTitle><AlertDialogDescription>종료된 프로젝트는 업무 목록과 프로젝트 선택 메뉴에서 제외됩니다. 기존 업무 기록은 프로젝트 관리에서 확인할 수 있습니다.{closeTarget && closeTarget.open > 0 && <b className="close-warn">‘{closeTarget.name}’에 미완료 업무가 {closeTarget.open}건 남아 있어요. 모두 처리한 뒤 종료해 주세요.</b>}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction className="delete-button" disabled={!!closeTarget && closeTarget.open > 0} onClick={closeProject}>종료</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}><AlertDialogContent className="app-alert"><AlertDialogHeader><AlertDialogTitle>{deleteTarget?.label}을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>{deleteTarget?.type === 'project' ? '프로젝트에 속한 기록과 AI 정리, 업무도 함께 삭제되며 되돌릴 수 없어요.' : '삭제한 내용은 되돌릴 수 없어요.'}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction className="delete-button" onClick={confirmDelete}>삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    {review && <ReviewDialog api={api} memoId={review.memoId} manual={review.manual} onClose={() => setReview(null)} />}
    {detailKey && <TaskDetailDialog api={api} taskKey={detailKey} onClose={() => setDetailKey(null)} />}
    <MiniHelpDialog open={miniHelpOpen} onOpenChange={setMiniHelpOpen} miniUrl={appUrl(true)} onCopy={() => void copyText(appUrl(true), '미니모드 주소를 복사했어요')} onLaunch={openMini} />
    {toast && <div className="toast" role="status"><Check size={15} /> {toast}</div>}
  </>;

  if (mode === 'mini') return <><MiniView api={api} />{overlays}</>;

  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand-row"><span className="brand-mark" /><strong>업무 노트</strong></div>
      <button className="new-project" onClick={() => openProjectDialog()}><Plus size={16} /> 새 프로젝트</button>
      <nav className="global-nav" aria-label="업무 전체 메뉴">
        <button className={appView === 'home' ? 'active' : ''} onClick={() => setAppView('home')}><HomeIcon size={17} /><span>홈</span></button>
        <button className={appView === 'todos' && todoProjectFilter === null ? 'active' : ''} onClick={() => openTodosView()}><ListChecks size={17} /><span>미완료 업무</span><b>{stats.open}</b></button>
        <button className={appView === 'memos' ? 'active' : ''} onClick={api.goMemos}><Inbox size={17} /><span>미정리 메모</span><b>{stats.unorganized}</b></button>
        <button className={appView === 'report' ? 'active' : ''} onClick={() => setAppView('report')}><FileText size={17} /><span>업무보고</span></button>
        <div className="wk-nav-mini"><button onClick={openMini}><PictureInPicture2 size={17} /><span>미니모드</span></button><button aria-label="미니모드 안내" onClick={() => setMiniHelpOpen(true)}>?</button></div>
      </nav>
      <div className="sidebar-section-title proj-title"><span>프로젝트</span>{reorder.editing ? <button className="proj-order-btn on" onClick={reorder.done}>완료</button> : data.projects.length > 1 && <button className="proj-order-btn" onClick={reorder.start}>순서 변경</button>}</div>
      <nav className="project-list" aria-label="프로젝트 목록">{reorder.ordered.map((item) => { const count = projectTodoCounts.get(item.id) ?? 0; return <div key={item.id} data-proj-id={item.id} style={{ '--pc': projectColor(item) } as React.CSSProperties} className={`project-row ${reorder.editing ? 'reordering' : ''} ${reorder.dragId === item.id ? 'dragging' : ''} ${appView === 'project' && item.id === selectedProjectId ? 'selected' : ''}`}>
        {reorder.editing && <ProjectGrip handle={reorder.handle(item.id)} label={item.name} />}<button className="project-select" disabled={reorder.editing} onClick={() => openProjectView(item.id)}><i className="proj-dot" /><span>{item.name}</span><small>{count || ''}</small></button>
        {reorder.editing && <span className="project-more-ph" />}{!reorder.editing && <DropdownMenu><DropdownMenuTrigger className="icon-button project-more" aria-label={`${item.name} 메뉴`}><MoreHorizontal size={16} /></DropdownMenuTrigger><DropdownMenuContent align="end" className="menu-content"><DropdownMenuItem onClick={() => openProjectDialog(item)}>수정</DropdownMenuItem>{isClosed(item) ? <DropdownMenuItem onClick={() => resumeProject(item.id)}>재개</DropdownMenuItem> : <DropdownMenuItem onClick={() => askCloseProject(item)}>종료</DropdownMenuItem>}<DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget({ type: 'project', id: item.id, label: item.name })}>프로젝트 삭제</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}
      </div>; })}{hasUnassigned && <div className={`project-row ${appView === 'project' && selectedProjectId === '' ? 'selected' : ''}`}><button className="project-select" onClick={() => openProjectView('')}><span>미분류</span><small>{projectTodoCounts.get('') || ''}</small></button></div>}</nav>
      <button className={`proj-manage-link ${appView === 'projects' ? 'active' : ''}`} onClick={() => setAppView('projects')}>프로젝트 관리{data.projects.some((p) => isClosed(p)) ? ` · 종료 ${data.projects.filter((p) => isClosed(p)).length}` : ''}</button>
      <button className={`sync-button ${session ? syncStatus : 'local'}`} onClick={() => setSyncDialogOpen(true)}>{syncStatus === 'syncing' || syncStatus === 'connecting' ? <RefreshCw size={15} className="spin" /> : syncStatus === 'offline' || syncStatus === 'error' || !isSupabaseConfigured ? <CloudOff size={15} /> : <Cloud size={15} />}<span>{syncLabel}</span></button>
    </aside>

    <section className="workspace">
      <header className="mobile-header"><button className="mobile-project-button" onClick={() => setProjectPickerOpen(!projectPickerOpen)}>{mobileTitle} <ChevronDown size={16} /></button><div className="mobile-header-actions"><button className={`mobile-sync ${session ? syncStatus : 'local'}`} onClick={() => setSyncDialogOpen(true)} aria-label={syncLabel}>{syncStatus === 'syncing' || syncStatus === 'connecting' ? <RefreshCw size={18} className="spin" /> : syncStatus === 'offline' || syncStatus === 'error' || !isSupabaseConfigured ? <CloudOff size={18} /> : <Cloud size={18} />}</button><button className="mobile-add" onClick={() => openProjectDialog()} aria-label="새 프로젝트"><Plus size={19} /></button>{appView === 'project' && project?.id && <DropdownMenu><DropdownMenuTrigger className="mobile-more" aria-label="현재 프로젝트 메뉴"><MoreHorizontal size={19} /></DropdownMenuTrigger><DropdownMenuContent align="end" className="menu-content"><DropdownMenuItem onClick={() => openProjectDialog(project)}>수정</DropdownMenuItem>{isClosed(project) ? <DropdownMenuItem onClick={() => resumeProject(project.id)}>재개</DropdownMenuItem> : <DropdownMenuItem onClick={() => askCloseProject(project)}>종료</DropdownMenuItem>}<DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget({ type: 'project', id: project.id, label: project.name })}>프로젝트 삭제</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}</div>
        {projectPickerOpen && <div className="mobile-project-menu"><button className={appView === 'home' ? 'active' : ''} onClick={() => { setAppView('home'); setProjectPickerOpen(false); }}><span className="mobile-menu-label"><HomeIcon size={16} /> 홈</span></button><button className={appView === 'todos' && !todoProjectFilter ? 'active' : ''} onClick={() => openTodosView()}><span className="mobile-menu-label"><ListChecks size={16} /> 미완료 업무</span><span>{stats.open || ''}</span></button><button className={appView === 'memos' ? 'active' : ''} onClick={api.goMemos}><span className="mobile-menu-label"><Inbox size={16} /> 미정리 메모</span><span>{stats.unorganized || ''}</span></button><button className={appView === 'report' ? 'active' : ''} onClick={() => { setAppView('report'); setProjectPickerOpen(false); }}><span className="mobile-menu-label"><FileText size={16} /> 업무보고</span></button><div className="mobile-menu-divider proj-title"><span>프로젝트</span>{reorder.editing ? <button className="proj-order-btn on" onClick={reorder.done}>완료</button> : data.projects.length > 1 && <button className="proj-order-btn" onClick={reorder.start}>순서 변경</button>}</div>{reorder.ordered.map((item) => <div key={item.id} data-proj-id={item.id} style={{ '--pc': projectColor(item) } as React.CSSProperties} className={`mobile-proj-item ${reorder.dragId === item.id ? 'dragging' : ''}`}>{reorder.editing && <ProjectGrip handle={reorder.handle(item.id)} label={item.name} />}<button className={appView === 'project' && item.id === selectedProjectId ? 'active' : ''} disabled={reorder.editing} onClick={() => openProjectView(item.id)}><span className="mobile-menu-label"><i className="proj-dot" />{item.name}</span><span>{projectTodoCounts.get(item.id) || ''}</span></button></div>)}{hasUnassigned && <button className={appView === 'project' && selectedProjectId === '' ? 'active' : ''} onClick={() => openProjectView('')}>미분류<span>{projectTodoCounts.get('') || ''}</span></button>}</div>}
      </header>
      <div className="content">
        {appView === 'home' && <HomeView api={api} />}
        {appView === 'todos' && <TodosView api={api} projectId={todoProjectFilter} onProject={setTodoProjectFilter} />}
        {appView === 'memos' && <MemoInboxView api={api} />}
        {appView === 'projects' && <ProjectManageView projects={data.projects} counts={projectTodoCounts} onOpen={(id) => openProjectView(id)} onClose={askCloseProject} onResume={(p) => resumeProject(p.id)} />}
        {appView === 'report' && <ReportView api={api} />}
        {appView === 'project' && <><div className="desktop-title"><h1>{project?.name ?? '프로젝트를 만들어주세요'}</h1><p>떠오르는 내용을 그대로 남겨두세요.</p></div>
          {project && isClosed(project) && <div className="proj-closed-note"><span>종료된 프로젝트예요. 기록은 그대로 볼 수 있어요.</span><button className="proj-text-btn" onClick={() => resumeProject(project.id)}>재개</button></div>}
          {project && !isClosed(project) && projectTab === 'memos' && <div className="quick-entry"><textarea ref={inputRef} value={draft} rows={3} placeholder="메모하거나 대화를 그대로 붙여넣으세요" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); saveMemo(); } }} aria-label="빠른 업무 기록" /><div className="entry-footer"><span>Enter로 기록 · Shift + Enter로 줄바꿈</span><button onClick={saveMemo} disabled={!draft.trim()}>기록</button></div></div>}

          {project && <div className="wk-tabs project-tabs">{([['memos', '업무메모', projectMemos.length], ['open', '미완료 업무', unresolved.length], ['done', '완료 업무', projectDone.length], ['ref', '참고용 메모', projectRef.length]] as const).map(([key, label, count]) => <button key={key} className={projectTab === key ? 'active' : ''} onClick={() => setProjectTab(key)}>{label} <b>{count}</b></button>)}</div>}
          {projectTab === 'open' && <TaskList items={unresolved} api={api} empty="남은 업무가 없어요." showProject={false} />}
          {projectTab === 'done' && <TaskList items={projectDone} api={api} empty="완료한 업무가 아직 없어요." showProject={false} />}
          {projectTab === 'ref' && (projectRef.length ? <div className="wk-memo-list">{projectRef.map((memo) => <MemoCard key={memo.id} memo={memo} api={api} />)}</div> : <div className="wk-empty">참고용으로 보관한 메모가 없어요.</div>)}

          {projectTab === 'memos' && <div className="date-list">{grouped.map(({ date, memos }, index) => { const isOpen = openDates.has(date) || (index === 0 && openDates.size === 0); const summary = selectedSummariesByDate.get(date); const summaryOpen = openSummaries.has(date); return <section className="date-group" key={date}>
          <div className="date-heading"><button className="date-toggle" onClick={() => setOpenDates((current) => { const next = new Set(current); next.has(date) ? next.delete(date) : next.add(date); return next; })}>{isOpen ? <ChevronDown size={17} /> : <ChevronRight size={17} />}<span>{formatDateTitle(date)}</span><small>· {memos.length}개 기록</small></button><div className="date-actions"><button onClick={() => copyText(rawCopy(date, memos), '날짜 기록을 복사했어요')}><Copy size={14} /><span>복사</span></button><button onClick={() => copyText(gptCopy(date, memos), 'GPT용 기록을 복사했어요')}><Clipboard size={14} /><span>GPT용</span></button>{summary && <button className={summary ? 'summary-ready' : ''} onClick={() => summary ? setOpenSummaries((current) => { const next = new Set(current); next.has(date) ? next.delete(date) : next.add(date); return next; }) : openSummaryDialog(date)}><Sparkles size={14} /> AI 정리</button>}</div></div>
          {summary && summaryOpen && <div className="summary-panel"><div className="summary-panel-top"><strong>AI 정리</strong><div><button onClick={() => openSummaryDialog(date)}>편집</button><button onClick={() => setDeleteTarget({ type: 'summary', id: summary.id, label: `${formatDateTitle(date)} AI 정리` })}>삭제</button></div></div>
            {summary.currentStatus && <SummarySection title="현재 상황"><p>{summary.currentStatus}</p></SummarySection>}
            {summary.decisions.length > 0 && <SummarySection title="결정 사항"><ul>{summary.decisions.map((item, i) => <li key={i}>{item}</li>)}</ul></SummarySection>}
            {summary.progress.length > 0 && <SummarySection title="진행 사항"><div className="checked-list">{summary.progress.map((item) => <div key={item.id}><Check size={15} /><span>{item.text}</span></div>)}</div></SummarySection>}
            {summary.nextActions.length > 0 && <SummarySection title="다음 할 일"><div className="summary-todos">{summary.nextActions.map((item) => <label key={item.id} className={item.completed ? 'completed' : ''}><Checkbox checked={item.completed} onCheckedChange={(checked) => setTodoCompleted(summary.id, item.id, checked === true)} /><span>{item.text}</span></label>)}</div></SummarySection>}
            {summary.note && <SummarySection title="메모"><p>{summary.note}</p></SummarySection>}
            {!summary.currentStatus && !summary.decisions.length && !summary.progress.length && !summary.nextActions.length && !summary.note && <div className="unparsed"><p>형식을 나누어 읽지 못해 원문을 그대로 보여드려요.</p><pre>{summary.rawText}</pre></div>}
          </div>}
          {isOpen && <div className="memo-list">{memos.map((memo) => { const long = memo.content.length > 180 || memo.content.split('\n').length > 4; const expanded = expandedMemos.has(memo.id); return <article className="memo" key={memo.id}><time>{formatTime(memo.createdAt)}</time><div className="memo-body"><div className={`memo-text ${long && !expanded ? 'clamped' : ''}`}>{memo.content}</div>{memoLabel(memo) && <span className={`wk-state ${memoLabel(memo) === '등록완료' ? 'ok' : memoLabel(memo) === '참고용' ? 'legacy' : ''}`}>{memoLabel(memo)}</span>}{long && <button className="expand-button" onClick={() => setExpandedMemos((current) => { const next = new Set(current); next.has(memo.id) ? next.delete(memo.id) : next.add(memo.id); return next; })}>{expanded ? '접기' : '전체 보기'}</button>}</div><DropdownMenu><DropdownMenuTrigger className="icon-button memo-more" aria-label="기록 메뉴"><MoreHorizontal size={17} /></DropdownMenuTrigger><DropdownMenuContent align="end" className="menu-content"><DropdownMenuItem onClick={() => setReview({ memoId: memo.id, manual: false })}>업무 등록</DropdownMenuItem><DropdownMenuItem onClick={() => openMemoDialog(memo)}>수정 · 프로젝트 변경</DropdownMenuItem><DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget({ type: 'memo', id: memo.id, label: '이 기록' })}>삭제</DropdownMenuItem></DropdownMenuContent></DropdownMenu></article>; })}</div>}
          </section>; })}{project && grouped.length === 0 && <div className="empty-state"><p>아직 기록이 없어요.</p><span>위 입력창에 첫 업무를 남겨보세요.</span></div>}</div>}</>}
      </div>
    </section>

    <nav className="mobile-bottom-nav" aria-label="주요 메뉴"><button className={appView === 'home' ? 'active' : ''} onClick={() => setAppView('home')}><HomeIcon size={20} /><span>홈</span></button><button className={appView === 'todos' ? 'active' : ''} onClick={() => openTodosView()}><span className="mobile-nav-icon"><ListChecks size={20} />{stats.open > 0 && <b>{stats.open}</b>}</span><span>미완료</span></button><button className={appView === 'project' || appView === 'projects' ? 'active' : ''} onClick={() => { setProjectPickerOpen(false); setAppView('projects'); }}><FolderOpen size={20} /><span>프로젝트</span></button></nav>

    {overlays}
  </main>;
}

function SummarySection({ title, children }: { title: string; children: React.ReactNode }) { return <section className="summary-section"><h3>{title}</h3>{children}</section>; }
