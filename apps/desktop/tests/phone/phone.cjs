const { app, BrowserWindow } = require('electron')

app.on('window-all-closed', () => app.quit())
void app
  .whenReady()
  .then(() => new BrowserWindow({ width: 390, height: 780 }).loadURL('about:blank'))
