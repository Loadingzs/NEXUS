import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY = 'Loadingzs/NEXUS';
const PLAN = '.github/nexus-release-plan.json';
const STATE = '.github/nexus-release-state.json';
function git(root, ...args) { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
function read(root, file) { return JSON.parse(readFileSync(path.join(root, file), 'utf8')); }
function markerFile(root) { return path.resolve(root, git(root, 'rev-parse', '--git-path', 'nexus-release-candidate.json')); }
function stagedDigest(root) { return createHash('sha256').update(git(root, 'diff', '--cached', '--binary')).digest('hex'); }

export function releaseWindow(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(part => [part.type, part.value]));
  return { today: `${parts.year}-${parts.month}-${parts.day}`, open: Number(parts.hour) >= 9 };
}

export function selectRelease(plan, state, today) {
  if (plan.repository !== REPOSITORY || plan.branch !== 'main' || plan.version !== 1 || !Array.isArray(plan.days) || plan.days.length !== 10) throw new Error('Plano de publicação inválido.');
  for (let index = 0; index < 10; index++) {
    const day = plan.days[index];
    const expectedDate = `2026-12-${String(17 + index).padStart(2, '0')}`;
    if (day.day !== index + 1 || day.date !== expectedDate || !/^[0-9a-f]{40}$/.test(day.sha) || typeof day.title !== 'string') throw new Error('Sequência de entregas inválida.');
  }
  if (new Set(plan.days.map(day => day.sha)).size !== 10) throw new Error('Cada entrega precisa de um commit distinto.');
  if (state.version !== 1 || !Array.isArray(state.completed) || state.completed.length > 10) throw new Error('Estado de publicação inválido.');
  for (let index = 0; index < state.completed.length; index++) {
    const done = state.completed[index];
    const planned = plan.days[index];
    if (done.day !== planned.day || done.date !== planned.date || done.sha !== planned.sha) throw new Error('Histórico fora da sequência preparada.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error('Data inválida.');
  const entry = plan.days.find(day => day.date === today);
  if (!entry || state.completed.length >= entry.day) return null;
  if (state.completed.length !== entry.day - 1) throw new Error('Entrega anterior pendente: a fila foi bloqueada, sem pular dependências.');
  return entry;
}

export function prepareRelease(root, today) {
  if (git(root, 'status', '--porcelain')) throw new Error('O checkout deve estar limpo.');
  const entry = selectRelease(read(root, PLAN), read(root, STATE), today);
  if (!entry) return null;
  const base = git(root, 'rev-parse', 'HEAD');
  if (git(root, 'rev-parse', 'origin/main') !== base) throw new Error('O checkout não corresponde à main remota.');
  if (git(root, 'cat-file', '-t', entry.sha) !== 'commit') throw new Error('Commit preparado indisponível.');
  const changed = git(root, 'diff-tree', '--no-commit-id', '--name-only', '-r', entry.sha).split('\n');
  if (changed.some(file => file.startsWith('.github/') || file === 'scripts/release-queue.mjs' || file === 'tests/release-queue.test.mjs')) throw new Error('A entrega não pode alterar o publicador.');
  // Apply only this immutable prepared diff; never merge the future branch wholesale.
  git(root, 'cherry-pick', '--no-commit', entry.sha);
  if (!git(root, 'diff', '--cached', '--name-only')) throw new Error('Entrega sem alterações: nada será publicado.');
  const marker = { entry, base, digest: stagedDigest(root) };
  writeFileSync(markerFile(root), JSON.stringify(marker));
  return entry;
}

export function publishRelease(root, today, testsPassed) {
  if (!testsPassed) throw new Error('Publicação bloqueada: testes não confirmados.');
  if (!existsSync(markerFile(root))) throw new Error('Nenhuma entrega preparada neste checkout.');
  const marker = JSON.parse(readFileSync(markerFile(root), 'utf8'));
  const state = read(root, STATE);
  const entry = selectRelease(read(root, PLAN), state, today);
  if (!entry || JSON.stringify(entry) !== JSON.stringify(marker.entry) || git(root, 'rev-parse', 'HEAD') !== marker.base
      || stagedDigest(root) !== marker.digest || git(root, 'diff', '--name-only')) throw new Error('O candidato mudou depois da preparação.');
  if (git(root, 'ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0] !== marker.base) throw new Error('A main avançou durante os testes; publicação cancelada.');
  state.completed.push({ day: entry.day, date: entry.date, sha: entry.sha });
  writeFileSync(path.join(root, STATE), JSON.stringify(state, null, 2) + '\n');
  git(root, 'add', STATE);
  git(root, '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    'commit', '--author=Loadingzs <217270475+Loadingzs@users.noreply.github.com>', '-m', `feat: entrega ${String(entry.day).padStart(2, '0')} - ${entry.title}`, '-m', `Publicação programada de ${entry.date}.\nCommit preparado: ${entry.sha}`);
  // A regular push refuses concurrent changes and branch protection; no force or bypass.
  git(root, 'push', 'origin', 'HEAD:main');
  return entry;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REPOSITORY !== REPOSITORY
        || !['schedule', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME)) throw new Error('Publicador restrito ao workflow autorizado de Loadingzs/NEXUS.');
    const window = releaseWindow(new Date());
    const today = window.today;
    const root = process.cwd();
    if (!/^https:\/\/github\.com\/Loadingzs\/NEXUS(?:\.git)?$/i.test(git(root, 'remote', 'get-url', 'origin'))) throw new Error('Origem Git diferente de Loadingzs/NEXUS.');
    const mode = process.argv[2];
    const verifyOnly = process.env.NEXUS_VERIFY_ONLY === 'true';
    if (verifyOnly) selectRelease(read(root, PLAN), read(root, STATE), today);
    if (mode === 'publish' && !window.open) throw new Error('Publicação bloqueada antes das 09:00 de Brasília.');
    const entry = mode === 'prepare' ? (window.open && !verifyOnly ? prepareRelease(root, today) : null) : mode === 'publish' ? publishRelease(root, today, process.env.NEXUS_TESTS_PASSED === 'true' && !verifyOnly) : (() => { throw new Error('Operação inválida.'); })();
    if (mode === 'prepare' && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `publish=${!!entry}\nday=${entry?.day || 0}\nfinished=${read(root, STATE).completed.length === 10}\n`);
    const message = verifyOnly ? 'Verificação do agendamento concluída; modo sem publicação, main preservada.' : entry ? `Entrega ${entry.day}: ${entry.title} (${mode === 'publish' ? 'publicada' : 'aguardando testes'}).` : 'Nenhuma entrega devida hoje; nenhum código foi publicado.';
    console.log(message);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
