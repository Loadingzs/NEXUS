import { useEffect, useRef, useState } from 'react';
import ProjectsPage from './ProjectsPage';
import MemoryPage from './MemoryPage';
import {
  ArrowDownLeft, ArrowRight, AudioLines, BookOpen, BrainCircuit, Check, ChevronDown,
  Command, CornerDownLeft, Cpu, Folder, Home, Layers3, LockKeyhole, Network,
  PanelLeftClose, Search, Settings2, Sparkles, Workflow, X, Zap,
  type LucideIcon,
} from 'lucide-react';

type Route = 'overview' | 'projects' | 'memory' | 'agents' | 'automations' | 'settings';
type Provider = 'local' | 'api' | 'hybrid';

const navigation: { id: Route; label: string; icon: LucideIcon; hint: string }[] = [
  { id: 'overview', label: 'Visão geral', icon: Home, hint: 'Seu ponto de partida' },
  { id: 'projects', label: 'Projetos', icon: Folder, hint: 'Organize seus espaços de trabalho' },
  { id: 'memory', label: 'Memória', icon: BrainCircuit, hint: 'Conecte ideias e conhecimento' },
  { id: 'agents', label: 'Agentes', icon: Sparkles, hint: 'Inteligência no seu contexto' },
  { id: 'automations', label: 'Automações', icon: Workflow, hint: 'Transforme rotinas em fluxos' },
  { id: 'settings', label: 'Preferências', icon: Settings2, hint: 'Um espaço do seu jeito' },
];
const descriptions: Record<Exclude<Route, 'overview' | 'settings'>, { eyebrow: string; title: string; body: string; icon: LucideIcon; details: string[] }> = {
  projects: { eyebrow: 'ESPAÇOS DE TRABALHO', title: 'Suas ideias vão ter um lugar.', body: 'Projetos, arquivos e decisões reunidos em um contexto. Este espaço está preparado para receber seu primeiro projeto.', icon: Folder, details: ['Contexto por projeto', 'Arquivos conectados', 'Continuidade do trabalho'] },
  memory: { eyebrow: 'CONHECIMENTO PESSOAL', title: 'Lembre do que faz sentido.', body: 'Crie, edite e busque suas notas em Projetos → Ver detalhes → Notas do projeto. A visão geral da memória chegará nos próximos passos.', icon: BrainCircuit, details: ['Notas por projeto', 'Texto salvo no computador', 'Busca por título e conteúdo'] },
  agents: { eyebrow: 'INTELIGÊNCIA PESSOAL', title: 'Uma inteligência no seu ritmo.', body: 'O NEXUS terá suporte a modelos locais com Ollama e provedores por API. Nenhum modelo está conectado nesta versão inicial.', icon: Sparkles, details: ['Ollama local', 'API externa', 'Contexto escolhido por você'] },
  automations: { eyebrow: 'FLUXOS PESSOAIS', title: 'Menos repetição. Mais espaço.', body: 'Aqui ficarão seus fluxos e rotinas. Ainda não há automações criadas ou sendo executadas em segundo plano.', icon: Workflow, details: ['Rotinas explícitas', 'Histórico de execução', 'Controle sobre cada ação'] },
};

function readProvider(): Provider {
  try { const value = localStorage.getItem('nexus.provider'); return value === 'local' || value === 'api' ? value : 'hybrid'; }
  catch { return 'hybrid'; }
}
function Logo({ small = false }: { small?: boolean }) {
  return <span className={`logo ${small ? 'small' : ''}`} aria-hidden="true"><Network size={small ? 17 : 24} strokeWidth={1.6} /></span>;
}

