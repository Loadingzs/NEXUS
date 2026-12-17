import test from 'node:test';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const STAGE = 10;
test(`memória: entrega preparada ${STAGE} e suas dependências funcionam`, { timeout: 60000 }, async () => {
  const data = await mkdtemp(path.join(tmpdir(), 'nexus-release-ui-'));
  const date = new Date(Date.now() - 3600000).toISOString();
  const projects = ['Atlas', 'Órion'].map(name => ({ id: randomUUID(), name, description: '', createdAt: date, updatedAt: date }));
  const notes = Array.from({ length: 25 }, (_, i) => ({ id: randomUUID(), projectId: projects[i % 2].id, title: `Nota ${String(i).padStart(2, '0')}`, content: i === 0 ? 'Decisão: revisar protótipo.' : `Conteúdo ${i}.`, createdAt: new Date(Date.now() - 3600000 - i * 86400000).toISOString() }));
  const notesFile = path.join(data, 'notes.json');
  const bytes = JSON.stringify({ version: 1, notes });
  await writeFile(path.join(data, 'projects.json'), JSON.stringify({ version: 1, projects }));
  await writeFile(notesFile, bytes);
  const env = { ...process.env, NEXUS_TEST_DATA: data };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NEXUS_DEV_URL;
  let app;
  try {
    app = await electron.launch({ args: ['.'], env });
    let page = await app.firstWindow();
    await page.getByRole('button', { name: 'Memória', exact: true }).click();
    await page.getByText('25 notas salvas', { exact: true }).waitFor();
    assert.equal(await page.locator('.memory-card').count(), STAGE >= 7 ? 20 : 25);
    if (STAGE >= 2) {
      await page.getByText('Resumo por projeto', { exact: true }).click();
      assert.equal(await page.getByRole('article', { name: 'Resumo de Atlas', exact: true }).getByText('13 notas', { exact: true }).count(), 1);
    }
    if (STAGE >= 3) {
      const search = page.getByRole('searchbox', { name: 'Buscar em toda a memória' });
      await search.fill('DECISAO prototipo');
      assert.deepEqual(await page.locator('.memory-card h2').allTextContents(), ['Nota 00']);
      await search.fill('');
    }
    if (STAGE >= 4) {
      await page.getByRole('combobox', { name: 'Projeto', exact: true }).selectOption(projects[1].id);
      assert.equal(await page.locator('.memory-card').count(), 12);
      await page.getByRole('combobox', { name: 'Projeto', exact: true }).selectOption('');
    }
    if (STAGE >= 5) {
      await page.getByRole('combobox', { name: 'Ordenar notas' }).selectOption('oldest');
      assert.equal(await page.locator('.memory-card h2').first().textContent(), 'Nota 24');
      await page.getByRole('combobox', { name: 'Ordenar notas' }).selectOption('newest');
    }
    if (STAGE >= 6) {
      await page.getByRole('combobox', { name: 'Período de criação' }).selectOption('7');
      assert.equal(await page.locator('.memory-card').count(), 7);
      await page.getByRole('combobox', { name: 'Período de criação' }).selectOption('all');
    }
    if (STAGE >= 7) {
      await page.getByRole('button', { name: 'Mostrar mais notas' }).click();
      assert.equal(await page.locator('.memory-card').count(), 25);
    }
    if (STAGE >= 8) {
      await page.getByRole('button', { name: 'Abrir nota Nota 00', exact: true }).click();
      await page.getByRole('dialog').locator('.project-note[open] summary').filter({ hasText: 'Nota 00' }).waitFor();
      await page.getByRole('button', { name: 'Voltar à memória' }).click();
      assert.equal(await page.getByRole('button', { name: 'Abrir nota Nota 00', exact: true }).evaluate(element => element === document.activeElement), true);
    }
    if (STAGE >= 9) {
      await page.keyboard.press('Control+f');
      const search = page.getByRole('searchbox', { name: 'Buscar em toda a memória' });
      assert.equal(await search.evaluate(element => element === document.activeElement), true);
      await search.fill('prototipo');
      await search.press('Escape');
      assert.equal(await search.inputValue(), '');
      await page.getByRole('button', { name: 'Limpar filtros' }).click();
    }
    if (STAGE >= 10) {
      await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).fill('prototipo');
      await page.reload();
      await page.getByRole('button', { name: 'Memória', exact: true }).click();
      assert.equal(await page.getByRole('searchbox', { name: 'Buscar em toda a memória' }).inputValue(), 'prototipo');
    }
    assert.equal(await readFile(notesFile, 'utf8'), bytes);
  } finally { if (app) await app.close(); await rm(data, { recursive: true, force: true }); }
});
