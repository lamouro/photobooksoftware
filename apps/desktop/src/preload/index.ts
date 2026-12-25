import { contextBridge, ipcRenderer } from 'electron'
import { type Bridge, channels } from '../shared/bridge.ts'

const bridge: Bridge = {
  version: () => ipcRenderer.invoke(channels.version),
}

contextBridge.exposeInMainWorld('photobook', bridge)