export default function App() {
  const [route, setRoute] = useState<Route>('overview');
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [provider, setProvider] = useState<Provider>(readProvider);
  const [saved, setSaved] = useState('');
  const [version, setVersion] = useState('0.1.0');
  const current = navigation.find(item => item.id === route)!;
  useEffect(() => {
    window.nexus?.getInfo().then(info => setVersion(info.version)).catch(() => {});
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setPalette(value => !value);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  function chooseProvider(value: Provider) {
    setProvider(value);
    try { localStorage.setItem('nexus.provider', value); setSaved('Preferência salva neste dispositivo.'); }
    catch { setSaved('Preferência aplicada nesta sessão. O armazenamento não está disponível.'); }
  }
  const go = (next: Route) => { setRoute(next); setPalette(false); };
  const date = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return <div className={`app ${collapsed ? 'collapsed' : ''}`}>
    <div className="titlebar"><span><Logo small /> NEXUS <span className="titlebar-separator">/</span> seu espaço pessoal</span><span className="titlebar-center">UM POUCO MAIS DE CLAREZA.</span></div>
    <aside className="sidebar" aria-label="Navegação principal">
      <button className="workspace-switch" onClick={() => go('overview')} title="Voltar à visão geral"><span className="workspace-avatar">M<span /></span><span className="nav-copy"><strong>Meu espaço</strong><small>Workspace pessoal</small></span><ChevronDown size={14} className="nav-copy" /></button>
      <button className="sidebar-search" onClick={() => setPalette(true)} title="Abrir comandos"><Search size={15} /><span className="nav-copy">Buscar ou ir para…</span><kbd className="nav-copy">⌃ K</kbd></button>
      <span className="nav-label nav-copy">WORKSPACE</span>
      <nav>{navigation.slice(0, 5).map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${route === id ? 'active' : ''}`} onClick={() => go(id)} aria-current={route === id ? 'page' : undefined} title={label}><Icon size={18} strokeWidth={1.7} /><span className="nav-copy">{label}</span>{route === id && <span className="active-dot nav-copy" />}</button>)}</nav>
      <div className="sidebar-bottom"><div className="local-card nav-copy"><span className="tiny-dot" /><strong>Seu espaço, no seu PC.</strong><p>Nenhuma IA conectada.</p></div><button className={`nav-item ${route === 'settings' ? 'active' : ''}`} onClick={() => go('settings')} aria-current={route === 'settings' ? 'page' : undefined} title="Preferências"><Settings2 size={18} strokeWidth={1.7} /><span className="nav-copy">Preferências</span></button><div className="sidebar-foot"><span className="nav-copy">PRÉVIA · {version}</span><button className="icon-button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? 'Expandir navegação' : 'Recolher navegação'}><PanelLeftClose size={16} /></button></div></div>
    </aside>
    <div className="body">
      <header className="topbar"><div className="breadcrumb"><Layers3 size={15} /><span>Meu espaço</span><span className="slash">/</span><strong>{current.label}</strong></div><div className="topbar-actions"><span className="environment"><span className="tiny-dot" /> Ambiente local</span><button className="icon-button" onClick={() => setPalette(true)} aria-label="Abrir central de comandos"><Command size={17} /></button></div></header>
      <main id="main-content" key={route}>
        {route === 'overview' ? <>
          <div className="page-intro"><div><p className="eyebrow">SEU PONTO DE PARTIDA</p><h1>Visão geral<span className="heading-dot">.</span></h1></div><span className="date">{date}</span></div>
          <section className="hero"><div className="hero-copy"><span className="pill"><Sparkles size={13} /> UM NOVO ESPAÇO PARA VOCÊ</span><h2>Menos dispersão.<br /><span>Mais conexões.</span></h2><p>Ideias, projetos e inteligência.<br />Um lugar para dar sentido ao que vem depois.</p><button className="primary" onClick={() => go('projects')}>Explorar meu espaço <ArrowRight size={16} /></button></div><Constellation /><span className="hero-caption"><span className="tiny-dot" /> O SEU PRÓXIMO CAPÍTULO COMEÇA AQUI</span></section>
          <div className="section-heading"><h2>Seu universo, conectado</h2><span>Um espaço. Diferentes possibilidades.</span></div>
          <div className="feature-grid">{[
            { route: 'projects' as Route, icon: Folder, name: 'Projetos', label: 'Do pensamento ao próximo passo.', tag: 'ORGANIZAR', color: 'purple' },
            { route: 'memory' as Route, icon: BrainCircuit, name: 'Memória', label: 'Guarde ideias. Construa conexões.', tag: 'CONECTAR', color: 'mint' },
            { route: 'agents' as Route, icon: Sparkles, name: 'Agentes', label: 'Inteligência com o seu contexto.', tag: 'EXPLORAR', color: 'blue' },
          ].map(({ route: target, icon: Icon, name, label, tag, color }) => <button className="feature-card" key={target} onClick={() => go(target)}><div className="feature-top"><span className={`feature-icon ${color}`}><Icon size={21} strokeWidth={1.5} /></span><ArrowDownLeft size={17} className="feature-arrow" /></div><h3>{name}</h3><p>{label}</p><span className="feature-tag">{tag}<ArrowRight size={12} /></span></button>)}</div>
          <section className="bottom-grid"><div className="start-card"><span className="subtle-icon"><BookOpen size={20} strokeWidth={1.5} /></span><div><h3>Uma página em branco tem potencial.</h3><p>Este é o começo do seu NEXUS. Vamos construir uma coisa de cada vez.</p></div><Logo small /></div><button className="command-card" onClick={() => setPalette(true)}><Command size={22} strokeWidth={1.5} /><div><h3>Encontre seu caminho</h3><p>Abra a central de comandos</p></div><kbd>Ctrl K</kbd></button></section>
        </> : route === 'settings' ? <>
          <div className="page-intro"><div><p className="eyebrow">UM ESPAÇO DO SEU JEITO</p><h1>Preferências<span className="heading-dot">.</span></h1></div><span className="version-badge">NEXUS {version}</span></div>
          <section className="settings-card"><div className="settings-title"><span className="feature-icon purple"><Cpu size={22} /></span><div><h2>Como você quer usar a IA?</h2><p>Escolha a direção do seu espaço. A conexão ainda não está configurada.</p></div></div><div className="provider-grid">{[
            { id: 'local' as Provider, icon: Cpu, title: 'Local', text: 'Modelos no seu computador, com Ollama.' },
            { id: 'api' as Provider, icon: Network, title: 'API externa', text: 'Um provedor configurado por você.' },
            { id: 'hybrid' as Provider, icon: Layers3, title: 'As duas opções', text: 'Liberdade para alternar conforme a tarefa.' },
          ].map(({ id, icon: Icon, title, text }) => <button key={id} className={`provider ${provider === id ? 'selected' : ''}`} aria-pressed={provider === id} onClick={() => chooseProvider(id)}><span className="provider-top"><Icon size={21} />{provider === id && <Check size={15} />}</span><strong>{title}</strong><span>{text}</span></button>)}</div><p className="save-status" role="status">{saved || 'Preferência inicial: suporte local e por API.'}</p></section>
          <div className="privacy-note"><LockKeyhole size={19} /><div><strong>Você escolhe o que conectar.</strong><p>Nesta versão, nenhuma conversa, arquivo ou chave é enviada a provedores de IA.</p></div></div>
        </> : route === 'projects' ? <ProjectsPage /> : route === 'memory' ? <MemoryPage onProjects={() => go('projects')} /> : <EmptyPage route={route} onSettings={() => go('settings')} />}
        <footer className="content-footer"><span><Logo small /> NEXUS <span className="footer-line" /> UM ESPAÇO PARA O QUE IMPORTA.</span><span>Feito para evoluir com você <span className="footer-star">✦</span></span></footer>
      </main>
    </div>
    {palette && <CommandPalette onClose={() => setPalette(false)} onNavigate={go} />}
  </div>;
}

function EmptyPage({ route, onSettings }: { route: Exclude<Route, 'overview' | 'settings'>; onSettings(): void }) {
  const page = descriptions[route];
  const Icon = page.icon;
  return <><div className="page-intro"><div><p className="eyebrow">{page.eyebrow}</p><h1>{navigation.find(item => item.id === route)!.label}<span className="heading-dot">.</span></h1></div><span className="version-badge">Seu espaço está começando</span></div><section className="empty-state"><div className="empty-orbit"><span /><span /><div><Icon size={34} strokeWidth={1.1} /></div></div><span className="pill muted"><Zap size={12} /> PRIMEIROS PASSOS</span><h2>{page.title}</h2><p>{page.body}</p><div className="detail-chips">{page.details.map(detail => <span key={detail}>{detail}</span>)}</div>{route === 'agents' && <button className="primary" onClick={onSettings}>Escolher minha preferência <ArrowRight size={15} /></button>}</section></>;
}

function Constellation() {
  return <div className="constellation" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" /><svg className="orbit-lines" viewBox="0 0 380 320"><path d="M190 160 92 81 M190 160 297 94 M190 160 301 243 M190 160 84 231" /></svg><div className="nexus-core"><Network size={48} strokeWidth={1.25} /></div><span className="orbit-node node-one"><Folder size={18} /></span><span className="orbit-node node-two"><BrainCircuit size={18} /></span><span className="orbit-node node-three"><Sparkles size={18} /></span><span className="orbit-node node-four"><AudioLines size={18} /></span><span className="orbit-label label-one">CONTEXTO</span><span className="orbit-label label-two">CONEXÕES</span></div>;
}

function CommandPalette({ onClose, onNavigate }: { onClose(): void; onNavigate(route: Route): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const results = navigation.filter(item => normalize(`${item.label} ${item.hint}`).includes(normalize(query)));
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="palette" aria-label="Central de comandos" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === ref.current) onClose(); }}><div className="palette-search"><Search size={19} /><input autoFocus aria-label="Buscar destino" placeholder="Para onde vamos?" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && results.length) onNavigate(results[0].id); }} /><button className="icon-button" aria-label="Fechar comandos" onClick={onClose}><X size={17} /></button></div><div className="palette-results"><p className="eyebrow">NAVEGAR PELO SEU ESPAÇO</p>{results.map(({ id, label, hint, icon: Icon }) => <button key={id} onClick={() => onNavigate(id)}><span className="command-icon"><Icon size={18} /></span><span><strong>{label}</strong><small>{hint}</small></span><CornerDownLeft size={14} /></button>)}{!results.length && <p className="no-results">Nenhum destino encontrado para “{query}”.</p>}</div><div className="palette-footer"><span><kbd>Tab</kbd> navegar <kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span></div></dialog>;
}
