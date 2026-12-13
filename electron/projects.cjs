const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PROJECTS = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class ProjectError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function validateInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some(key => !['name', 'description'].includes(key))) {
    throw new ProjectError('INVALID_INPUT', 'Informe somente nome e descrição do projeto.');
  }
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 80
      || /[\u0000-\u001f\u007f]/.test(input.name)) {
    throw new ProjectError('INVALID_INPUT', 'O nome deve ter de 1 a 80 caracteres, sem quebras de linha.');
  }
  if (input.description !== undefined && (typeof input.description !== 'string'
      || input.description.length > 2000 || input.description.includes('\0'))) {
    throw new ProjectError('INVALID_INPUT', 'A descrição deve ser um texto de até 2000 caracteres.');
  }
  return { name: input.name.trim(), description: (input.description || '').trim() };
}

function validateDocument(document) {
  const invalid = () => { throw new ProjectError('INVALID_DATA', 'Os dados de projetos não puderam ser lidos. O arquivo foi preservado.'); };
  if (!document || document.version !== 1 || !Array.isArray(document.projects)
      || document.projects.length > MAX_PROJECTS) invalid();
  const ids = new Set();
  for (const project of document.projects) {
    if (!project || !UUID.test(project.id) || ids.has(project.id)
        || typeof project.description !== 'string') invalid();
    try { validateInput({ name: project.name, description: project.description }); }
    catch { invalid(); }
    if (typeof project.createdAt !== 'string' || !Number.isFinite(Date.parse(project.createdAt))) invalid();
    if (typeof project.updatedAt !== 'string' || !Number.isFinite(Date.parse(project.updatedAt))
        || Date.parse(project.updatedAt) < Date.parse(project.createdAt)) invalid();
    // Never forward extra properties from an edited file to the renderer.
    if (Object.keys(project).some(key => !['id', 'name', 'description', 'createdAt', 'updatedAt'].includes(key))) invalid();
    ids.add(project.id);
  }
  return document;
}

function createProjectStore(file, { io = fs } = {}) {
  let tail = Promise.resolve();
  function schedule(operation) {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  }
  async function read() {
    try {
      if ((await io.stat(file)).size > MAX_BYTES) {
        throw new ProjectError('INVALID_DATA', 'O arquivo de projetos excede o limite de leitura. Ele foi preservado.');
      }
      const text = await io.readFile(file, 'utf8');
      let document;
      try { document = JSON.parse(text); }
      catch { throw new ProjectError('INVALID_DATA', 'Os dados de projetos não puderam ser lidos. O arquivo foi preservado.'); }
      return validateDocument(document);
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 1, projects: [] };
      throw error;
    }
  }
  async function write(document) {
    const text = JSON.stringify(document, null, 2) + '\n';
    if (Buffer.byteLength(text) > MAX_BYTES) {
      throw new ProjectError('LIMIT_REACHED', 'O limite de armazenamento local dos projetos foi atingido.');
    }
    await io.mkdir(path.dirname(file), { recursive: true });
    const temporary = path.join(path.dirname(file), `.projects-${randomUUID()}.tmp`);
    try {
      await io.writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
      await io.rename(temporary, file);
    } finally {
      await io.rm(temporary, { force: true }).catch(() => {});
    }
  }
  function guarded(operation) {
    return schedule(async () => {
      try { return await operation(); }
      catch (error) {
        if (error instanceof ProjectError) throw error;
        throw new ProjectError('STORAGE_ERROR', 'Não foi possível acessar os projetos. Tente novamente.');
      }
    });
  }
  return {
    list: () => guarded(async () => (await read()).projects),
    create: input => guarded(async () => {
      const values = validateInput(input);
      const document = await read();
      if (document.projects.length >= MAX_PROJECTS) {
        throw new ProjectError('LIMIT_REACHED', 'O limite local de 1000 projetos foi atingido.');
      }
      const timestamp = new Date().toISOString();
      const project = { id: randomUUID(), ...values, createdAt: timestamp, updatedAt: timestamp };
      document.projects.push(project);
      await write(document);
      return project;
    }),
    update: (id, input) => guarded(async () => {
      if (typeof id !== 'string' || !UUID.test(id)) {
        throw new ProjectError('INVALID_INPUT', 'Informe um identificador de projeto válido.');
      }
      const values = validateInput(input);
      const document = await read();
      const index = document.projects.findIndex(project => project.id === id);
      if (index === -1) throw new ProjectError('NOT_FOUND', 'O projeto não foi encontrado.');
      const previous = document.projects[index];
      if (previous.name === values.name && previous.description === values.description) return previous;
      // Keep dates ordered even if the system clock moved backwards.
      const updatedAt = new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString();
      const project = { ...previous, ...values, updatedAt };
      document.projects[index] = project;
      await write(document);
      return project;
    }),
  };
}

module.exports = { createProjectStore };
