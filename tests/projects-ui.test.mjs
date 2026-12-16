import test from 'node:test';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { mkdtemp, mkdir, rm, rmdir, readFile, writeFile, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

async function desktop(t, prepare = async () => {}) {
  const data = await mkdtemp(path.join(tmpdir(), 'nexus-projects-ui-'));
  const env = { ...process.env, NEXUS_TEST_DATA: data };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NEXUS_DEV_URL;
  const state = { data, file: path.join(data, 'projects.json'), app: undefined, page: undefined };
  const errors = [];
  t.after(async () => {
    if (state.app) await state.app.close();
    await rm(data, { recursive: true, force: true });
    assert.deepEqual(errors, []);
  });
  async function start() {
    state.app = await electron.launch({ args: ['.'], env });
    state.page = await state.app.firstWindow();
    state.page.on('pageerror', error => errors.push(error.message));
    await state.page.getByRole('heading', { name: 'Visão geral.' }).waitFor();
    await state.page.getByRole('button', { name: 'Projetos', exact: true }).click();
  }
  await prepare(state.file);
  await start();
  state.restart = async () => {
    await state.app.close();
    state.app = undefined;
    await start();
  };
  return state;
}

test('notas: busca local normaliza acentos, combina palavras e preserva arquivos e formulários', { timeout: 60000 }, async t => {
  const projects = ['Atlas', 'Órion'].map(name => ({ id: randomUUID(), name, description: '', createdAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' }));
  const notes = [
    { id: randomUUID(), projectId: projects[0].id, title: 'Decisão de arquitetura', content: 'Próxima ação:\nRevisar o protótipo.', createdAt: '2026-12-02T12:00:00.000Z' },
    { id: randomUUID(), projectId: projects[0].id, title: 'Pesquisa [x]', content: 'Comparar opções de interface.', createdAt: '2026-12-03T12:00:00.000Z' },
    { id: randomUUID(), projectId: projects[1].id, title: 'Exclusiva de Órion', content: 'Segredo fictício de outro projeto.', createdAt: '2026-12-04T12:00:00.000Z' },
  ];
  const projectBytes = JSON.stringify({ version: 1, projects });
  const noteBytes = JSON.stringify({ version: 1, notes });
  const state = await desktop(t, async file => {
    await writeFile(file, projectBytes);
    await writeFile(path.join(path.dirname(file), 'notes.json'), noteBytes);
  });
  const page = state.page;
  const file = path.join(state.data, 'notes.json');
  await page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Buscar notas neste projeto' });
  await search.waitFor();
  const titles = () => page.locator('.project-note summary').allTextContents();
  assert.deepEqual(await titles(), ['Pesquisa [x]', 'Decisão de arquitetura']);
  await search.fill('  DECISAO  prototipo ');
  assert.deepEqual(await titles(), ['Decisão de arquitetura']);
  await page.getByRole('status').filter({ hasText: 'Exibindo 1 de 2 notas.' }).waitFor();
  await page.locator('.project-note summary').click();
  assert.equal(await page.locator('.project-note > p').textContent(), notes[0].content);
  await search.fill('OPC\u0327O\u0303ES');
  assert.deepEqual(await titles(), ['Pesquisa [x]']);
  await search.fill('[x]');
  assert.deepEqual(await titles(), ['Pesquisa [x]'], 'A busca trata símbolos como texto literal.');
  await search.fill('Exclusiva');
  await page.getByText('Nenhuma nota corresponde à busca.', { exact: false }).waitFor();
  assert.equal(await page.getByText('Nenhuma nota neste projeto.', { exact: false }).count(), 0);
  assert.deepEqual(await titles(), []);
  await page.getByRole('status').filter({ hasText: 'Exibindo 0 de 2 notas.' }).waitFor();
  await page.getByRole('button', { name: 'Limpar busca' }).click();
  assert.equal(await search.evaluate(element => element === document.activeElement), true);
  assert.deepEqual(await titles(), ['Pesquisa [x]', 'Decisão de arquitetura']);
  await search.fill('  ');
  assert.equal((await titles()).length, 2);
  assert.equal(await readFile(file, 'utf8'), noteBytes);
  assert.equal(await readFile(state.file, 'utf8'), projectBytes);

  await search.fill('decisao');
  await page.locator('.project-note summary').click();
  const edit = page.getByRole('button', { name: 'Editar nota Decisão de arquitetura', exact: true });
  await edit.click();
  assert.equal(await search.isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Limpar busca' }).isDisabled(), true);
  await page.getByRole('textbox', { name: 'Título da nota' }).fill('Rascunho descartado');
  await page.getByRole('button', { name: 'Cancelar nota' }).click();
  assert.equal(await search.inputValue(), 'decisao');
  assert.equal(await readFile(file, 'utf8'), noteBytes);
  await edit.click();
  await page.getByRole('textbox', { name: 'Título da nota' }).fill('Plano revisado');
  await page.getByRole('textbox', { name: 'Conteúdo da nota' }).fill('Novo contexto de pesquisa.');
  await page.getByRole('button', { name: 'Salvar alterações da nota' }).click();
  await page.getByRole('status').filter({ hasText: 'Alterações da nota salvas' }).waitFor();
  assert.equal(await search.inputValue(), '', 'Salvar limpa o filtro para manter a nota visível.');
  assert.equal(await page.getByRole('button', { name: 'Editar nota Plano revisado', exact: true }).evaluate(element => element === document.activeElement), true);
  await search.fill('decisao');
  assert.deepEqual(await titles(), [], 'A busca usa o conteúdo confirmado mais recente.');
  await page.getByRole('button', { name: 'Nova nota' }).click();
  assert.equal(await search.isDisabled(), true);
  await page.getByRole('textbox', { name: 'Título da nota' }).fill('Nova ideia');
  await page.getByRole('textbox', { name: 'Conteúdo da nota' }).fill('Texto recém-salvo.');
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await page.getByRole('status').filter({ hasText: 'Nota salva' }).waitFor();
  assert.equal(await search.inputValue(), '');
  await search.fill('RECEM');
  assert.deepEqual(await titles(), ['Nova ideia']);
  await state.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 720));
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/nexus-notas-busca.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Voltar aos projetos' }).click();
  await page.getByRole('button', { name: 'Ver detalhes de Órion', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  const otherSearch = page.getByRole('searchbox', { name: 'Buscar notas neste projeto' });
  await otherSearch.waitFor();
  assert.equal(await otherSearch.inputValue(), '');
  await otherSearch.fill('pesquisa');
  assert.deepEqual(await titles(), []);
  await otherSearch.fill('exclusiva');
  assert.deepEqual(await titles(), ['Exclusiva de Órion']);
});

test('notas: editar, cancelar, recuperar falha e reiniciar preserva identidade e criação', { timeout: 60000 }, async t => {
  const project = { id: randomUUID(), name: 'Atlas', description: '', createdAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' };
  const note = { id: randomUUID(), projectId: project.id, title: 'Decisão inicial', content: 'Texto original.\nSegunda linha.', createdAt: '2026-12-02T12:00:00.000Z' };
  const original = JSON.stringify({ version: 1, notes: [note] });
  const state = await desktop(t, async file => {
    await writeFile(file, JSON.stringify({ version: 1, projects: [project] }));
    await writeFile(path.join(path.dirname(file), 'notes.json'), original);
  });
  let page = state.page;
  const file = path.join(state.data, 'notes.json');
  await page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  await page.locator('.project-note summary').click();
  const edit = page.getByRole('button', { name: `Editar nota ${note.title}`, exact: true });
  await edit.focus();
  await page.keyboard.press('Enter');
  const titleInput = page.getByRole('textbox', { name: 'Título da nota' });
  const contentInput = page.getByRole('textbox', { name: 'Conteúdo da nota' });
  assert.equal(await titleInput.inputValue(), note.title);
  assert.equal(await contentInput.inputValue(), note.content);
  assert.equal(await titleInput.evaluate(element => element === document.activeElement), true);
  assert.equal(await page.getByRole('button', { name: 'Nova nota' }).isDisabled(), true);
  await titleInput.fill('Descartar');
  await page.getByRole('button', { name: 'Cancelar nota' }).click();
  assert.equal(await readFile(file, 'utf8'), original);
  assert.equal(await edit.evaluate(element => element === document.activeElement), true);
  await edit.click();
  await contentInput.fill('  ');
  await page.getByRole('button', { name: 'Salvar alterações da nota' }).click();
  await page.getByRole('alert').filter({ hasText: 'Informe título e conteúdo' }).waitFor();
  assert.equal(await readFile(file, 'utf8'), original);
  const title = 'Decisão revisada <img src=x onerror=alert(1)>';
  const content = 'Novo contexto.\n<script>alert(1)</script>\nÚltima linha.';
  await titleInput.fill(`  ${title}  `);
  await contentInput.fill(content);
  await state.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 720));
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/nexus-notas-edicao.png', animations: 'disabled' });
  // Trigger real I/O failure only in the temporary test directory.
  const backup = path.join(state.data, 'notes-preservadas.json');
  await rename(file, backup);
  await mkdir(file);
  await page.getByRole('button', { name: 'Salvar alterações da nota' }).click();
  await page.getByRole('alert').filter({ hasText: 'Não foi possível acessar as notas' }).waitFor();
  assert.equal(await titleInput.inputValue(), `  ${title}  `);
  assert.equal(await contentInput.inputValue(), content);
  assert.equal(await page.locator('.project-note summary').textContent(), note.title);
  assert.equal(await page.getByRole('status').filter({ hasText: 'Alterações da nota salvas' }).count(), 0);
  assert.equal(await readFile(backup, 'utf8'), original);
  await rmdir(file);
  await rename(backup, file);
  await page.getByRole('form', { name: 'Editar nota' }).evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await page.getByRole('status').filter({ hasText: 'Alterações da nota salvas' }).waitFor();
  assert.equal(await page.getByRole('form', { name: 'Editar nota' }).count(), 0);
  assert.equal(await page.locator('.project-note summary').textContent(), title);
  assert.equal(await page.locator('.project-note > p').textContent(), content);
  assert.equal(await page.locator('.project-note img, .project-note script').count(), 0);
  const expected = { ...note, title, content };
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { version: 1, notes: [expected] });
  assert.equal(await page.locator('.project-note time').getAttribute('datetime'), note.createdAt);
  assert.equal(await page.getByRole('button', { name: `Editar nota ${title}`, exact: true }).evaluate(element => element === document.activeElement), true);
  await state.restart();
  page = state.page;
  await page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  await page.locator('.project-note summary').click();
  assert.equal(await page.locator('.project-note > p').textContent(), content);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).notes, [expected]);
});

test('notas: criar, cancelar, validar, consultar texto seguro e separar projetos após reinício', { timeout: 60000 }, async t => {
  const projects = ['Atlas', 'Órion'].map(name => ({ id: randomUUID(), name, description: '', createdAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' }));
  const projectBytes = JSON.stringify({ version: 1, projects });
  const state = await desktop(t, file => writeFile(file, projectBytes));
  let page = state.page;
  const file = path.join(state.data, 'notes.json');
  await page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  await page.getByText('Nenhuma nota neste projeto.', { exact: false }).waitFor();
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  await page.getByRole('button', { name: 'Nova nota' }).click();
  const titleInput = page.getByRole('textbox', { name: 'Título da nota' });
  const contentInput = page.getByRole('textbox', { name: 'Conteúdo da nota' });
  assert.equal(await titleInput.evaluate(element => element === document.activeElement), true);
  await titleInput.fill('Descartar');
  await page.getByRole('button', { name: 'Cancelar nota' }).click();
  assert.equal(await page.getByRole('button', { name: 'Nova nota' }).evaluate(element => element === document.activeElement), true);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  await page.getByRole('button', { name: 'Nova nota' }).click();
  await titleInput.fill('   ');
  await contentInput.fill('Preservar preenchimento.');
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await page.getByRole('alert').filter({ hasText: 'Informe título e conteúdo' }).waitFor();
  assert.equal(await contentInput.inputValue(), 'Preservar preenchimento.');
  const title = 'Decisão <img src=x onerror=alert(1)>';
  const content = 'Primeira linha.\n<script>alert(1)</script>\nÚltima linha.';
  await titleInput.fill(`  ${title}  `);
  await contentInput.fill(content);
  await page.getByRole('form', { name: 'Criar nota' }).evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await page.getByRole('status').filter({ hasText: 'Nota salva' }).waitFor();
  assert.equal(await page.getByRole('form', { name: 'Criar nota' }).count(), 0);
  await page.locator('.project-note summary').filter({ hasText: title }).click();
  assert.equal(await page.locator('.project-note p').textContent(), content);
  assert.equal(await page.locator('.project-note img, .project-note script').count(), 0);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).notes.length, 1);
  assert.equal(await readFile(state.file, 'utf8'), projectBytes);
  await state.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 720));
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/nexus-notas.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Voltar aos detalhes' }).click();
  assert.equal(await page.getByRole('button', { name: 'Notas do projeto', exact: true }).evaluate(element => element === document.activeElement), true);
  await page.getByRole('button', { name: 'Voltar aos projetos' }).click();
  await page.getByRole('button', { name: 'Ver detalhes de Órion', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  await page.getByText('Nenhuma nota neste projeto.', { exact: false }).waitFor();
  assert.equal(await page.locator('.project-note').count(), 0);
  await state.restart();
  page = state.page;
  await page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  await page.locator('.project-note summary').filter({ hasText: title }).click();
  assert.equal(await page.locator('.project-note p').textContent(), content);
  await page.getByRole('button', { name: 'Nova nota' }).click();
  await page.screenshot({ path: 'artifacts/nexus-notas-formulario.png', animations: 'disabled' });
});

test('notas: erro de leitura preserva arquivo e falha de gravação mantém formulário para repetir', { timeout: 60000 }, async t => {
  const project = { id: randomUUID(), name: 'Atlas', description: '', createdAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' };
  const state = await desktop(t, file => writeFile(file, JSON.stringify({ version: 1, projects: [project] })));
  const page = state.page;
  const file = path.join(state.data, 'notes.json');
  await writeFile(file, '{incompleto');
  await page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true }).click();
  await page.getByRole('button', { name: 'Notas do projeto', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'arquivo foi preservado' }).waitFor();
  assert.equal(await page.getByText('Nenhuma nota neste projeto.', { exact: false }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Nova nota' }).isDisabled(), true);
  assert.equal(await readFile(file, 'utf8'), '{incompleto');
  await writeFile(file, JSON.stringify({ version: 1, notes: [] }));
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByText('Nenhuma nota neste projeto.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Nova nota' }).click();
  await page.getByRole('textbox', { name: 'Título da nota' }).fill('Recuperável');
  await page.getByRole('textbox', { name: 'Conteúdo da nota' }).fill('Não perder meu texto.');
  const backup = path.join(state.data, 'notes-preservadas.json');
  await rename(file, backup);
  await mkdir(file);
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await page.getByRole('alert').filter({ hasText: 'Não foi possível acessar as notas' }).waitFor();
  assert.equal(await page.getByRole('textbox', { name: 'Título da nota' }).inputValue(), 'Recuperável');
  assert.equal(await page.getByRole('textbox', { name: 'Conteúdo da nota' }).inputValue(), 'Não perder meu texto.');
  assert.equal(await page.getByRole('status').filter({ hasText: 'Nota salva' }).count(), 0);
  await rmdir(file);
  await rename(backup, file);
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await page.getByRole('status').filter({ hasText: 'Nota salva' }).waitFor();
  assert.equal(JSON.parse(await readFile(file, 'utf8')).notes.length, 1);
});

test('projetos: validação, envio duplicado, listagem, texto escapado e reinício pela interface', { timeout: 60000 }, async t => {
  const state = await desktop(t);
  let page = state.page;
  await page.getByRole('heading', { name: 'Seu primeiro projeto começa aqui.' }).waitFor();
  await page.getByRole('button', { name: 'Novo projeto', exact: true }).click();
  await page.getByRole('textbox', { name: /Nome do projeto/ }).fill('   ');
  await page.getByRole('textbox', { name: /Descrição/ }).fill('Pesquisa fictícia de interfaces.');
  await page.getByRole('button', { name: 'Criar projeto', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Informe um nome' }).waitFor();
  assert.equal(await page.getByRole('textbox', { name: /Descrição/ }).inputValue(), 'Pesquisa fictícia de interfaces.');
  await assert.rejects(readFile(state.file), { code: 'ENOENT' });
  await page.getByRole('textbox', { name: /Nome do projeto/ }).fill('  Atlas  ');
  await page.getByRole('form', { name: 'Criar projeto' }).evaluate(form => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await page.getByRole('heading', { name: 'Atlas', exact: true }).waitFor();
  await page.getByRole('status').filter({ hasText: 'Projeto criado e salvo' }).waitFor();
  assert.equal(await page.getByRole('form', { name: 'Criar projeto' }).count(), 0);
  assert.equal(JSON.parse(await readFile(state.file, 'utf8')).projects.length, 1);
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/nexus-projetos.png', animations: 'disabled' });

  await page.reload();
  await page.getByRole('button', { name: 'Projetos', exact: true }).click();
  await page.getByRole('heading', { name: 'Atlas', exact: true }).waitFor();
  await state.restart();
  page = state.page;
  await page.getByRole('heading', { name: 'Atlas', exact: true }).waitFor();
  assert.equal(await page.getByRole('article').count(), 1);

  const literal = 'Texto <img src=x onerror=alert(1)>';
  await page.getByRole('button', { name: 'Novo projeto', exact: true }).click();
  await page.getByRole('textbox', { name: /Nome do projeto/ }).fill(literal);
  await page.getByRole('button', { name: 'Criar projeto', exact: true }).click();
  await page.getByRole('heading', { name: literal, exact: true }).waitFor();
  assert.equal(await page.locator('.project-card img').count(), 0);
  assert.equal(await page.getByRole('article').count(), 2);
});

test('projetos: edição, cancelamento, falha recuperável e reinício preservam identidade e criação', { timeout: 60000 }, async t => {
  const initial = { id: randomUUID(), name: 'Atlas', description: 'Original.', createdAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' };
  const original = JSON.stringify({ version: 1, projects: [initial] });
  const state = await desktop(t, file => writeFile(file, original));
  let page = state.page;
  await page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Detalhes do projeto' });
  await dialog.getByRole('button', { name: 'Editar projeto', exact: true }).click();
  assert.equal(await dialog.getByRole('textbox', { name: /Nome do projeto/ }).inputValue(), 'Atlas');
  assert.equal(await dialog.getByRole('textbox', { name: /Descrição/ }).inputValue(), 'Original.');
  assert.equal(await dialog.getByRole('textbox', { name: /Nome do projeto/ }).evaluate(element => element === document.activeElement), true);
  await dialog.getByRole('textbox', { name: /Nome do projeto/ }).fill('Descartar');
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  assert.equal(await readFile(state.file, 'utf8'), original);
  assert.equal(await dialog.getByRole('button', { name: 'Editar projeto', exact: true }).evaluate(element => element === document.activeElement), true);

  await dialog.getByRole('button', { name: 'Editar projeto', exact: true }).click();
  await dialog.getByRole('textbox', { name: /Nome do projeto/ }).fill(' ');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Informe um nome' }).waitFor();
  assert.equal(await readFile(state.file, 'utf8'), original);
  const name = 'Atlas atualizado <img src=x onerror=alert(1)>';
  const description = 'Novos objetivos.\nSegunda linha.';
  await dialog.getByRole('textbox', { name: /Nome do projeto/ }).fill(name);
  await dialog.getByRole('textbox', { name: /Descrição/ }).fill(description);
  // Produce real I/O failure only inside this disposable fixture; preserve the original bytes.
  const backup = path.join(state.data, 'preservado.json');
  await rename(state.file, backup);
  await mkdir(state.file);
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Não foi possível acessar' }).waitFor();
  assert.equal(await dialog.getByRole('textbox', { name: /Nome do projeto/ }).inputValue(), name);
  assert.equal(await dialog.getByRole('textbox', { name: /Descrição/ }).inputValue(), description);
  assert.equal(await dialog.getByRole('status').count(), 0);
  assert.equal(await readFile(backup, 'utf8'), original);
  await rmdir(state.file);
  await rename(backup, state.file);
  await dialog.getByRole('form', { name: 'Editar projeto' }).evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await dialog.getByRole('status').filter({ hasText: 'Projeto salvo' }).waitFor();
  assert.equal(await dialog.getByRole('form').count(), 0);
  assert.equal(await dialog.getByRole('heading', { name, exact: true }).count(), 1);
  assert.equal(await dialog.locator('.project-details-description').textContent(), description);
  assert.equal(await dialog.locator('img').count(), 0);
  const saved = JSON.parse(await readFile(state.file, 'utf8')).projects;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, initial.id);
  assert.equal(saved[0].createdAt, initial.createdAt);
  assert.ok(Date.parse(saved[0].updatedAt) > Date.parse(initial.updatedAt));
  assert.equal(await dialog.locator('time').nth(1).getAttribute('datetime'), saved[0].updatedAt);
  await dialog.getByRole('button', { name: 'Editar projeto', exact: true }).click();
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/nexus-edicao.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await dialog.getByRole('button', { name: 'Voltar aos projetos' }).click();
  assert.equal(await page.getByRole('article', { name, exact: true }).count(), 1);
  await state.restart();
  page = state.page;
  await page.getByRole('button', { name: `Ver detalhes de ${name}`, exact: true }).click();
  assert.equal(await page.getByRole('dialog').locator('.project-details-description').textContent(), description);
  assert.deepEqual(JSON.parse(await readFile(state.file, 'utf8')).projects, saved);
});

test('projetos: falha real de armazenamento mantém formulário e permite tentar novamente', { timeout: 60000 }, async t => {
  const state = await desktop(t);
  const page = state.page;
  await page.getByRole('heading', { name: 'Seu primeiro projeto começa aqui.' }).waitFor();
  await page.getByRole('button', { name: 'Novo projeto', exact: true }).click();
  await page.getByRole('textbox', { name: /Nome do projeto/ }).fill('Projeto recuperável');
  await page.getByRole('textbox', { name: /Descrição/ }).fill('Manter meu preenchimento.');
  // A directory at the file destination produces a real I/O failure inside the temporary fixture.
  await mkdir(state.file);
  await page.getByRole('button', { name: 'Criar projeto', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Não foi possível acessar' }).waitFor();
  assert.equal(await page.getByRole('textbox', { name: /Nome do projeto/ }).inputValue(), 'Projeto recuperável');
  assert.equal(await page.getByRole('textbox', { name: /Descrição/ }).inputValue(), 'Manter meu preenchimento.');
  assert.equal(await page.getByRole('article').count(), 0);
  assert.equal(await page.getByRole('status').filter({ hasText: 'Projeto criado' }).count(), 0);
  await rmdir(state.file);
  await page.getByRole('button', { name: 'Criar projeto', exact: true }).click();
  await page.getByRole('heading', { name: 'Projeto recuperável', exact: true }).waitFor();
  assert.equal(JSON.parse(await readFile(state.file, 'utf8')).projects.length, 1);
});

test('projetos: falha de leitura não simula lista vazia e pode ser recuperada pelo usuário', { timeout: 60000 }, async t => {
  const original = '{json incompleto';
  const state = await desktop(t, file => writeFile(file, original));
  const page = state.page;
  await page.getByRole('alert').filter({ hasText: 'arquivo foi preservado' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Seu primeiro projeto começa aqui.' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Novo projeto', exact: true }).isDisabled(), true);
  assert.equal(await readFile(state.file, 'utf8'), original);
  await writeFile(state.file, JSON.stringify({ version: 1, projects: [] }));
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByRole('heading', { name: 'Seu primeiro projeto começa aqui.' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Novo projeto', exact: true }).isEnabled(), true);
});

test('projetos: detalhes completos, datas, fechamento e foco por teclado sem alterar os dados', { timeout: 60000 }, async t => {
  const description = [
    'Objetivo: organizar uma pesquisa fictícia.',
    ...Array.from({ length: 8 }, (_, index) => `Etapa ${index + 1}: registrar descobertas e próximos passos.`),
    '<img src=x onerror=alert(1)>',
    'Última linha: conferir a descrição completa.',
  ].join('\n');
  const createdAt = '2026-12-01T12:00:00.000Z';
  const updatedAt = '2026-12-10T15:30:00.000Z';
  const projects = [
    { id: randomUUID(), name: 'Atlas', description: '', createdAt, updatedAt },
    { id: randomUUID(), name: 'Órion', description, createdAt, updatedAt },
  ];
  const original = JSON.stringify({ version: 1, projects });
  const state = await desktop(t, file => writeFile(file, original));
  const page = state.page;
  const openOrion = page.getByRole('button', { name: 'Ver detalhes de Órion', exact: true });
  await openOrion.waitFor();
  const clipped = await page.getByRole('article', { name: 'Órion' }).locator('.project-description').evaluate(element => element.scrollHeight > element.clientHeight);
  assert.equal(clipped, true);
  await openOrion.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Detalhes do projeto' });
  async function verifyKeyboardCycle(key) {
    let reachedReturn = false;
    // Scrollable dialogs can be a native focus stop in addition to their buttons.
    for (let step = 0; step < 8; step++) {
      await page.keyboard.press(key);
      assert.equal(await dialog.evaluate(element => element.contains(document.activeElement)), true);
      if (await dialog.getByRole('button', { name: 'Voltar aos projetos' }).evaluate(element => element === document.activeElement)) reachedReturn = true;
    }
    assert.equal(reachedReturn, true, 'O botão de retorno deve ser alcançável pelo teclado.');
  }
  await dialog.waitFor();
  assert.equal(await dialog.getByRole('heading', { name: 'Órion', exact: true }).count(), 1);
  assert.equal(await dialog.locator('.project-details-description').textContent(), description);
  assert.equal(await dialog.locator('time').nth(0).getAttribute('datetime'), createdAt);
  assert.equal(await dialog.locator('time').nth(1).getAttribute('datetime'), updatedAt);
  assert.equal(await dialog.locator('img').count(), 0);
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/nexus-detalhes.png', animations: 'disabled' });
  assert.equal(await dialog.getByRole('button', { name: 'Fechar detalhes' }).evaluate(element => element === document.activeElement), true);
  await verifyKeyboardCycle('Shift+Tab');
  await verifyKeyboardCycle('Tab');
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.equal(await openOrion.evaluate(element => element === document.activeElement), true);

  const openAtlas = page.getByRole('button', { name: 'Ver detalhes de Atlas', exact: true });
  await openAtlas.click();
  await dialog.getByRole('heading', { name: 'Atlas', exact: true }).waitFor();
  assert.equal(await dialog.locator('.project-details-description').textContent(), 'Sem descrição.');
  await dialog.getByRole('button', { name: 'Fechar detalhes' }).click();
  assert.equal(await openAtlas.evaluate(element => element === document.activeElement), true);
  await state.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 720));
  await openOrion.click();
  await dialog.waitFor();
  await verifyKeyboardCycle('Shift+Tab');
  await verifyKeyboardCycle('Tab');
  await page.screenshot({ path: 'artifacts/nexus-detalhes-compacto.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Voltar aos projetos' }).click();
  assert.equal(await dialog.count(), 0);
  await openOrion.click();
  const bounds = await dialog.boundingBox();
  await page.mouse.click(bounds.x - 10, bounds.y + 20);
  assert.equal(await dialog.count(), 0);
  assert.equal(await openOrion.evaluate(element => element === document.activeElement), true);
  assert.equal(await readFile(state.file, 'utf8'), original);
});
