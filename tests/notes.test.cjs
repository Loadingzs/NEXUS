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

test('memória: reúne projetos e notas confirmadas sem expor notas órfãs ou alterar arquivos', async t => {
  const { store, projects, file, project, other } = await fixture(t);
  assert.deepEqual(await store.memory(), { projects: [project, other], notes: [] });
  await assert.rejects(fs.readFile(file), { code: 'ENOENT' });
  const pending = store.create(project.id, { title: 'Decisão', content: 'Texto fictício' });
  const memory = store.memory();
  const note = await pending;
  assert.deepEqual(await memory, { projects: [project, other], notes: [note] });
  const orphan = { ...note, id: randomUUID(), projectId: randomUUID(), title: 'Órfã' };
  const bytes = JSON.stringify({ version: 1, notes: [note, orphan] });
  await fs.writeFile(file, bytes);
  assert.deepEqual(await store.memory(), { projects: await projects.list(), notes: [note] });
  assert.equal(await fs.readFile(file, 'utf8'), bytes);
  await fs.writeFile(file, '{incompleto');
  await assert.rejects(store.memory(), { code: 'INVALID_DATA' });
  assert.equal(await fs.readFile(file, 'utf8'), '{incompleto');
});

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

test('edição de notas preserva ID, vínculo, criação, outras notas e formato existente', async t => {
  const { store, file, project, other, projects } = await fixture(t);
  const initial = await store.create(project.id, { title: 'Antes', content: 'Texto original' });
  const second = await store.create(other.id, { title: 'Outra', content: 'Outro contexto' });
  const updated = await store.update(project.id, initial.id, { title: '  Depois  ', content: '  Nova\nlinha  ' });
  assert.deepEqual(updated, { ...initial, title: 'Depois', content: 'Nova\nlinha' });
  const reopened = createNoteStore(file, { projects });
  assert.deepEqual(await reopened.list(project.id), [updated]);
  assert.deepEqual(await reopened.list(other.id), [second]);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).version, 1);
  const bytes = await fs.readFile(file, 'utf8');
  assert.deepEqual(await store.update(project.id, initial.id, { title: ' Depois ', content: 'Nova\nlinha' }), updated);
  assert.equal(await fs.readFile(file, 'utf8'), bytes, 'Salvar os mesmos valores não regrava o arquivo.');
});

test('edição de notas rejeita campos, IDs inválidos e vínculo a outro projeto sem gravar', async t => {
  const { store, file, project, other } = await fixture(t);
  await assert.rejects(store.update(project.id, randomUUID(), { title: 'Nota', content: 'Texto' }), { code: 'NOT_FOUND' });
  await assert.rejects(fs.readFile(file), { code: 'ENOENT' });
  const initial = await store.create(project.id, { title: 'Inicial', content: 'Texto' });
  const bytes = await fs.readFile(file, 'utf8');
  for (const id of [null, {}, [], 1, '../fora', '']) {
    await assert.rejects(store.update(project.id, id, { title: 'Novo', content: 'Texto' }), { code: 'INVALID_INPUT' });
    await assert.rejects(store.update(id, initial.id, { title: 'Novo', content: 'Texto' }), { code: 'INVALID_INPUT' });
  }
  for (const input of [null, [], {}, { title: ' ', content: 'Texto' }, { title: 'a'.repeat(121), content: 'Texto' },
    { title: 'Novo', content: 'a'.repeat(20001) }, { title: 'Novo', content: ' ' },
    ...['id', 'projectId', 'createdAt', 'path'].map(key => ({ title: 'Novo', content: 'Texto', [key]: 'controlado' }))]) {
    await assert.rejects(store.update(project.id, initial.id, input), { code: 'INVALID_INPUT' });
  }
  await assert.rejects(store.update(other.id, initial.id, { title: 'Novo', content: 'Texto' }), { code: 'NOT_FOUND' });
  await assert.rejects(store.update(randomUUID(), initial.id, { title: 'Novo', content: 'Texto' }), { code: 'NOT_FOUND' });
  assert.equal(await fs.readFile(file, 'utf8'), bytes);
});

test('edição de notas com falha parcial ou de substituição preserva dados e permite repetir', async t => {
  let failure = '';
  const io = { ...fs, writeFile: async (file, text, options) => {
    if (failure === 'partial') { await fs.writeFile(file, '{parcial', options); throw new Error('disco de teste'); }
    return fs.writeFile(file, text, options);
  }, rename: async (...args) => {
    if (failure === 'rename') throw new Error('disco de teste');
    return fs.rename(...args);
  } };
  const { store, file, root, project } = await fixture(t, io);
  const initial = await store.create(project.id, { title: 'Inicial', content: 'Texto original' });
  const bytes = await fs.readFile(file, 'utf8');
  for (const mode of ['partial', 'rename']) {
    failure = mode;
    await assert.rejects(store.update(project.id, initial.id, { title: 'Não salvo', content: 'Novo' }), { code: 'STORAGE_ERROR' });
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
    assert.deepEqual(await store.list(project.id), [initial]);
    assert.deepEqual((await fs.readdir(root)).sort(), ['notes.json', 'projects.json']);
  }
  failure = '';
  const edits = Array.from({ length: 10 }, (_, i) => store.update(project.id, initial.id, { title: `Edição ${i}`, content: 'Confirmada' }));
  const listing = store.list(project.id);
  const results = await Promise.all(edits);
  assert.deepEqual(await listing, [results.at(-1)]);
});

test('edição de notas preserva dados corrompidos e rejeita leitura acima do limite', async t => {
  const { store, file, project } = await fixture(t);
  const initial = await store.create(project.id, { title: 'Inicial', content: 'Texto' });
  await fs.writeFile(file, '{incompleto');
  await assert.rejects(store.update(project.id, initial.id, { title: 'Novo', content: 'Texto' }), { code: 'INVALID_DATA' });
  assert.equal(await fs.readFile(file, 'utf8'), '{incompleto');
  const huge = createNoteStore(file, { projects: { list: async () => [project] }, io: {
    ...fs, stat: async () => ({ size: 11 * 1024 * 1024 }), readFile: async () => assert.fail('Arquivo grande não deve ser lido'),
  } });
  await assert.rejects(huge.update(project.id, initial.id, { title: 'Novo', content: 'Texto' }), { code: 'INVALID_DATA' });
});
