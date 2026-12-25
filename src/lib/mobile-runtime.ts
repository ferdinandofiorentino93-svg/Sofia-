import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { Clipboard } from "@capacitor/clipboard";

interface DeviceInfo {
  platform: string;
  arch: string;
  totalMemory: number;
  freeMemory: number;
  freeStorage: number;
  cpuCount: number;
  cpuModel: string;
  deviceModel: string;
  appVersion: string;
}
interface LocalModelRecord {
  id: string;
  name: string;
  fileName: string;
  installed: boolean;
  sizeBytes: number;
}
interface LocalModelStatus {
  models: LocalModelRecord[];
  loadedModelId: string;
}
interface OnDeviceAIPlugin {
  getDeviceInfo(): Promise<DeviceInfo>;
  getModelStatus(): Promise<LocalModelStatus>;
  downloadModel(options: { modelId: string }): Promise<{ modelId: string; sizeBytes: number; alreadyDownloaded: boolean }>;
  loadModel(options: { modelId: string }): Promise<{ ready: boolean; modelId: string }>;
  generate(options: { modelId: string; system: string; prompt: string }): Promise<{ text: string; modelId: string }>;
}
const OnDeviceAI = registerPlugin<OnDeviceAIPlugin>("OnDeviceAI");

if (Capacitor.isNativePlatform() && !window.sofia) {
  window.sofia = {
    systemInfo: async () => OnDeviceAI.getDeviceInfo(),
    openExternal: async (url: string) => {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") throw new Error("È consentito aprire solo collegamenti HTTPS.");
      await Browser.open({ url });
      return true;
    },
    copy: async (text: string) => {
      await Clipboard.write({ string: String(text ?? "") });
      return true;
    },
    localModelStatus: async () => OnDeviceAI.getModelStatus(),
    downloadLocalModel: async (modelId: string) => OnDeviceAI.downloadModel({ modelId }),
    loadLocalModel: async (modelId: string) => OnDeviceAI.loadModel({ modelId }),
    localGenerate: async (payload: { modelId: string; system: string; prompt: string }) => OnDeviceAI.generate(payload),
    onPullProgress: (callback: (data: any) => void) => {
      let listener: PluginListenerHandle | undefined;
      let removed = false;
      void (OnDeviceAI as any).addListener("modelDownloadProgress", callback).then((handle: PluginListenerHandle) => {
        if (removed) void handle.remove();
        else listener = handle;
      }).catch(() => undefined);
      return () => {
        removed = true;
        if (listener) void listener.remove();
      };
    }
  };
}
