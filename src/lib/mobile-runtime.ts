import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { Clipboard } from "@capacitor/clipboard";

const GIB = 1024 ** 3;

interface LocalNetworkPermissionPlugin {
  request(): Promise<{ granted: boolean }>;
}
const LocalNetworkPermission = registerPlugin<LocalNetworkPermissionPlugin>("LocalNetworkPermission");

function ollamaBaseUrl(): string {
  const configured = localStorage.getItem("sofia-ollama-base-url")?.trim();
  if (!configured) {
    throw new Error("Configura prima l'indirizzo IP del PC che esegue Ollama, ad esempio http://192.168.1.20:11434.");
  }
  const parsed = new URL(configured);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("L'indirizzo Ollama deve iniziare con http:// oppure https://.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Non inserire credenziali nell'indirizzo del server Ollama.");
  }
  if (["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
    throw new Error("Su Android 127.0.0.1 è il telefono. Inserisci l'indirizzo IP del PC che ospita Ollama.");
  }
  return parsed.origin.replace(/\/$/, "") + parsed.pathname.replace(/\/$/, "");
}

async function ollamaRequest(path: string, payload?: Record<string, unknown>): Promise<any> {
  const base = ollamaBaseUrl();
  const host = new URL(base).hostname;
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if (Capacitor.getPlatform() === "android" && !isLoopback) {
    const permission = await LocalNetworkPermission.request();
    if (!permission.granted) {
      throw new Error("Permesso di rete locale non concesso. Abilitalo per collegarti al PC.");
    }
  }

  const method = payload === undefined ? "GET" : "POST";
  try {
    // Use Capacitor's native HTTP stack on Android: it bypasses WebView CORS
    // and sends the model-pull request directly to the configured PC server.
    const response = await CapacitorHttp.request({
      url: base + path,
      method,
      headers: payload === undefined ? {} : { "Content-Type": "application/json" },
      data: payload,
      connectTimeout: 15000,
      // Model downloads can take several minutes on a normal Wi-Fi connection.
      readTimeout: path === "/api/pull" ? 60 * 60 * 1000 : 60000,
      responseType: "json"
    });
    if (response.status < 200 || response.status >= 300) {
      const body = typeof response.data === "string" ? response.data : JSON.stringify(response.data ?? {});
      throw new Error("Ollama ha risposto con " + response.status + ": " + body.slice(0, 400));
    }
    if (typeof response.data === "string") {
      try { return JSON.parse(response.data); }
      catch { throw new Error("Ollama ha restituito una risposta non valida."); }
    }
    return response.data;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Ollama ha risposto")) throw error;
    if (error instanceof Error && error.message.startsWith("Ollama ha restituito")) throw error;
    if (error instanceof Error && error.message.startsWith("Permesso di rete")) throw error;
    throw new Error(
      "Connessione al PC non riuscita. Controlla che telefono e computer siano sulla stessa Wi-Fi, che Ollama sia avviato e che l'indirizzo IP sia corretto." +
      (error instanceof Error && error.message ? " Dettaglio: " + error.message : "")
    );
  }
}

/**
 * Electron provides its own isolated IPC bridge. On Android we install a
 * Capacitor-backed equivalent so the same React UI can use native browser,
 * clipboard and native HTTP support without exposing Node APIs to the WebView.
 */
if (Capacitor.isNativePlatform() && !window.sofia) {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const ramGiB = Math.max(4, nav.deviceMemory ?? 6);
  window.sofia = {
    systemInfo: async () => ({
      platform: Capacitor.getPlatform(),
      arch: /arm64|aarch64/i.test(navigator.userAgent) ? "arm64" : "mobile",
      totalMemory: ramGiB * GIB,
      freeMemory: 0,
      cpuCount: navigator.hardwareConcurrency || 4,
      cpuModel: "Dispositivo Android",
      appVersion: "0.1.0"
    }),
    openExternal: async (url: string) => {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.hostname !== "ollama.com") {
        throw new Error("È consentito aprire soltanto il sito ufficiale di Ollama.");
      }
      await Browser.open({ url });
      return true;
    },
    copy: async (text: string) => {
      await Clipboard.write({ string: String(text ?? "") });
      return true;
    },
    ollamaStatus: async () => {
      const data = await ollamaRequest("/api/tags");
      return data.models ?? [];
    },
    ollamaChat: async (payload: Record<string, unknown>) => ollamaRequest("/api/chat", payload),
    ollamaEmbed: async (payload: Record<string, unknown>) => ollamaRequest("/api/embed", payload),
    ollamaPull: async (model: string) => {
      await ollamaRequest("/api/pull", { model, stream: false });
      return { success: true };
    },
    onPullProgress: (_callback: (data: any) => void) => () => undefined
  };
}
