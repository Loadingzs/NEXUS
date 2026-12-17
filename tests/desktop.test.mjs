import test from 'node:test';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { mkdtemp, mkdir, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('desktop: isolamento, navegação, comandos e preferências persistentes', { timeout: 60000 }, async () => {
  const data = await mkdtemp(path.join(tmpdir(), 'nexus-test-'));
  const env = { ...process.env, NEXUS_TEST_DATA: data };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NEXUS_DEV_URL;
  let app;
  try {
    app = await electron.launch({ args: ['.'], env });
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.getByRole('heading', { name: 'Visão geral.' }).waitFor();
    const metadata = await page.evaluate(() => window.nexus.getInfo());
    assert.equal(metadata.version, '0.1.0');
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    const preferences = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences());
    assert.equal(preferences.nodeIntegration, false);
    assert.equal(preferences.contextIsolation, true);
    assert.equal(preferences.sandbox, true);
    await mkdir('artifacts', { recursive: true });
    await page.screenshot({ path: 'artifacts/nexus-etapa-1.png', animations: 'disabled' });

    await page.getByRole('button', { name: 'Explorar meu espaço' }).click();
    await page.getByRole('heading', { name: 'Projetos.' }).waitFor();
    await page.getByRole('button', { name: 'Memória', exact: true }).click();
    await page.getByRole('heading', { name: 'Memória.' }).waitFor();
    await page.getByRole('button', { name: 'Recolher navegação' }).click();
    await page.getByRole('button', { name: 'Expandir navegação' }).click();

    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', { name: 'Central de comandos' }).waitFor();
    await page.getByRole('textbox', { name: 'Buscar destino' }).fill('preferencias');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Preferências.' }).waitFor();
    await page.getByRole('button', { name: 'Local Modelos no seu computador, com Ollama.' }).click();
    assert.equal(await page.getByRole('button', { name: 'Local Modelos no seu computador, com Ollama.' }).getAttribute('aria-pressed'), 'true');
    await page.reload();
    await page.getByRole('button', { name: 'Preferências', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Local Modelos no seu computador, com Ollama.' }).getAttribute('aria-pressed'), 'true');

    await page.keyboard.press('Control+k');
    await page.getByRole('textbox', { name: 'Buscar destino' }).fill('zzzz');
    await page.getByText('Nenhum destino encontrado', { exact: false }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    if (app) await app.close();
    await rm(data, { recursive: true, force: true });
  }
});

test('desktop: API restrita cria e lista projetos após recarga e reinício completo', { timeout: 60000 }, async () => {
  const data = await mkdtemp(path.join(tmpdir(), 'nexus-projects-desktop-'));
  const env = { ...process.env, NEXUS_TEST_DATA: data };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NEXUS_DEV_URL;
  let app;
  try {
    app = await electron.launch({ args: ['.'], env });
    let page = await app.firstWindow();
    await page.getByRole('heading', { name: 'Visão geral.' }).waitFor();
    assert.deepEqual(await page.evaluate(() => Object.keys(window.nexus).sort()), ['createNote', 'createProject', 'getInfo', 'getMemory', 'listNotes', 'listProjects', 'updateNote', 'updateProject']);
    assert.deepEqual(await page.evaluate(() => window.nexus.listProjects()), { ok: true, value: [] });
    const invalid = await page.evaluate(() => window.nexus.createProject({ name: ' ', path: '../fora' }));
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error.code, 'INVALID_INPUT');
    await assert.rejects(readFile(path.join(data, 'projects.json')), { code: 'ENOENT' });
    const created = await page.evaluate(() => window.nexus.createProject({ name: ' Projeto de teste ', description: 'Dados fictícios.' }));
    assert.equal(created.ok, true);
    assert.equal(created.value.name, 'Projeto de teste');
    assert.equal(created.value.description, 'Dados fictícios.');
    const invalidEdit = await page.evaluate(id => window.nexus.updateProject(id, { name: 'Novo', createdAt: 'controlado' }), created.value.id);
    assert.equal(invalidEdit.error.code, 'INVALID_INPUT');
    const edited = await page.evaluate(id => window.nexus.updateProject(id, { name: 'Projeto editado', description: 'Atualizado.' }), created.value.id);
    assert.equal(edited.ok, true);
    assert.equal(edited.value.id, created.value.id);
    assert.equal(edited.value.createdAt, created.value.createdAt);
    const invalidNote = await page.evaluate(id => window.nexus.createNote(id, { title: 'Nota', content: 'Texto', path: '../fora' }), created.value.id);
    assert.equal(invalidNote.error.code, 'INVALID_INPUT');
    const note = await page.evaluate(id => window.nexus.createNote(id, { title: 'Decisão', content: 'Contexto fictício.' }), created.value.id);
    assert.equal(note.ok, true);
    const invalidNoteEdit = await page.evaluate(({ projectId, id }) => window.nexus.updateNote(projectId, id, { title: 'Novo', content: 'Texto', createdAt: 'controlado' }), { projectId: created.value.id, id: note.value.id });
    assert.equal(invalidNoteEdit.error.code, 'INVALID_INPUT');
    const editedNote = await page.evaluate(({ projectId, id }) => window.nexus.updateNote(projectId, id, { title: 'Decisão atualizada', content: 'Contexto atualizado.' }), { projectId: created.value.id, id: note.value.id });
    assert.equal(editedNote.ok, true);
    assert.equal(editedNote.value.createdAt, note.value.createdAt);
    await page.reload();
    await page.getByRole('heading', { name: 'Visão geral.' }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.nexus.listProjects()), { ok: true, value: [edited.value] });
    await app.close();
    app = undefined;
    app = await electron.launch({ args: ['.'], env });
    page = await app.firstWindow();
    await page.getByRole('heading', { name: 'Visão geral.' }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.nexus.listProjects()), { ok: true, value: [edited.value] });
    assert.equal(JSON.parse(await readFile(path.join(data, 'projects.json'), 'utf8')).version, 1);
    assert.deepEqual(await page.evaluate(id => window.nexus.listNotes(id), created.value.id), { ok: true, value: [editedNote.value] });
    assert.deepEqual(await page.evaluate(() => window.nexus.getMemory()), { ok: true, value: { projects: [edited.value], notes: [editedNote.value] } });
    // A navigation initiated by the privileged test process simulates an unexpected origin.
    await app.evaluate(async ({ BrowserWindow }) => {
      await BrowserWindow.getAllWindows()[0].loadURL('data:text/html,<title>Origem de teste</title>');
    });
    await assert.rejects(page.evaluate(() => window.nexus.listProjects()), /Origem não autorizada/);
    await assert.rejects(page.evaluate(() => window.nexus.getMemory()), /Origem não autorizada/);
    await assert.rejects(page.evaluate(() => window.nexus.createProject({ name: 'Não autorizado' })), /Origem não autorizada/);
    await assert.rejects(page.evaluate(id => window.nexus.updateProject(id, { name: 'Não autorizado' }), created.value.id), /Origem não autorizada/);
    await assert.rejects(page.evaluate(id => window.nexus.listNotes(id), created.value.id), /Origem não autorizada/);
    await assert.rejects(page.evaluate(id => window.nexus.createNote(id, { title: 'Bloqueada', content: 'Texto' }), created.value.id), /Origem não autorizada/);
    await assert.rejects(page.evaluate(({ projectId, id }) => window.nexus.updateNote(projectId, id, { title: 'Bloqueada', content: 'Texto' }), { projectId: created.value.id, id: note.value.id }), /Origem não autorizada/);
    assert.equal(JSON.parse(await readFile(path.join(data, 'notes.json'), 'utf8')).notes.length, 1);
    assert.equal(JSON.parse(await readFile(path.join(data, 'projects.json'), 'utf8')).projects.length, 1);
  } finally {
    if (app) await app.close();
    await rm(data, { recursive: true, force: true });
  }
});
