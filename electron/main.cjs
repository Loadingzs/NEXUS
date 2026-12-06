const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

let window;
if (process.env.NEXUS_TEST_DATA) app.setPath('userData', process.env.NEXUS_TEST_DATA);

app.whenReady().then(() => {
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
  ipcMain.handle('nexus:info', event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error('Origem não autorizada.');
    }
    return { version: app.getVersion(), platform: process.platform };
  });
  window.once('ready-to-show', () => window.show());
  const devUrl = process.env.NEXUS_DEV_URL;
  if (devUrl === 'http://127.0.0.1:5173') window.loadURL(devUrl);
  else window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
