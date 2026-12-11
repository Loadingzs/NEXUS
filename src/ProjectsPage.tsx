import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Folder, Plus, RefreshCw, LoaderCircle } from 'lucide-react';
import type { Project } from './desktop';
import './projects.css';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    async function load() {
      try {
        if (!window.nexus?.listProjects) throw new Error('Desktop indisponível');
        const result = await window.nexus.listProjects();
        if (!active) return;
        if (result.ok) setProjects(result.value);
        else setLoadError(result.error.message);
      } catch {
        if (active) setLoadError('Não foi possível carregar os projetos. Verifique se o NEXUS está aberto no desktop e tente novamente.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [refresh]);

  function created(project: Project) {
    setProjects(current => [...current, project]);
    setCreating(false);
    setStatus('Projeto criado e salvo neste dispositivo.');
  }

  return <>
    <div className="page-intro">
      <div><p className="eyebrow">ESPAÇOS DE TRABALHO</p><h1>Projetos<span className="heading-dot">.</span></h1></div>
      <button className="primary" disabled={loading || !!loadError || creating} onClick={() => { setCreating(true); setStatus(''); }}><Plus size={15} /> Novo projeto</button>
    </div>
    {status && <p className="project-success" role="status">{status}</p>}
    {creating && <NewProjectForm onCreated={created} onCancel={() => setCreating(false)} />}
    {loading ? <p className="projects-loading" role="status"><LoaderCircle size={17} /> Carregando projetos…</p>
      : loadError ? <section className="project-load-error"><p role="alert">{loadError}</p><button className="project-secondary" onClick={() => setRefresh(value => value + 1)}><RefreshCw size={14} /> Tentar novamente</button></section>
      : projects.length === 0 ? <section className="projects-empty"><span className="feature-icon purple"><Folder size={25} strokeWidth={1.4} /></span><h2>Seu primeiro projeto começa aqui.</h2><p>Dê um nome à sua próxima ideia. Os projetos ficam salvos neste computador.</p>{!creating && <button className="project-secondary" onClick={() => { setCreating(true); setStatus(''); }}><Plus size={14} /> Criar meu primeiro projeto</button>}</section>
      : <section aria-label="Projetos salvos"><p className="projects-count">{projects.length} {projects.length === 1 ? 'projeto neste dispositivo' : 'projetos neste dispositivo'}</p><div className="projects-grid">{[...projects].reverse().map(project => <article className="project-card" key={project.id} aria-labelledby={`project-${project.id}`}><span className="feature-icon purple"><Folder size={20} strokeWidth={1.5} /></span><h2 id={`project-${project.id}`}>{project.name}</h2><p className="project-description">{project.description || 'Sem descrição.'}</p><footer><span>LOCAL</span><time dateTime={project.createdAt}>Criado em {new Intl.DateTimeFormat('pt-BR').format(new Date(project.createdAt))}</time></footer></article>)}</div></section>}
  </>;
}

function NewProjectForm({ onCreated, onCancel }: { onCreated(project: Project): void; onCancel(): void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => { nameInput.current?.focus(); }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!name.trim()) {
      setError('Informe um nome para o projeto.');
      nameInput.current?.focus();
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      if (!window.nexus?.createProject) throw new Error('Desktop indisponível');
      const result = await window.nexus.createProject({ name, description });
      if (result.ok) onCreated(result.value);
      else setError(result.error.message);
    } catch {
      setError('Não foi possível confirmar a gravação. Seu preenchimento foi mantido; tente novamente.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <form className="project-form" aria-label="Criar projeto" noValidate onSubmit={submit} aria-busy={saving}>
    <div className="project-form-heading"><h2>Novo projeto</h2><span>UM NOVO COMEÇO</span></div>
    <label htmlFor="project-name">Nome do projeto <span aria-hidden="true">*</span></label>
    <input ref={nameInput} id="project-name" name="name" value={name} onChange={event => setName(event.target.value)} maxLength={80} required disabled={saving} placeholder="Ex.: Meu próximo projeto" />
    <label htmlFor="project-description">Descrição <span className="optional">opcional</span></label>
    <textarea id="project-description" name="description" value={description} onChange={event => setDescription(event.target.value)} maxLength={2000} disabled={saving} rows={3} aria-describedby="description-count" placeholder="O que você quer construir?" />
    <p id="description-count" className="project-field-help">{description.length}/2000 caracteres · salvo somente neste dispositivo</p>
    {error && <p className="project-form-error" role="alert">{error}</p>}
    <div className="project-form-actions"><button type="button" className="project-secondary" onClick={onCancel} disabled={saving}>Cancelar</button><button type="submit" className="primary" disabled={saving}>{saving ? <><LoaderCircle size={14} /> Salvando…</> : 'Criar projeto'}</button></div>
  </form>;
}
