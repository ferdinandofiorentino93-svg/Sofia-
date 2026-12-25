const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sofia", {
  systemInfo: () => ipcRenderer.invoke("sofia:system-info"),
  openExternal: (url) => ipcRenderer.invoke("sofia:open-external", url),
  copy: (text) => ipcRenderer.invoke("sofia:copy", text),
  ollamaStatus: () => ipcRenderer.invoke("sofia:ollama-status"),
  ollamaChat: (payload) => ipcRenderer.invoke("sofia:ollama-chat", payload),
  ollamaEmbed: (payload) => ipcRenderer.invoke("sofia:ollama-embed", payload),
  ollamaPull: (model) => ipcRenderer.invoke("sofia:ollama-pull", model),
  onPullProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("sofia:pull-progress", listener);
    return () => ipcRenderer.removeListener("sofia:pull-progress", listener);
  }
});
