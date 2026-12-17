const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createProjectStore } = require('./projects.cjs');
const { createNoteStore } = require('./notes.cjs');

let window;
if (process.env.NEXUS_TEST_DATA) app.setPath('userData', process.env.NEXUS_TEST_DATA);

const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) app.quit();
app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.show();
  window?.focus();
});

if (hasInstanceLock) app.whenReady().then(() => {
  const fileURL = pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
  const devUrl = process.env.NEXUS_DEV_URL;
  const allowedURL = devUrl === 'http://127.0.0.1:5173' ? devUrl + '/' : fileURL;
  const projects = createProjectStore(path.join(app.getPath('userData'), 'projects.json'));
  const notes = createNoteStore(path.join(app.getPath('userData'), 'notes.json'), { projects });
  window = new BrowserWindow({
    width: 1460,
    height: 960,
    minWidth: 980,
    minHeight: 720,
    title: 'NEXUS',
    backgroundColor: '#101014',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#101014', symbolColor: '#aaaab8', height: 43 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  function assertSender(event) {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame
        || event.senderFrame.url !== allowedURL) {
      throw new Error('Origem não autorizada.');
    }
  }
  ipcMain.handle('nexus:info', event => {
    assertSender(event);
    return { version: app.getVersion(), platform: process.platform };
  });
  function projectHandler(operation) {
    return async (event, ...args) => {
      assertSender(event);
      try { return { ok: true, value: await operation(...args) }; }
      catch (error) { return { ok: false, error: { code: error.code, message: error.message } }; }
    };
  }
  ipcMain.handle('nexus:projects:list', projectHandler((...args) => {
    if (args.length) throw Object.assign(new Error('A listagem não recebe argumentos.'), { code: 'INVALID_INPUT' });
    return projects.list();
  }));
  ipcMain.handle('nexus:projects:create', projectHandler((...args) => {
    if (args.length !== 1) throw Object.assign(new Error('Informe os dados do projeto.'), { code: 'INVALID_INPUT' });
    return projects.create(args[0]);
  }));
  ipcMain.handle('nexus:projects:update', projectHandler((...args) => {
    if (args.length !== 2) throw Object.assign(new Error('Informe o projeto e os novos dados.'), { code: 'INVALID_INPUT' });
    return projects.update(args[0], args[1]);
  }));
  ipcMain.handle('nexus:notes:list', projectHandler((...args) => {
    if (args.length !== 1) throw Object.assign(new Error('Informe o projeto das notas.'), { code: 'INVALID_INPUT' });
    return notes.list(args[0]);
  }));
  ipcMain.handle('nexus:notes:create', projectHandler((...args) => {
    if (args.length !== 2) throw Object.assign(new Error('Informe o projeto e os dados da nota.'), { code: 'INVALID_INPUT' });
    return notes.create(args[0], args[1]);
  }));
  ipcMain.handle('nexus:notes:update', projectHandler((...args) => {
    if (args.length !== 3) throw Object.assign(new Error('Informe o projeto, a nota e os novos dados.'), { code: 'INVALID_INPUT' });
    return notes.update(args[0], args[1], args[2]);
  }));
  ipcMain.handle('nexus:memory:get', projectHandler((...args) => {
    if (args.length) throw Object.assign(new Error('A memória não recebe argumentos.'), { code: 'INVALID_INPUT' });
    return notes.memory();
  }));
  window.once('ready-to-show', () => window.show());
  if (devUrl === 'http://127.0.0.1:5173') window.loadURL(devUrl);
  else window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
