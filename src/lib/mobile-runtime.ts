import { Capacitor, registerPlugin } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { Clipboard } from "@capacitor/clipboard";

const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";
const GIB = 1024 ** 3;

interface LocalNetworkPermissionPlugin {
  request(): Promise<{ granted: boolean }>;
}
const LocalNetworkPermission = registerPlugin<LocalNetworkPermissionPlugin>("LocalNetworkPermission");

function ollamaBaseUrl(): string {
  const configured = localStorage.getItem("sofia-ollama-base-url") || DEFAULT_OLLAMA_URL;
  const parsed = new URL(configured.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("L'indirizzo Ollama deve iniziare con http:// oppure https://.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Non inserire credenziali nell'indirizzo del server Ollama.");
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
  const host = new URL(base).hostname;
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if (Capacitor.getPlatform() === "android" && !isLoopback) {
    const permission = await LocalNetworkPermission.request();
    if (!permission.granted) {
      throw new Error("Permesso di rete locale non concesso. Abilitalo per collegarti al PC.");
    }
  }
  let response: Response;
  try {
    response = await fetch(base + path, {
      method: payload === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload)
    });
  } catch {
    throw new Error("Impossibile raggiungere Ollama. Verifica indirizzo, rete Wi-Fi e che il servizio sia avviato.");
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error("Ollama ha risposto con " + response.status + ": " + body.slice(0, 400));
  }
  return response.json();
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
