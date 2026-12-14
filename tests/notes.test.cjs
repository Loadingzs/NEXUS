const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { createProjectStore } = require('../electron/projects.cjs');
const { createNoteStore } = require('../electron/notes.cjs');

async function fixture(t, io = fs) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nexus-notes-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const projects = createProjectStore(path.join(root, 'projects.json'));
  const project = await projects.create({ name: 'Atlas' });
  const other = await projects.create({ name: 'Órion' });
  const file = path.join(root, 'notes.json');
  return { root, file, projects, project, other, store: createNoteStore(file, { projects, io }) };
}

test('notas: catálogo vazio não cria arquivo; criação normaliza, separa projetos e persiste', async t => {
  const { store, file, projects, project, other } = await fixture(t);
  assert.deepEqual(await store.list(project.id), []);
  await assert.rejects(fs.readFile(file), { code: 'ENOENT' });
  const projectBytes = await fs.readFile(path.join(path.dirname(file), 'projects.json'), 'utf8');
  const note = await store.create(project.id, { title: '  Decisão  ', content: '  Primeira linha.\nSegunda linha.  ' });
  assert.equal(note.title, 'Decisão');
  assert.equal(note.content, 'Primeira linha.\nSegunda linha.');
  assert.equal(note.projectId, project.id);
  assert.match(note.id, /^[0-9a-f-]{36}$/);
  assert.ok(Number.isFinite(Date.parse(note.createdAt)));
  const another = await store.create(other.id, { title: 'Separada', content: 'Outro contexto.' });
  const reopened = createNoteStore(file, { projects });
  assert.deepEqual(await reopened.list(project.id), [note]);
  assert.deepEqual(await reopened.list(other.id), [another]);
  const returned = await store.list(project.id);
  returned[0].title = 'Mutação';
  assert.deepEqual(await store.list(project.id), [note]);
  assert.equal(await fs.readFile(path.join(path.dirname(file), 'projects.json'), 'utf8'), projectBytes);
});

test('notas: entradas inválidas, metadados e projetos inexistentes não criam arquivo', async t => {
  const { store, file, project } = await fixture(t);
  for (const id of [null, {}, [], '../fora', 10]) {
    await assert.rejects(store.list(id), { code: 'INVALID_INPUT' });
    await assert.rejects(store.create(id, { title: 'Nota', content: 'Texto' }), { code: 'INVALID_INPUT' });
  }
  for (const input of [null, [], {}, { title: ' ', content: 'Texto' }, { title: 'x'.repeat(121), content: 'Texto' },
    { title: 'linha\nnova', content: 'Texto' }, { title: 'Nota', content: ' ' }, { title: 'Nota', content: null },
    { title: 'Nota', content: 'x'.repeat(20001) }, { title: 'Nota', content: '\0' },
    ...['id', 'projectId', 'createdAt', 'path'].map(key => ({ title: 'Nota', content: 'Texto', [key]: 'controlado' }))]) {
    await assert.rejects(store.create(project.id, input), { code: 'INVALID_INPUT' });
  }
  await assert.rejects(store.list(randomUUID()), { code: 'NOT_FOUND' });
  await assert.rejects(store.create(randomUUID(), { title: 'Nota', content: 'Texto' }), { code: 'NOT_FOUND' });
  await assert.rejects(fs.readFile(file), { code: 'ENOENT' });
  const note = await store.create(project.id, { title: 'x'.repeat(120), content: 'x'.repeat(20000) });
  assert.equal(note.content.length, 20000);
});

test('notas: criações concorrentes e listagem não perdem registros', async t => {
  const { store, project } = await fixture(t);
  const pending = Array.from({ length: 20 }, (_, i) => store.create(project.id, { title: `Nota ${i}`, content: 'Texto' }));
  const listing = store.list(project.id);
  assert.deepEqual(await listing, await Promise.all(pending));
});

