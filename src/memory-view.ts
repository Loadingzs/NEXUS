export type MemorySort = 'newest' | 'oldest' | 'title';
export type MemoryPeriod = 'all' | '7' | '30';
export interface MemoryView { query: string; projectId: string; sort: MemorySort; period: MemoryPeriod }
export const DEFAULT_MEMORY_VIEW: MemoryView = { query: '', projectId: '', sort: 'newest', period: 'all' };
export const MEMORY_VIEW_KEY = 'nexus.memory.view';

export function readMemoryView(): MemoryView {
  try {
    const saved = JSON.parse(localStorage.getItem(MEMORY_VIEW_KEY) || 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...DEFAULT_MEMORY_VIEW };
    return {
      query: typeof saved.query === 'string' && saved.query.length <= 200 ? saved.query : '',
      projectId: typeof saved.projectId === 'string' && /^[0-9a-f-]{36}$/i.test(saved.projectId) ? saved.projectId : '',
      sort: ['newest', 'oldest', 'title'].includes(saved.sort) ? saved.sort : 'newest',
      period: ['all', '7', '30'].includes(saved.period) ? saved.period : 'all',
    };
  } catch { return { ...DEFAULT_MEMORY_VIEW }; }
}

export function normalizeMemoryText(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}
