const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_NOTES = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
class NoteError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
function validateInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some(key => !['title', 'content'].includes(key))) {
    throw new NoteError('INVALID_INPUT', 'Informe somente título e conteúdo da nota.');
  }
  if (typeof input.title !== 'string' || !input.title.trim() || input.title.trim().length > 120
      || /[\u0000-\u001f\u007f]/.test(input.title)) {
    throw new NoteError('INVALID_INPUT', 'O título deve ter de 1 a 120 caracteres, sem quebras de linha.');
  }
  if (typeof input.content !== 'string' || !input.content.trim() || input.content.length > 20000 || input.content.includes('\0')) {
    throw new NoteError('INVALID_INPUT', 'O conteúdo deve ter de 1 a 20000 caracteres.');
  }
  return { title: input.title.trim(), content: input.content.trim() };
}
function validateDocument(document) {
  const invalid = () => { throw new NoteError('INVALID_DATA', 'As notas não puderam ser lidas. O arquivo foi preservado.'); };
  if (!document || document.version !== 1 || !Array.isArray(document.notes) || document.notes.length > MAX_NOTES
      || Object.keys(document).some(key => !['version', 'notes'].includes(key))) invalid();
  const ids = new Set();
  for (const note of document.notes) {
    if (!note || typeof note.id !== 'string' || !UUID.test(note.id) || ids.has(note.id)
        || typeof note.projectId !== 'string' || !UUID.test(note.projectId)) invalid();
    try { validateInput({ title: note.title, content: note.content }); } catch { invalid(); }
    if (typeof note.createdAt !== 'string' || !Number.isFinite(Date.parse(note.createdAt))
        || Object.keys(note).some(key => !['id', 'projectId', 'title', 'content', 'createdAt'].includes(key))) invalid();
    ids.add(note.id);
  }
  return document;
}

function createNoteStore(file, { projects, io = fs }) {
  let tail = Promise.resolve();
  function guarded(operation) {
    const result = tail.then(async () => {
      try { return await operation(); }
      catch (error) {
        if (error instanceof NoteError) throw error;
        throw new NoteError('STORAGE_ERROR', 'Não foi possível acessar as notas. Tente novamente.');
      }
    });
    tail = result.catch(() => {});
    return result;
  }
  async function assertProject(id) {
    if (typeof id !== 'string' || !UUID.test(id)) throw new NoteError('INVALID_INPUT', 'Informe um projeto válido.');
    if (!(await projects.list()).some(project => project.id === id)) throw new NoteError('NOT_FOUND', 'O projeto não foi encontrado.');
  }
  async function read() {
    try {
      if ((await io.stat(file)).size > MAX_BYTES) throw new NoteError('INVALID_DATA', 'O arquivo de notas excede o limite de leitura. Ele foi preservado.');
      const text = await io.readFile(file, 'utf8');
      let document;
      try { document = JSON.parse(text); }
      catch { throw new NoteError('INVALID_DATA', 'As notas não puderam ser lidas. O arquivo foi preservado.'); }
      return validateDocument(document);
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 1, notes: [] };
      throw error;
    }
  }
  async function write(document) {
    const text = JSON.stringify(document, null, 2) + '\n';
    if (Buffer.byteLength(text) > MAX_BYTES) throw new NoteError('LIMIT_REACHED', 'O limite de armazenamento local das notas foi atingido.');
    await io.mkdir(path.dirname(file), { recursive: true });
    const temporary = path.join(path.dirname(file), `.notes-${randomUUID()}.tmp`);
    try {
      await io.writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
      await io.rename(temporary, file);
    } finally { await io.rm(temporary, { force: true }).catch(() => {}); }
  }
  return {
    memory: () => guarded(async () => {
      const projectList = await projects.list();
      const ids = new Set(projectList.map(project => project.id));
      const notes = (await read()).notes.filter(note => ids.has(note.projectId));
      return { projects: projectList, notes };
    }),
    list: projectId => guarded(async () => {
      await assertProject(projectId);
      return (await read()).notes.filter(note => note.projectId === projectId);
    }),
    create: (projectId, input) => guarded(async () => {
      const values = validateInput(input);
      await assertProject(projectId);
      const document = await read();
      if (document.notes.length >= MAX_NOTES) throw new NoteError('LIMIT_REACHED', 'O limite local de 2000 notas foi atingido.');
      const note = { id: randomUUID(), projectId, ...values, createdAt: new Date().toISOString() };
      document.notes.push(note);
      await write(document);
      return note;
    }),
    update: (projectId, id, input) => guarded(async () => {
      if (typeof id !== 'string' || !UUID.test(id)) throw new NoteError('INVALID_INPUT', 'Informe uma nota válida.');
      const values = validateInput(input);
      await assertProject(projectId);
      const document = await read();
      const index = document.notes.findIndex(note => note.id === id && note.projectId === projectId);
      if (index === -1) throw new NoteError('NOT_FOUND', 'A nota não foi encontrada neste projeto.');
      const previous = document.notes[index];
      if (previous.title === values.title && previous.content === values.content) return previous;
      const note = { ...previous, ...values };
      document.notes[index] = note;
      await write(document);
      return note;
    }),
  };
}
module.exports = { createNoteStore };
