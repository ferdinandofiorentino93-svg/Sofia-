const { app, BrowserWindow, ipcMain, shell, clipboard } = require("electron");
const path = require("node:path");
const os = require("node:os");

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: "#101116",
    title: "Sofia Studio",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  } else {
    mainWindow.loadURL("http://127.0.0.1:5173");
    mainWindow.webContents.openDevTools({ mode: "detach" });
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("sofia:system-info", () => ({
  platform: process.platform,
  arch: process.arch,
  totalMemory: os.totalmem(),
  freeMemory: os.freemem(),
  cpuCount: os.cpus().length,
  cpuModel: os.cpus()[0]?.model ?? "CPU non rilevata",
  appVersion: app.getVersion()
}));

ipcMain.handle("sofia:open-external", async (_event, url) => {
  const allowed = ["https://ollama.com/download", "https://ollama.com/download/linux"];
  if (!allowed.includes(url)) throw new Error("Indirizzo esterno non autorizzato.");
  await shell.openExternal(url);
  return true;
});

ipcMain.handle("sofia:copy", (_event, text) => {
  clipboard.writeText(String(text ?? ""));
  return true;
});

async function ollamaRequest(endpoint, payload) {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:11434${endpoint}`, {
      method: payload === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(120000)
    });
  } catch (error) {
    throw new Error("Ollama non è raggiungibile su 127.0.0.1:11434. Avvia Ollama e riprova.");
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Ollama ha risposto con ${response.status}: ${body.slice(0, 400)}`);
  }
  return response.json();
}

ipcMain.handle("sofia:ollama-status", async () => {
  const data = await ollamaRequest("/api/tags");
  return data.models ?? [];
});

ipcMain.handle("sofia:ollama-chat", async (_event, payload) => {
  return ollamaRequest("/api/chat", { ...payload, stream: false });
});

ipcMain.handle("sofia:ollama-embed", async (_event, payload) => {
  return ollamaRequest("/api/embed", payload);
});

ipcMain.handle("sofia:ollama-pull", async (event, model) => {
  const response = await fetch("http://127.0.0.1:11434/api/pull", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: true })
  }).catch(() => null);
  if (!response?.ok || !response.body) {
    throw new Error("Impossibile scaricare il modello. Verifica che Ollama sia avviato.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        event.sender.send("sofia:pull-progress", JSON.parse(line));
      } catch {}
    }
    if (done) break;
  }
  return { success: true };
});
