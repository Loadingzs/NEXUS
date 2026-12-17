import test from 'node:test';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

const KEY = 'nexus.memory.view';
function catalog() {
  const createdAt = new Date(Date.now() - 90 * 86400000).toISOString();
  const projects = ['Atlas', 'Órion', 'Vazio'].map(name => ({ id: randomUUID(), name, description: '', createdAt, updatedAt: createdAt }));
  const notes = Array.from({ length: 45 }, (_, i) => ({
    id: randomUUID(), projectId: projects[i % 2].id,
    title: i === 0 ? 'Zeta decisão' : i === 1 ? 'Árvore [x]' : `Nota ${String(i).padStart(2, '0')}`,
    content: i === 0 ? 'Ação: revisar o protótipo.\nDecisões locais.' : i === 3 ? '<img src=x onerror=alert(1)>\nTexto seguro.' : `Conteúdo fictício ${i}.`,
    createdAt: new Date(Date.now() - 3600000 - i * 86400000).toISOString(),
  }));
  return { projects, notes };
}
async function desktop(t, value = catalog(), configure = async () => {}) {
  const data = await mkdtemp(path.join(tmpdir(), 'nexus-memory-ui-'));
  const files = { projects: path.join(data, 'projects.json'), notes: path.join(data, 'notes.json') };
  const bytes = { projects: JSON.stringify({ version: 1, projects: value.projects }), notes: JSON.stringify({ version: 1, notes: value.notes }) };
  await writeFile(files.projects, bytes.projects);
  await writeFile(files.notes, bytes.notes);
  const env = { ...process.env, NEXUS_TEST_DATA: data };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NEXUS_DEV_URL;
  const errors = [];
  const state = { data, files, bytes, value, app: undefined, page: undefined };
  async function start() {
    state.app = await electron.launch({ args: ['.'], env });
    state.page = await state.app.firstWindow();
    state.page.on('pageerror', error => errors.push(error.message));
    await configure(state.page);
    await state.page.getByRole('button', { name: 'Memória', exact: true }).click();
    await state.page.getByRole('heading', { name: 'Memória.' }).waitFor();
    await state.page.getByText('Carregando memória…', { exact: true }).waitFor({ state: 'hidden' });
  }
  t.after(async () => { if (state.app) await state.app.close(); await rm(data, { recursive: true, force: true }); assert.deepEqual(errors, []); });
  state.restart = async () => { await state.app.close(); state.app = undefined; await start(); };
  await start();
  return state;
}
const titles = page => page.locator('.memory-card h2').allTextContents();

test('memória: catálogo, resumos, busca, filtros, datas, ordenação e paginação sem gravações', { timeout: 60000 }, async t => {
  const state = await desktop(t);
  const { page, value } = state;
  await page.getByText('45 notas salvas', { exact: true }).waitFor();
  assert.equal((await titles(page)).length, 20);
  assert.equal((await titles(page))[0], 'Zeta decisão');
  await page.getByRole('button', { name: 'Mostrar mais notas' }).click();
  assert.equal((await titles(page)).length, 40);
  await page.getByRole('button', { name: 'Mostrar mais notas' }).click();
  assert.equal((await titles(page)).length, 45);
  assert.equal(await page.getByRole('button', { name: 'Mostrar mais notas' }).count(), 0);
  await page.getByText('Resumo por projeto', { exact: true }).click();
  assert.equal(await page.getByRole('article', { name: 'Resumo de Atlas', exact: true }).getByText('23 notas', { exact: true }).count(), 1);
  assert.equal(await page.getByRole('article', { name: 'Resumo de Órion', exact: true }).getByText('22 notas', { exact: true }).count(), 1);
  assert.equal(await page.getByRole('article', { name: 'Resumo de Vazio', exact: true }).getByText('Ainda sem notas', { exact: true }).count(), 1);
  const search = page.getByRole('searchbox', { name: 'Buscar em toda a memória' });
  await page.keyboard.press('Control+f');
  assert.equal(await search.evaluate(element => element === document.activeElement), true);
  await search.fill('  ACA\u0327O  PROTOTIPO  ');
  assert.deepEqual(await titles(page), ['Zeta decisão']);
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(), '');
  assert.equal((await titles(page)).length, 20, 'Alterar filtro volta à primeira página.');
  await search.fill('[x]');
  assert.deepEqual(await titles(page), ['Árvore [x]']);
  await search.fill('ORION');
  await page.getByRole('combobox', { name: 'Projeto', exact: true }).selectOption(value.projects[0].id);
  await page.getByText('Nenhuma nota corresponde aos filtros.', { exact: false }).waitFor();
  assert.equal(await page.getByText('Nenhuma nota salva ainda.', { exact: false }).count(), 0);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  assert.equal(await search.evaluate(element => element === document.activeElement), true);
  await page.getByRole('combobox', { name: 'Ordenar notas' }).selectOption('oldest');
  assert.equal((await titles(page))[0], 'Nota 44');
  await page.getByRole('combobox', { name: 'Ordenar notas' }).selectOption('title');
  assert.equal((await titles(page))[0], 'Árvore [x]');
  await page.getByRole('combobox', { name: 'Período de criação' }).selectOption('7');
  assert.equal((await titles(page)).length, 7);
  await page.getByRole('combobox', { name: 'Projeto', exact: true }).selectOption(value.projects[0].id);
  assert.equal((await titles(page)).length, 4);
  await page.getByRole('combobox', { name: 'Projeto', exact: true }).selectOption('');
  await page.getByRole('combobox', { name: 'Período de criação' }).selectOption('30');
  await page.getByRole('status').filter({ hasText: 'Exibindo 20 de 30 notas encontradas' }).waitFor();
  await state.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 720));
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/nexus-memoria.png', animations: 'disabled' });
  assert.equal(await readFile(state.files.projects, 'utf8'), state.bytes.projects);
  assert.equal(await readFile(state.files.notes, 'utf8'), state.bytes.notes);
});

