import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, LoaderCircle } from 'lucide-react';
import type { ProjectNote } from './desktop';

export default function ProjectNotes({ projectId, onBusyChange }: { projectId: string; onBusyChange(busy: boolean): void }) {
  const [notes, setNotes] = useState<ProjectNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');
  const newButton = useRef<HTMLButtonElement>(null);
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
    <div className="project-notes-heading"><div><h3 ref={heading} tabIndex={-1}>Notas do projeto</h3><p>Ideias e decisões, salvas neste computador.</p></div><button ref={newButton} className="project-secondary" disabled={loading || !!loadError || creating} onClick={() => { setCreating(true); setStatus(''); }}><Plus size={14} /> Nova nota</button></div>
    {status && <p role="status" className="project-success">{status}</p>}
    {creating && <NoteForm projectId={projectId} onBusyChange={onBusyChange} onCancel={() => setCreating(false)} onSaved={note => {
      setNotes(current => [...current, note]);
      setCreating(false);
      setStatus('Nota salva neste dispositivo.');
    }} />}
    {loading ? <p role="status" className="projects-loading">Carregando notas…</p>
      : loadError ? <div className="project-load-error"><p role="alert">{loadError}</p><button className="project-secondary" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</button></div>
      : notes.length === 0 ? <p className="project-notes-empty">Nenhuma nota neste projeto. Registre sua primeira ideia.</p>
      : <div className="project-notes-list">{[...notes].reverse().map(note => <details key={note.id} className="project-note"><summary>{note.title}</summary><p>{note.content}</p><time dateTime={note.createdAt}>Criada em {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(note.createdAt))}</time></details>)}</div>}
  </section>;
}

function NoteForm({ projectId, onBusyChange, onCancel, onSaved }: { projectId: string; onBusyChange(busy: boolean): void; onCancel(): void; onSaved(note: ProjectNote): void }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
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
      const result = await window.nexus.createNote(projectId, { title, content });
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
  return <form className="project-form" aria-label="Criar nota" aria-busy={saving} noValidate onSubmit={submit}>
    <label htmlFor="note-title">Título da nota</label>
    <input ref={titleInput} id="note-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} required disabled={saving} placeholder="Ex.: Decisões de hoje" />
    <label htmlFor="note-content">Conteúdo da nota</label>
    <textarea ref={contentInput} id="note-content" value={content} onChange={event => setContent(event.target.value)} maxLength={20000} required disabled={saving} rows={6} aria-describedby="note-count" placeholder="Registre o que você quer lembrar…" />
    <p id="note-count" className="project-field-help">{content.length}/20000 caracteres · texto simples</p>
    {error && <p role="alert" className="project-form-error">{error}</p>}
    <div className="project-form-actions"><button type="button" className="project-secondary" onClick={onCancel} disabled={saving}>Cancelar nota</button><button type="submit" className="primary" disabled={saving}>{saving ? <><LoaderCircle size={14} /> Salvando…</> : 'Salvar nota'}</button></div>
  </form>;
}