test('notas: falhas parciais e de substituição preservam arquivo e liberam a fila', async t => {
  let failure = '';
  const io = { ...fs, writeFile: async (file, text, options) => {
    if (failure === 'partial') { await fs.writeFile(file, '{parcial', options); throw new Error('detalhe privado'); }
    return fs.writeFile(file, text, options);
  }, rename: async (...args) => {
    if (failure === 'rename') throw new Error('detalhe privado');
    return fs.rename(...args);
  } };
  const { store, file, root, project } = await fixture(t, io);
  const note = await store.create(project.id, { title: 'Confirmada', content: 'Texto' });
  const original = await fs.readFile(file, 'utf8');
  for (const mode of ['partial', 'rename']) {
    failure = mode;
    await assert.rejects(store.create(project.id, { title: 'Interrompida', content: 'Texto' }), { code: 'STORAGE_ERROR', message: 'Não foi possível acessar as notas. Tente novamente.' });
    assert.equal(await fs.readFile(file, 'utf8'), original);
    assert.deepEqual(await store.list(project.id), [note]);
    assert.deepEqual((await fs.readdir(root)).sort(), ['notes.json', 'projects.json']);
  }
  failure = '';
  await store.create(project.id, { title: 'Recuperada', content: 'Texto' });
  assert.equal((await store.list(project.id)).length, 2);
});

test('notas: corrupção, esquemas inválidos e propriedades extras não são sobrescritos', async t => {
  const { store, file, project } = await fixture(t);
  const note = { id: randomUUID(), projectId: project.id, title: 'Nota', content: 'Texto', createdAt: '2026-01-01T00:00:00.000Z' };
  for (const value of ['{incompleto', JSON.stringify({ version: 2, notes: [] }),
    ...[[note, note], [{ ...note, projectId: '../fora' }], [{ ...note, content: null }],
      [{ ...note, createdAt: 'inválido' }], [{ ...note, token: 'privado' }]].map(notes => JSON.stringify({ version: 1, notes }))]) {
    await fs.writeFile(file, value);
    await assert.rejects(store.list(project.id), { code: 'INVALID_DATA' });
    await assert.rejects(store.create(project.id, { title: 'Nova', content: 'Texto' }), { code: 'INVALID_DATA' });
    assert.equal(await fs.readFile(file, 'utf8'), value);
  }
});

test('notas: limites de leitura e quantidade impedem gravação', async t => {
  const hugeIO = { ...fs, stat: async () => ({ size: 11 * 1024 * 1024 }), readFile: async () => assert.fail('Arquivo grande não deve ser lido') };
  const { store: huge, project } = await fixture(t, hugeIO);
  await assert.rejects(huge.list(project.id), { code: 'INVALID_DATA' });
  await assert.rejects(huge.create(project.id, { title: 'Nota', content: 'Texto' }), { code: 'INVALID_DATA' });
  const { store, file, project: target } = await fixture(t);
  const notes = Array.from({ length: 2000 }, () => ({ id: randomUUID(), projectId: target.id, title: 'Nota', content: 'Texto', createdAt: '2026-01-01T00:00:00.000Z' }));
  const original = JSON.stringify({ version: 1, notes });
  await fs.writeFile(file, original);
  await assert.rejects(store.create(target.id, { title: 'Limite', content: 'Texto' }), { code: 'LIMIT_REACHED' });
  assert.equal(await fs.readFile(file, 'utf8'), original);
});

test('notas: falha ao ler projetos não simula notas vazias nem expõe detalhes privados', async t => {
  const { file, project } = await fixture(t);
  const store = createNoteStore(file, { projects: { list: async () => { throw new Error('caminho privado'); } } });
  await assert.rejects(store.list(project.id), { code: 'STORAGE_ERROR', message: 'Não foi possível acessar as notas. Tente novamente.' });
  await assert.rejects(store.create(project.id, { title: 'Nota', content: 'Texto' }), { code: 'STORAGE_ERROR' });
  await assert.rejects(fs.readFile(file), { code: 'ENOENT' });
});
