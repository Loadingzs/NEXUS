import test from 'node:test';
import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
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