test('memória: abre a nota exata, edita, cria pelo resumo e atualiza o catálogo sem recarga', { timeout: 60000 }, async t => {
  const state = await desktop(t);
  const { page, value } = state;
  const search = page.getByRole('searchbox', { name: 'Buscar em toda a memória' });
  await search.fill('Nota 25');
  await page.getByRole('button', { name: 'Abrir nota Nota 25', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Detalhes do projeto' });
  await dialog.locator('.project-note[open] summary').filter({ hasText: 'Nota 25' }).waitFor();
  assert.equal(await dialog.locator('.project-note[open] summary').evaluate(element => element === document.activeElement), true);
  assert.equal(await dialog.getByRole('heading', { name: 'Órion', exact: true }).count(), 1);
  await dialog.getByRole('button', { name: 'Editar nota Nota 25', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Título da nota' }).fill('Renomeada');
  await dialog.getByRole('textbox', { name: 'Conteúdo da nota' }).fill('Conteúdo novo.');
  await dialog.getByRole('button', { name: 'Salvar alterações da nota' }).click();
  await dialog.getByRole('status').filter({ hasText: 'Alterações da nota salvas' }).waitFor();
  await dialog.getByRole('button', { name: 'Voltar à memória' }).click();
  assert.equal(await search.evaluate(element => element === document.activeElement), true, 'Se o resultado saiu do filtro, o foco retorna à busca.');
  assert.deepEqual(await titles(page), []);
  await search.fill('Renomeada');
  assert.deepEqual(await titles(page), ['Renomeada']);
  const saved = JSON.parse(await readFile(state.files.notes, 'utf8')).notes.find(note => note.id === value.notes[25].id);
  assert.deepEqual(saved, { ...value.notes[25], title: 'Renomeada', content: 'Conteúdo novo.' });
  await page.getByRole('button', { name: 'Abrir nota Renomeada', exact: true }).click();
  await dialog.getByRole('button', { name: 'Voltar à memória' }).click();
  assert.equal(await page.getByRole('button', { name: 'Abrir nota Renomeada', exact: true }).evaluate(element => element === document.activeElement), true);
  await page.getByText('Resumo por projeto', { exact: true }).click();
  await page.getByRole('button', { name: 'Abrir notas de Vazio', exact: true }).click();
  await dialog.getByText('Nenhuma nota neste projeto.', { exact: false }).waitFor();
  await dialog.getByRole('button', { name: 'Nova nota' }).click();
  await dialog.getByRole('textbox', { name: 'Título da nota' }).fill('Primeira nota do Vazio');
  await dialog.getByRole('textbox', { name: 'Conteúdo da nota' }).fill('Nova memória local.');
  await dialog.getByRole('button', { name: 'Salvar nota' }).click();
  await dialog.getByRole('status').filter({ hasText: 'Nota salva' }).waitFor();
  await dialog.getByRole('button', { name: 'Voltar à memória' }).click();
  await page.getByText('46 notas salvas', { exact: true }).waitFor();
  assert.equal(await page.getByRole('article', { name: 'Resumo de Vazio', exact: true }).getByText('1 nota', { exact: true }).count(), 1);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await search.fill('img');
  await page.getByRole('button', { name: 'Abrir nota Nota 03', exact: true }).click();
  assert.equal(await dialog.locator('.project-note[open] > p').textContent(), value.notes[3].content);
  assert.equal(await dialog.locator('.project-note img').count(), 0);
});

test('memória: preferências persistem ao navegar e reiniciar; valores inválidos são recuperáveis', { timeout: 60000 }, async t => {
  const state = await desktop(t);
  let page = state.page;
  await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).fill('Ação');
  await page.getByRole('combobox', { name: 'Projeto', exact: true }).selectOption(state.value.projects[0].id);
  await page.getByRole('combobox', { name: 'Ordenar notas' }).selectOption('oldest');
  await page.getByRole('combobox', { name: 'Período de criação' }).selectOption('30');
  await page.getByRole('button', { name: 'Projetos', exact: true }).click();
  await page.getByRole('button', { name: 'Memória', exact: true }).click();
  assert.equal(await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).inputValue(), 'Ação');
  await state.restart(); page = state.page;
  assert.equal(await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).inputValue(), 'Ação');
  assert.equal(await page.getByRole('combobox', { name: 'Projeto', exact: true }).inputValue(), state.value.projects[0].id);
  assert.equal(await page.getByRole('combobox', { name: 'Ordenar notas' }).inputValue(), 'oldest');
  assert.equal(await page.getByRole('combobox', { name: 'Período de criação' }).inputValue(), '30');
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ query: 42, projectId: '00000000-0000-4000-8000-000000000000', sort: 'inválido', period: 'inválido' })), KEY);
  await page.reload(); await page.getByRole('button', { name: 'Memória', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).waitFor();
  assert.equal(await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).inputValue(), '');
  assert.equal(await page.getByRole('combobox', { name: 'Projeto', exact: true }).inputValue(), '');
  assert.equal(await page.getByRole('combobox', { name: 'Ordenar notas' }).inputValue(), 'newest');
  assert.equal(await page.getByRole('combobox', { name: 'Período de criação' }).inputValue(), 'all');
  assert.equal(await readFile(state.files.notes, 'utf8'), state.bytes.notes);
});

