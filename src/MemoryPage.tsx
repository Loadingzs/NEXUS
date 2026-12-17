import { useEffect, useMemo, useRef, useState } from 'react';
import { BrainCircuit, RefreshCw, ArrowRight } from 'lucide-react';
import type { MemorySnapshot, Project, ProjectNote } from './desktop';
import { ProjectDetails } from './ProjectsPage';
import { DEFAULT_MEMORY_VIEW, MEMORY_VIEW_KEY, normalizeMemoryText, readMemoryView, type MemoryView } from './memory-view';
import './memory.css';

const PAGE_SIZE = 20;
export default function MemoryPage({ onProjects }: { onProjects(): void }) {
  const [snapshot, setSnapshot] = useState<MemorySnapshot>({ projects: [], notes: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [view, setView] = useState(readMemoryView);
  const [storageWarning, setStorageWarning] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<{ project: Project; noteId?: string } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!selected && wasOpen.current) {
      if (opener.current?.isConnected) opener.current.focus();
      else searchInput.current?.focus();
    }
    wasOpen.current = !!selected;
  }, [selected]);
  useEffect(() => {
    try { localStorage.setItem(MEMORY_VIEW_KEY, JSON.stringify(view)); setStorageWarning(''); }
    catch { setStorageWarning('Preferências de memória aplicadas somente nesta sessão.'); }
  }, [view]);
  useEffect(() => { setLimit(PAGE_SIZE); }, [view]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && searchInput.current
          && !document.querySelector('dialog[open], [role="dialog"]')) {
        event.preventDefault(); searchInput.current.focus(); searchInput.current.select();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    async function load() {
      try {
        if (!window.nexus) throw new Error('Desktop indisponível');
        const result = await window.nexus.getMemory();
        if (!active) return;
        if (result.ok) {
          setSnapshot(result.value); setNow(Date.now());
          setView(current => current.projectId && !result.value.projects.some(project => project.id === current.projectId) ? { ...current, projectId: '' } : current);
        } else setError(result.error.message);
      } catch { if (active) setError('Não foi possível carregar a memória. Tente novamente.'); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [refresh]);

  const projectsById = useMemo(() => new Map(snapshot.projects.map(project => [project.id, project])), [snapshot.projects]);
  const indexed = useMemo(() => snapshot.notes.map(note => ({ note, text: normalizeMemoryText(`${note.title}\n${note.content}\n${projectsById.get(note.projectId)?.name || ''}`) })), [snapshot.notes, projectsById]);
  const results = useMemo(() => {
    const terms = normalizeMemoryText(view.query).trim().split(/\s+/).filter(Boolean);
    const cutoff = view.period === 'all' ? null : now - Number(view.period) * 86400000;
    const found = indexed.filter(({ note, text }) => (!view.projectId || note.projectId === view.projectId)
      && (cutoff === null || (Date.parse(note.createdAt) >= cutoff && Date.parse(note.createdAt) <= now))
      && terms.every(term => text.includes(term))).map(item => item.note);
    const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
    return found.sort((a, b) => {
      const dateOrder = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      return (view.sort === 'title' ? collator.compare(a.title, b.title) : view.sort === 'oldest' ? -dateOrder : dateOrder)
        || collator.compare(a.title, b.title) || a.id.localeCompare(b.id);
    });
  }, [indexed, view, now]);
  const summaries = useMemo(() => {
    const groups = new Map<string, ProjectNote[]>();
    for (const note of snapshot.notes) { const group = groups.get(note.projectId) || []; group.push(note); groups.set(note.projectId, group); }
    return snapshot.projects.map(project => {
      const notes = groups.get(project.id) || [];
      const latest = notes.reduce<string | null>((date, note) => !date || Date.parse(note.createdAt) > Date.parse(date) ? note.createdAt : date, null);
      return { project, count: notes.length, latest };
    });
  }, [snapshot]);
  function change(patch: Partial<MemoryView>) { setView(current => ({ ...current, ...patch })); }
  function noteSaved(note: ProjectNote) {
    setNow(Date.now());
    setSnapshot(current => ({ ...current, notes: current.notes.some(item => item.id === note.id) ? current.notes.map(item => item.id === note.id ? note : item) : [...current.notes, note] }));
  }
  const dateLabel = (date: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(date));

  return <>
    <div className="page-intro"><div><p className="eyebrow">CONHECIMENTO PESSOAL</p><h1>Memória<span className="heading-dot">.</span></h1></div><button className="project-secondary" disabled={loading || !!selected} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={14} /> Atualizar memória</button></div>
    {storageWarning && <p role="status" className="memory-hint">{storageWarning}</p>}
    {loading ? <p role="status" className="projects-loading">Carregando memória…</p>
      : error ? <section className="project-load-error"><p role="alert">{error}</p><button className="project-secondary" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</button></section>
      : snapshot.projects.length === 0 ? <section className="projects-empty"><BrainCircuit size={32} /><h2>Sua memória começa com um projeto.</h2><p>Crie um espaço para guardar suas ideias e decisões.</p><button className="primary" onClick={onProjects}>Criar meu primeiro projeto</button></section>
      : <>
        <div className="memory-totals" aria-label="Resumo da memória"><strong>{snapshot.notes.length} {snapshot.notes.length === 1 ? 'nota salva' : 'notas salvas'}</strong><span>{snapshot.projects.length} {snapshot.projects.length === 1 ? 'projeto' : 'projetos'} neste dispositivo</span></div>
        <details className="memory-projects"><summary>Resumo por projeto</summary><div className="memory-project-grid">{summaries.map(({ project, count, latest }) => <article key={project.id} aria-label={`Resumo de ${project.name}`}><h2>{project.name}</h2><p>{count} {count === 1 ? 'nota' : 'notas'}</p><small>{latest ? <>Última nota em <time dateTime={latest}>{dateLabel(latest)}</time></> : 'Ainda sem notas'}</small><button className="project-secondary" aria-label={`Abrir notas de ${project.name}`} onClick={event => { opener.current = event.currentTarget; setSelected({ project }); }}>Abrir notas <ArrowRight size={13} /></button></article>)}</div></details>
        <section className="memory-controls" aria-label="Filtros da memória">
          <label className="memory-query" htmlFor="memory-query">Buscar em toda a memória<input ref={searchInput} id="memory-query" type="search" maxLength={200} value={view.query} onChange={event => change({ query: event.target.value })} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); change({ query: '' }); } }} placeholder="Título, conteúdo ou projeto…" aria-describedby="memory-search-help" /></label>
          <label htmlFor="memory-project">Projeto<select id="memory-project" value={view.projectId} onChange={event => change({ projectId: event.target.value })}><option value="">Todos os projetos</option>{snapshot.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          <label htmlFor="memory-sort">Ordenar notas<select id="memory-sort" value={view.sort} onChange={event => change({ sort: event.target.value as MemoryView['sort'] })}><option value="newest">Mais recentes</option><option value="oldest">Mais antigas</option><option value="title">Título A–Z</option></select></label>
          <label htmlFor="memory-period">Período de criação<select id="memory-period" value={view.period} onChange={event => change({ period: event.target.value as MemoryView['period'] })}><option value="all">Todo o período</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option></select></label>
          <p id="memory-search-help" className="memory-hint">Palavras em qualquer ordem, sem diferenciar acentos ou maiúsculas. Ctrl+F busca; Esc limpa o texto. O período considera a data de criação.</p>
          <button className="project-secondary" onClick={() => { setView({ ...DEFAULT_MEMORY_VIEW }); searchInput.current?.focus(); }}>Limpar filtros</button>
        </section>
        <p role="status" className="memory-hint">Exibindo {Math.min(limit, results.length)} de {results.length} notas encontradas · {snapshot.notes.length} no total.</p>
        {snapshot.notes.length === 0 ? <p className="project-notes-empty">Nenhuma nota salva ainda. Abra um projeto no resumo para registrar sua primeira ideia.</p>
          : results.length === 0 ? <p className="project-notes-empty">Nenhuma nota corresponde aos filtros. Tente outras palavras ou limpe os filtros.</p>
          : <section className="memory-results" aria-label="Notas da memória">{results.slice(0, limit).map(note => <article className="memory-card" key={note.id} aria-label={note.title}><div><span>{projectsById.get(note.projectId)!.name}</span><time dateTime={note.createdAt}>{dateLabel(note.createdAt)}</time></div><h2>{note.title}</h2><p>{note.content}</p><button className="project-details-link" aria-label={`Abrir nota ${note.title}`} onClick={event => { opener.current = event.currentTarget; setSelected({ project: projectsById.get(note.projectId)!, noteId: note.id }); }}>Abrir nota <ArrowRight size={14} /></button></article>)}</section>}
        {limit < results.length && <button className="project-secondary memory-more" onClick={() => setLimit(value => value + PAGE_SIZE)}>Mostrar mais notas</button>}
      </>}
    {selected && <ProjectDetails project={selected.project} initialNotes initialNoteId={selected.noteId} returnLabel="Voltar à memória" onNoteSaved={noteSaved} onUpdated={project => { setSnapshot(current => ({ ...current, projects: current.projects.map(item => item.id === project.id ? project : item) })); setSelected(current => current ? { ...current, project } : null); }} onClose={() => setSelected(null)} />}
  </>;
}
