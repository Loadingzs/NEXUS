import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { selectRelease, prepareRelease, publishRelease, releaseWindow } from '../scripts/release-queue.mjs';

function plan(sha = 'a'.repeat(40)) {
  return { version: 1, repository: 'Loadingzs/NEXUS', branch: 'main', days: Array.from({ length: 10 }, (_, i) => ({ day: i + 1, date: `2026-12-${17 + i}`, sha: i === 0 ? sha : String(i).padStart(40, '0'), title: `Melhoria ${i + 1}` })) };
}
const empty = () => ({ version: 1, completed: [] });
test('fila: manifesto e histórico versionados são válidos', () => {
  const root = new URL('../', import.meta.url);
  const configured = JSON.parse(readFileSync(new URL('.github/nexus-release-plan.json', root), 'utf8'));
  const state = JSON.parse(readFileSync(new URL('.github/nexus-release-state.json', root), 'utf8'));
  assert.equal(selectRelease(configured, state, '2026-12-16'), null);
});
test('fila: data e horário usam Brasília e impedem antecipação antes das 09:00', () => {
  assert.deepEqual(releaseWindow(new Date('2026-12-17T11:59:59Z')), { today: '2026-12-17', open: false });
  assert.deepEqual(releaseWindow(new Date('2026-12-17T12:00:00Z')), { today: '2026-12-17', open: true });
  assert.deepEqual(releaseWindow(new Date('2026-12-17T02:59:00Z')), { today: '2026-12-16', open: true });
});
test('fila: somente a data devida, uma vez, sem pular dependências e sem publicar fora da janela', () => {
  const queue = plan();
  assert.equal(selectRelease(queue, empty(), '2026-12-16'), null);
  assert.equal(selectRelease(queue, empty(), '2026-12-27'), null);
  assert.equal(selectRelease(queue, empty(), '2027-12-17'), null);
  assert.equal(selectRelease(queue, empty(), '2026-12-17').day, 1);
  assert.throws(() => selectRelease(queue, empty(), '2026-12-18'), /anterior pendente/);
  const state = empty();
  for (const day of queue.days) {
    assert.equal(selectRelease(queue, state, day.date).day, day.day);
    state.completed.push({ day: day.day, date: day.date, sha: day.sha });
    assert.equal(selectRelease(queue, state, day.date), null);
  }
  assert.equal(state.completed.length, 10);
});
test('fila: rejeita outro repositório, datas, commits e estado adulterado', () => {
  for (const invalid of [{ ...plan(), repository: 'Outro/Repo' }, { ...plan(), branch: 'other' }, { ...plan(), days: [] },
    { ...plan(), days: plan().days.map(day => ({ ...day, sha: 'main' })) },
    { ...plan(), days: plan().days.map(day => ({ ...day, date: '2027-12-17' })) }]) {
    assert.throws(() => selectRelease(invalid, empty(), '2026-12-17'));
  }
  assert.throws(() => selectRelease(plan(), { version: 1, completed: [{ day: 2 }] }, '2026-12-17'), /Histórico/);
  assert.throws(() => selectRelease(plan(), empty(), 'hoje'), /Data/);
  assert.throws(() => selectRelease({ ...plan(), days: plan().days.map(day => ({ ...day, sha: 'a'.repeat(40) })) }, empty(), '2026-12-17'), /distinto/);
});

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'nexus-publish-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const remote = path.join(root, 'origin.git');
  const work = path.join(root, 'work');
  const git = (...args) => execFileSync('git', args, { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  mkdirSync(work);
  execFileSync('git', ['init', '--bare', remote], { stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  git('config', 'user.name', 'NEXUS Test'); git('config', 'user.email', 'test@example.invalid');
  writeFileSync(path.join(work, 'app.txt'), 'Antes\n'); git('add', '.'); git('commit', '-m', 'Base fictícia');
  git('remote', 'add', 'origin', remote); git('push', '-u', 'origin', 'main');
  git('switch', '-c', 'prepared');
  writeFileSync(path.join(work, 'app.txt'), 'Entrega pronta\n'); git('add', '.'); git('commit', '-m', 'Entrega fictícia');
  const sha = git('rev-parse', 'HEAD');
  git('switch', 'main');
  mkdirSync(path.join(work, '.github'));
  writeFileSync(path.join(work, '.github/nexus-release-plan.json'), JSON.stringify(plan(sha)));
  writeFileSync(path.join(work, '.github/nexus-release-state.json'), JSON.stringify(empty()));
  git('add', '.'); git('commit', '-m', 'Ativar fila fictícia'); git('push');
  return { root, work, remote, git, sha };
}
test('publicador: aplica um commit, aguarda testes e publica somente em origem Git temporária', t => {
  const { work, git, sha } = fixture(t);
  const base = git('rev-parse', 'HEAD');
  assert.equal(prepareRelease(work, '2026-12-17').sha, sha);
  assert.equal(readFileSync(path.join(work, 'app.txt'), 'utf8'), 'Entrega pronta\n');
  assert.equal(git('rev-parse', 'HEAD'), base, 'Preparar não publica nem cria o commit da main.');
  assert.throws(() => publishRelease(work, '2026-12-17', false), /testes/);
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0], base);
  publishRelease(work, '2026-12-17', true);
  const published = git('rev-parse', 'HEAD');
  assert.notEqual(published, base);
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0], published);
  assert.deepEqual(JSON.parse(readFileSync(path.join(work, '.github/nexus-release-state.json'), 'utf8')).completed, [{ day: 1, date: '2026-12-17', sha }]);
  assert.equal(prepareRelease(work, '2026-12-17'), null, 'Repetir o dia não duplica publicações.');
});
test('publicador: candidato alterado depois da preparação não é publicado', t => {
  const { work, git } = fixture(t);
  const base = git('rev-parse', 'HEAD');
  prepareRelease(work, '2026-12-17');
  writeFileSync(path.join(work, 'app.txt'), 'Mudou após os testes\n'); git('add', 'app.txt');
  assert.throws(() => publishRelease(work, '2026-12-17', true), /candidato mudou/);
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0], base);
});
test('publicador: avanço concorrente na main bloqueia a publicação sem sobrescrever', t => {
  const { root, work, remote, git } = fixture(t);
  prepareRelease(work, '2026-12-17');
  const other = path.join(root, 'other');
  execFileSync('git', ['clone', '-b', 'main', remote, other], { stdio: 'ignore' });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-m', 'Avanço concorrente'], { cwd: other, stdio: 'ignore' });
  execFileSync('git', ['push', 'origin', 'main'], { cwd: other, stdio: 'ignore' });
  const expected = git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0];
  assert.throws(() => publishRelease(work, '2026-12-17', true), /main avançou/);
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0], expected);
  assert.deepEqual(JSON.parse(readFileSync(path.join(work, '.github/nexus-release-state.json'), 'utf8')), empty());
});

test('publicador: uma entrega não pode modificar o workflow do publicador', t => {
  const { work, git } = fixture(t);
  git('switch', 'prepared');
  mkdirSync(path.join(work, '.github/workflows'), { recursive: true });
  writeFileSync(path.join(work, '.github/workflows/alterado.yml'), 'name: Não permitido\n');
  git('add', '.'); git('commit', '-m', 'Candidato inválido');
  const sha = git('rev-parse', 'HEAD');
  git('switch', 'main');
  writeFileSync(path.join(work, '.github/nexus-release-plan.json'), JSON.stringify(plan(sha)));
  git('add', '.'); git('commit', '-m', 'Fixar candidato inválido'); git('push');
  const base = git('rev-parse', 'HEAD');
  assert.throws(() => prepareRelease(work, '2026-12-17'), /não pode alterar o publicador/);
  assert.equal(git('rev-parse', 'HEAD'), base);
  assert.equal(readFileSync(path.join(work, 'app.txt'), 'utf8'), 'Antes\n');
});
