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
