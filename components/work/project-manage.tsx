'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { isClosed, projectColor, type Project } from '@/lib/work-model';

/** 하단 프로젝트 메뉴: 진행 중 / 종료 탭으로 전체 프로젝트를 관리한다. */
export function ProjectManageView({ projects, counts, onOpen, onClose, onResume }: { projects: Project[]; counts: Map<string, number>; onOpen: (id: string) => void; onClose: (p: Project) => void; onResume: (p: Project) => void }) {
  const [tab, setTab] = useState<'active' | 'closed'>('active');
  const active = projects.filter((p) => !isClosed(p));
  const closed = projects.filter((p) => isClosed(p));
  const list = tab === 'active' ? active : closed;
  return <section className="wk-view proj-manage">
    <div className="wk-tabs project-tabs">
      <button className={tab === 'active' ? 'active' : ''} onClick={() => setTab('active')}>진행 중 <b>{active.length}</b></button>
      <button className={tab === 'closed' ? 'active' : ''} onClick={() => setTab('closed')}>종료 <b>{closed.length}</b></button>
    </div>
    {list.length ? <div className="proj-manage-list">{list.map((p) => <div key={p.id} className="proj-manage-row" style={{ '--pc': projectColor(p) } as React.CSSProperties}>
      <button className="proj-manage-open" onClick={() => onOpen(p.id)}><i className="proj-dot" /><span className="proj-manage-name">{p.name}</span>{tab === 'active' && <small>{counts.get(p.id) || ''}</small>}<ChevronRight size={15} /></button>
      {tab === 'active' ? <button className="proj-text-btn" onClick={() => onClose(p)}>종료</button> : <button className="proj-text-btn" onClick={() => onResume(p)}>재개</button>}
    </div>)}</div> : <div className="wk-empty">{tab === 'active' ? '진행 중인 프로젝트가 없어요.' : '종료된 프로젝트가 없어요.'}</div>}
  </section>;
}
