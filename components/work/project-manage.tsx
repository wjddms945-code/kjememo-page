'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { ProjectGrip, useProjectReorder } from '@/components/work/project-order';
import { activeProjects, isClosed, projectColor, type Project } from '@/lib/work-model';

/** 하단 프로젝트 메뉴: 진행 중 / 종료 탭, 진행 중 목록에서 바로 순서 변경. */
export function ProjectManageView({ projects, counts, onOpen, onResume, onReorder }: { projects: Project[]; counts: Map<string, number>; onOpen: (id: string) => void; onResume: (p: Project) => void; onReorder: (ids: string[]) => void }) {
  const [tab, setTab] = useState<'active' | 'closed'>('active');
  const active = activeProjects(projects);
  const closed = projects.filter((p) => isClosed(p));
  const reorder = useProjectReorder(active, onReorder);
  const list = tab === 'active' ? reorder.ordered : closed;
  return <section className="wk-view proj-manage">
    <div className="proj-manage-top">
      <div className="wk-tabs project-tabs">
        <button className={tab === 'active' ? 'active' : ''} disabled={reorder.editing} onClick={() => setTab('active')}>진행 중 <b>{active.length}</b></button>
        <button className={tab === 'closed' ? 'active' : ''} disabled={reorder.editing} onClick={() => setTab('closed')}>종료 <b>{closed.length}</b></button>
      </div>
      {tab === 'active' && active.length > 1 && (reorder.editing ? <button className="proj-order-btn on" onClick={reorder.done}>완료</button> : <button className="proj-order-btn" onClick={reorder.start}>순서 변경</button>)}
    </div>
    {list.length ? <div className="proj-manage-list">{list.map((p) => <div key={p.id} data-proj-id={p.id} className={`proj-manage-row ${reorder.dragId === p.id ? 'dragging' : ''}`} style={{ '--pc': projectColor(p) } as React.CSSProperties}>
      <button className="proj-manage-open" disabled={reorder.editing} onClick={() => onOpen(p.id)}><i className="proj-dot" /><span className="proj-manage-name">{p.name}</span>{tab === 'active' && <small>{counts.get(p.id) || ''}</small>}{tab === 'active' && !reorder.editing && <ChevronRight size={15} />}</button>
      {tab === 'active' && reorder.editing && <ProjectGrip handle={reorder.handle(p.id)} label={p.name} />}
      {tab === 'closed' && <button className="proj-text-btn" onClick={() => onResume(p)}>재개</button>}
    </div>)}</div> : <div className="wk-empty">{tab === 'active' ? '진행 중인 프로젝트가 없어요.' : '종료된 프로젝트가 없어요.'}</div>}
  </section>;
}