test('memória: armazenamento de preferências indisponível mantém filtros funcionais na sessão', { timeout: 60000 }, async t => {
  const state = await desktop(t, catalog(), async page => {
    await page.evaluate(() => { Object.defineProperty(Storage.prototype, 'setItem', { value() { throw new Error('Indisponível para teste'); } }); });
  });
  const page = state.page;
  await page.getByRole('status').filter({ hasText: 'somente nesta sessão' }).waitFor();
  await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).fill('prototipo');
  assert.deepEqual(await titles(page), ['Zeta decisão']);
  assert.equal(await readFile(state.files.notes, 'utf8'), state.bytes.notes);
});

test('memória: vazio real, erro de dados preservados e recuperação pelo botão', { timeout: 60000 }, async t => {
  const state = await desktop(t, { projects: [], notes: [] });
  const { page, files } = state;
  await page.getByRole('heading', { name: 'Sua memória começa com um projeto.' }).waitFor();
  await page.getByRole('button', { name: 'Criar meu primeiro projeto' }).click();
  await page.getByRole('heading', { name: 'Projetos.' }).waitFor();
  const value = catalog();
  await writeFile(files.projects, JSON.stringify({ version: 1, projects: value.projects }));
  await writeFile(files.notes, '{incompleto');
  await page.getByRole('button', { name: 'Memória', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'arquivo foi preservado' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Sua memória começa com um projeto.' }).count(), 0);
  assert.equal(await page.locator('.memory-totals').count(), 0);
  assert.equal(await readFile(files.notes, 'utf8'), '{incompleto');
  await writeFile(files.notes, JSON.stringify({ version: 1, notes: [] }));
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByText('Nenhuma nota salva ainda.', { exact: false }).waitFor();
  await writeFile(files.notes, JSON.stringify({ version: 1, notes: value.notes }));
  await page.getByRole('button', { name: 'Atualizar memória' }).click();
  await page.getByText('45 notas salvas', { exact: true }).waitFor();
});
