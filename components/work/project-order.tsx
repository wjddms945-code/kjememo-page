'use client';

import { useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import type { Project } from '@/lib/work-model';

/** 프로젝트 순서 변경: '순서 변경'을 누르면 핸들이 보이고, '완료'를 눌러야 저장된다. */
export function useProjectReorder(projects: Project[], save: (ids: string[]) => void) {
  const [draft, setDraft] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const editing = draft !== null;
  const ordered = draft ? [...draft.map((id) => projects.find((p) => p.id === id)).filter((p): p is Project => !!p), ...projects.filter((p) => !draft.includes(p.id))] : projects;
  const start = () => setDraft(projects.map((p) => p.id));
  const done = () => { if (draft) save(ordered.map((p) => p.id)); setDraft(null); };
  const handle = (id: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); dragRef.current = id; setDragId(id); },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const cur = dragRef.current; if (!cur) return;
      const row = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-proj-id]');
      const over = row?.dataset.projId; if (!row || !over || over === cur) return;
      const r = row.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
      setDraft((d) => {
        const ids = (d ?? ordered.map((p) => p.id)).filter((x) => x !== cur);
        const at = ids.indexOf(over) + (after ? 1 : 0);
        ids.splice(at, 0, cur);
        return ids;
      });
    },
    onPointerUp: () => { dragRef.current = null; setDragId(null); },
    onPointerCancel: () => { dragRef.current = null; setDragId(null); },
  });
  return { editing, ordered, start, done, handle, dragId };
}

export function ProjectGrip({ handle, label }: { handle: ReturnType<ReturnType<typeof useProjectReorder>['handle']>; label: string }) {
  return <button type="button" className="proj-grip" aria-label={`${label} 순서 변경 (끌어서 이동)`} {...handle}><GripVertical size={17} /></button>;
}
