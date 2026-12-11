import test from 'node:test';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { mkdtemp, mkdir, rm, rmdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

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
