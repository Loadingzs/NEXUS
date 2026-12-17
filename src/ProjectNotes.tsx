import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, LoaderCircle } from 'lucide-react';
import type { ProjectNote } from './desktop';

function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

export default function ProjectNotes({ projectId, onBusyChange, initialNoteId, onSaved }: { projectId: string; onBusyChange(busy: boolean): void; initialNoteId?: string; onSaved?(note: ProjectNote): void }) {
  const [notes, setNotes] = useState<ProjectNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const initialSummary = useRef<HTMLElement | null>(null);
  useEffect(() => { if (!loading) initialSummary.current?.focus(); }, [loading, initialNoteId]);
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  const searchIndex = useMemo(() => notes.map(note => ({ note, text: normalizeSearch(`${note.title}\n${note.content}`) })), [notes]);
  const filteredNotes = searchIndex.filter(item => terms.every(term => item.text.includes(term))).map(item => item.note);
  const newButton = useRef<HTMLButtonElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (!editing && wasEditing.current) editTrigger.current?.focus();
    wasEditing.current = !!editing;
  }, [editing]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const wasCreating = useRef(false);
  useEffect(() => {
    if (!creating && wasCreating.current) newButton.current?.focus();
    wasCreating.current = creating;
  }, [creating]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    async function load() {
      try {
        if (!window.nexus) throw new Error('Desktop indisponível');
        const result = await window.nexus.listNotes(projectId);
        if (!active) return;
        if (result.ok) setNotes(result.value);
        else setLoadError(result.error.message);
      } catch {
        if (active) setLoadError('Não foi possível carregar as notas. Tente novamente.');
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [projectId, refresh]);

  return <section className="project-notes" aria-label="Notas do projeto">
    <div className="project-notes-heading"><div><h3 ref={heading} tabIndex={-1}>Notas do projeto</h3><p>Ideias e decisões, salvas neste computador.</p></div><button ref={newButton} className="project-secondary" disabled={loading || !!loadError || creating || !!editing} onClick={() => { setCreating(true); setStatus(''); }}><Plus size={14} /> Nova nota</button></div>
    {status && <p role="status" className="project-success">{status}</p>}
    {!loading && !loadError && notes.length > 0 && <div className="project-notes-search">
      <label htmlFor="notes-search">Buscar notas neste projeto</label>
      <div><input ref={searchInput} id="notes-search" type="search" value={query} onChange={event => setQuery(event.target.value)} maxLength={200} disabled={creating || !!editing} aria-describedby="notes-search-help" placeholder="Busque uma ideia ou decisão…" />{query && <button className="project-secondary" disabled={creating || !!editing} onClick={() => { setQuery(''); searchInput.current?.focus(); }}>Limpar busca</button>}</div>
      <p id="notes-search-help">Título e conteúdo · sem diferenciar maiúsculas ou acentos.</p>
      <p role="status">Exibindo {filteredNotes.length} de {notes.length} {notes.length === 1 ? 'nota' : 'notas'}.</p>
    </div>}
    {creating && <NoteForm projectId={projectId} onBusyChange={onBusyChange} onCancel={() => setCreating(false)} onSaved={note => {
      setNotes(current => [...current, note]);
      onSaved?.(note);
      setQuery('');
      setCreating(false);
      setStatus('Nota salva neste dispositivo.');
    }} />}
    {loading ? <p role="status" className="projects-loading">Carregando notas…</p>
      : loadError ? <div className="project-load-error"><p role="alert">{loadError}</p><button className="project-secondary" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</button></div>
      : notes.length === 0 ? <p className="project-notes-empty">Nenhuma nota neste projeto. Registre sua primeira ideia.</p>
      : filteredNotes.length === 0 ? <p className="project-notes-empty">Nenhuma nota corresponde à busca. Tente outras palavras ou limpe a busca.</p>
      : <div className="project-notes-list">{[...filteredNotes].reverse().map(note => <details key={note.id} className="project-note" open={initialNoteId === note.id ? true : undefined}><summary ref={initialNoteId === note.id ? initialSummary : undefined} onClick={event => { if (editing === note.id) event.preventDefault(); }}>{note.title}</summary>
        {editing === note.id ? <NoteForm note={note} projectId={projectId} onBusyChange={onBusyChange} onCancel={() => setEditing(null)} onSaved={updated => {
          setNotes(current => current.map(item => item.id === updated.id ? updated : item));
          onSaved?.(updated);
          setQuery('');
          setEditing(null);
          setStatus('Alterações da nota salvas neste dispositivo.');
        }} /> : <p>{note.content}</p>}
        <time dateTime={note.createdAt}>Criada em {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(note.createdAt))}</time>
        <button className="project-secondary project-note-edit" disabled={creating || !!editing} aria-label={`Editar nota ${note.title}`} onClick={event => { editTrigger.current = event.currentTarget; setEditing(note.id); setStatus(''); }}>Editar nota</button>
      </details>)}</div>}
  </section>;
}

function NoteForm({ projectId, note, onBusyChange, onCancel, onSaved }: { projectId: string; note?: ProjectNote; onBusyChange(busy: boolean): void; onCancel(): void; onSaved(note: ProjectNote): void }) {
  const [title, setTitle] = useState(note?.title ?? '');
  const [content, setContent] = useState(note?.content ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const contentInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { titleInput.current?.focus(); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!title.trim() || !content.trim()) {
      setError('Informe título e conteúdo para a nota.');
      (!title.trim() ? titleInput.current : contentInput.current)?.focus();
      return;
    }
    inFlight.current = true;
    setSaving(true);
    onBusyChange(true);
    setError('');
    try {
      if (!window.nexus) throw new Error('Desktop indisponível');
      const result = note
        ? await window.nexus.updateNote(projectId, note.id, { title, content })
        : await window.nexus.createNote(projectId, { title, content });
      if (result.ok) onSaved(result.value);
      else setError(result.error.message);
    } catch {
      setError('Não foi possível confirmar a gravação. Seu preenchimento foi mantido; tente novamente.');
    } finally {
      inFlight.current = false;
      setSaving(false);
      onBusyChange(false);
    }
  }
  return <form className="project-form" aria-label={note ? 'Editar nota' : 'Criar nota'} aria-busy={saving} noValidate onSubmit={submit}>
    <label htmlFor="note-title">Título da nota</label>
    <input ref={titleInput} id="note-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} required disabled={saving} placeholder="Ex.: Decisões de hoje" />
    <label htmlFor="note-content">Conteúdo da nota</label>
    <textarea ref={contentInput} id="note-content" value={content} onChange={event => setContent(event.target.value)} maxLength={20000} required disabled={saving} rows={6} aria-describedby="note-count" placeholder="Registre o que você quer lembrar…" />
    <p id="note-count" className="project-field-help">{content.length}/20000 caracteres · texto simples</p>
    {error && <p role="alert" className="project-form-error">{error}</p>}
    <div className="project-form-actions"><button type="button" className="project-secondary" onClick={onCancel} disabled={saving}>Cancelar nota</button><button type="submit" className="primary" disabled={saving}>{saving ? <><LoaderCircle size={14} /> Salvando…</> : note ? 'Salvar alterações da nota' : 'Salvar nota'}</button></div>
  </form>;
}
