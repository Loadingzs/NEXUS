const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { createProjectStore } = require('../electron/projects.cjs');

async function fixture(t, io = fs) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nexus-projects-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'projects.json');
  return { root, file, store: createProjectStore(file, { io }) };
}

test('listar um espaço novo não cria arquivo nem inventa projetos', async t => {
  const { root, store } = await fixture(t);
  assert.deepEqual(await store.list(), []);
  assert.deepEqual(await fs.readdir(root), []);
});

test('criação normaliza campos e persiste identificador e datas em outra instância', async t => {
  const { file, store } = await fixture(t);
  const project = await store.create({ name: '  Projeto fictício  ', description: '  Um teste\nlocal.  ' });
  assert.match(project.id, /^[0-9a-f-]{36}$/);
  assert.equal(project.name, 'Projeto fictício');
  assert.equal(project.description, 'Um teste\nlocal.');
  assert.equal(project.createdAt, project.updatedAt);
  assert.ok(Number.isFinite(Date.parse(project.createdAt)));
  assert.deepEqual(await createProjectStore(file).list(), [project]);
  const returned = await store.list();
  returned[0].name = 'Mutação externa';
  assert.deepEqual(await store.list(), [project]);
});

test('aceita os limites de tamanho e descrição omitida', async t => {
  const { store } = await fixture(t);
  const max = await store.create({ name: 'n'.repeat(80), description: 'd'.repeat(2000) });
  assert.equal(max.name.length, 80);
  assert.equal(max.description.length, 2000);
  assert.equal((await store.create({ name: 'Outro projeto' })).description, '');
});

test('entradas inválidas e propriedades de caminho não gravam dados', async t => {
  const { store, root } = await fixture(t);
  for (const input of [null, [], 'texto', {}, { name: 1 }, { name: ' ' },
    { name: 'n'.repeat(81) }, { name: 'linha\nnova' }, { name: 'a\0b' },
    { name: 'Teste', description: null }, { name: 'Teste', description: {} },
    { name: 'Teste', description: 'd'.repeat(2001) }, { name: 'Teste', description: '\0' },
    { name: 'Teste', path: '../fora' }, { name: 'Teste', id: 'controlado' }]) {
    await assert.rejects(store.create(input), { code: 'INVALID_INPUT' });
  }
  assert.deepEqual(await fs.readdir(root), []);
});

test('criações simultâneas não perdem registros e listagem espera gravações anteriores', async t => {
  const { store } = await fixture(t);
  const creations = Array.from({ length: 25 }, (_, i) => store.create({ name: `Projeto ${i}` }));
  const listing = store.list();
  const created = await Promise.all(creations);
  assert.deepEqual(await listing, created);
  assert.equal(new Set(created.map(project => project.id)).size, 25);
});

test('falha ao substituir arquivo preserva os dados e não bloqueia a próxima criação', async t => {
  let fail = false;
  const io = { ...fs, rename: async (...args) => {
    if (fail) throw Object.assign(new Error('detalhe privado do sistema'), { code: 'EACCES' });
    return fs.rename(...args);
  } };
  const { store, file, root } = await fixture(t, io);
  const initial = await store.create({ name: 'Inicial' });
  const original = await fs.readFile(file, 'utf8');
  fail = true;
  await assert.rejects(store.create({ name: 'Não salvo' }), error => {
    assert.equal(error.code, 'STORAGE_ERROR');
    assert.ok(!error.message.includes('privado'));
    return true;
  });
  assert.equal(await fs.readFile(file, 'utf8'), original);
  assert.deepEqual(await fs.readdir(root), ['projects.json']);
  fail = false;
  const next = await store.create({ name: 'Próximo' });
  assert.deepEqual(await store.list(), [initial, next]);
});

test('falha após escrita parcial não danifica o arquivo confirmado nem deixa temporário', async t => {
  let fail = false;
  const io = { ...fs, writeFile: async (file, text, options) => {
    if (fail) { await fs.writeFile(file, '{parcial', options); throw new Error('disco de teste'); }
    return fs.writeFile(file, text, options);
  } };
  const { store, file, root } = await fixture(t, io);
  const initial = await store.create({ name: 'Confirmado' });
  const original = await fs.readFile(file, 'utf8');
  fail = true;
  await assert.rejects(store.create({ name: 'Interrompido' }), { code: 'STORAGE_ERROR' });
  assert.equal(await fs.readFile(file, 'utf8'), original);
  assert.deepEqual(await store.list(), [initial]);
  assert.deepEqual(await fs.readdir(root), ['projects.json']);
});

test('JSON corrompido não é substituído por um arquivo vazio', async t => {
  const { store, file } = await fixture(t);
  const original = '{conteúdo incompleto';
  await fs.writeFile(file, original);
  await assert.rejects(store.list(), { code: 'INVALID_DATA' });
  await assert.rejects(store.create({ name: 'Novo' }), { code: 'INVALID_DATA' });
  assert.equal(await fs.readFile(file, 'utf8'), original);
});

test('esquema incompatível, IDs duplicados e propriedades extras são preservados e rejeitados', async t => {
  const { store, file } = await fixture(t);
  const p = { id: randomUUID(), name: 'Teste', description: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  for (const document of [{ version: 2, projects: [] }, { version: 1, projects: {} },
    { version: 1, projects: [p, p] }, { version: 1, projects: [{ ...p, id: '../arquivo' }] },
    { version: 1, projects: [{ ...p, description: undefined }] },
    { version: 1, projects: [{ ...p, token: 'não deve chegar ao renderer' }] },
    { version: 1, projects: [{ ...p, updatedAt: 'inválido' }] }]) {
    const original = JSON.stringify(document);
    await fs.writeFile(file, original);
    await assert.rejects(store.list(), { code: 'INVALID_DATA' });
    await assert.rejects(store.create({ name: 'Novo' }), { code: 'INVALID_DATA' });
    assert.equal(await fs.readFile(file, 'utf8'), original);
  }
});

test('arquivo acima do limite não é lido ou sobrescrito', async t => {
  const io = { ...fs, stat: async () => ({ size: 6 * 1024 * 1024 }), readFile: async () => assert.fail('Não deveria ler o arquivo grande') };
  const { store } = await fixture(t, io);
  await assert.rejects(store.list(), { code: 'INVALID_DATA' });
  await assert.rejects(store.create({ name: 'Novo' }), { code: 'INVALID_DATA' });
});

test('erro de leitura é informado sem expor caminho nem transformar o estado em vazio', async t => {
  const io = { ...fs, stat: async () => { throw Object.assign(new Error('caminho privado'), { code: 'EACCES' }); } };
  const { store } = await fixture(t, io);
  await assert.rejects(store.list(), { code: 'STORAGE_ERROR', message: 'Não foi possível acessar os projetos. Tente novamente.' });
});

test('edição preserva identidade, criação e outros projetos, persistindo em outra instância', async t => {
  const { store, file } = await fixture(t);
  const initial = await store.create({ name: 'Inicial', description: 'Antes' });
  const other = await store.create({ name: 'Outro' });
  const updated = await store.update(initial.id, { name: '  Editado  ', description: '  Nova\ndescrição  ' });
  assert.deepEqual(updated, { ...initial, name: 'Editado', description: 'Nova\ndescrição', updatedAt: updated.updatedAt });
  assert.ok(Date.parse(updated.updatedAt) > Date.parse(initial.updatedAt));
  assert.deepEqual(await createProjectStore(file).list(), [updated, other]);
  const original = await fs.readFile(file, 'utf8');
  assert.deepEqual(await store.update(initial.id, { name: ' Editado ', description: 'Nova\ndescrição' }), updated);
  assert.equal(await fs.readFile(file, 'utf8'), original, 'Salvar sem alterações não muda datas nem o arquivo.');
  assert.equal((await store.update(initial.id, { name: 'Editado' })).description, '');
});

test('edição rejeita ID, campos e projeto inexistentes sem alterar o arquivo', async t => {
  const { store, file } = await fixture(t);
  const initial = await store.create({ name: 'Inicial' });
  const original = await fs.readFile(file, 'utf8');
  for (const id of [null, {}, [], '../arquivo', 42, '']) {
    await assert.rejects(store.update(id, { name: 'Novo' }), { code: 'INVALID_INPUT' });
  }
  for (const input of [null, {}, { name: ' ' }, { name: 'a'.repeat(81) },
    { name: 'Novo', description: 'a'.repeat(2001) }, { name: 'Novo', description: null },
    ...['id', 'createdAt', 'updatedAt', 'path'].map(key => ({ name: 'Novo', [key]: 'controlado' }))]) {
    await assert.rejects(store.update(initial.id, input), { code: 'INVALID_INPUT' });
  }
  await assert.rejects(store.update(randomUUID(), { name: 'Novo' }), { code: 'NOT_FOUND' });
  assert.equal(await fs.readFile(file, 'utf8'), original);
});

test('edição com falha não muda campos ou datas e a fila permite repetir', async t => {
  let fail = false;
  const io = { ...fs, rename: async (...args) => {
    if (fail) throw new Error('falha de gravação');
    return fs.rename(...args);
  } };
  const { store, file, root } = await fixture(t, io);
  const initial = await store.create({ name: 'Inicial' });
  const original = await fs.readFile(file, 'utf8');
  fail = true;
  await assert.rejects(store.update(initial.id, { name: 'Editado' }), { code: 'STORAGE_ERROR' });
  assert.equal(await fs.readFile(file, 'utf8'), original);
  assert.deepEqual(await store.list(), [initial]);
  assert.deepEqual(await fs.readdir(root), ['projects.json']);
  fail = false;
  const edits = Array.from({ length: 10 }, (_, i) => store.update(initial.id, { name: `Edição ${i}` }));
  const listing = store.list();
  const saved = await Promise.all(edits);
  assert.deepEqual(await listing, [saved.at(-1)]);
  assert.ok(saved.every((project, i) => Date.parse(project.updatedAt) > Date.parse(i ? saved[i - 1].updatedAt : initial.updatedAt)));
});

test('edição preserva arquivo corrompido e datas ordenadas com relógio atrasado', async t => {
  const { store, file } = await fixture(t);
  const initial = await store.create({ name: 'Inicial' });
  const future = { ...initial, updatedAt: '2099-01-01T00:00:00.000Z' };
  await fs.writeFile(file, JSON.stringify({ version: 1, projects: [future] }));
  const saved = await store.update(initial.id, { name: 'Editado' });
  assert.ok(Date.parse(saved.updatedAt) > Date.parse(future.updatedAt));
  assert.equal(saved.createdAt, initial.createdAt);
  await fs.writeFile(file, '{incompleto');
  await assert.rejects(store.update(initial.id, { name: 'Novo' }), { code: 'INVALID_DATA' });
  assert.equal(await fs.readFile(file, 'utf8'), '{incompleto');
});
