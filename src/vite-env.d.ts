/// <reference types="vite/client" />

interface Window {
  sofia: {
    systemInfo: () => Promise<{
      platform: string;
      arch: string;
      totalMemory: number;
      freeMemory: number;
      freeStorage?: number;
      cpuCount: number;
      cpuModel: string;
      deviceModel?: string;
      appVersion: string;
    }>;
    openExternal: (url: string) => Promise<boolean>;
    copy: (text: string) => Promise<boolean>;
    ollamaStatus?: () => Promise<Array<{ name: string; size: number; modified_at?: string }>>;
    ollamaChat?: (payload: Record<string, unknown>) => Promise<any>;
    ollamaEmbed?: (payload: Record<string, unknown>) => Promise<{ embeddings: number[][] }>;
    ollamaPull?: (model: string) => Promise<{ success: boolean }>;
    localModelStatus?: () => Promise<{
      models: Array<{ id: string; name: string; fileName: string; installed: boolean; sizeBytes: number }>;
      loadedModelId: string;
    }>;
    downloadLocalModel?: (modelId: string) => Promise<{ modelId: string; sizeBytes: number; alreadyDownloaded: boolean }>;
    loadLocalModel?: (modelId: string) => Promise<{ ready: boolean; modelId: string }>;
    localGenerate?: (payload: { modelId: string; system: string; prompt: string }) => Promise<{ text: string; modelId: string }>;
    onPullProgress: (callback: (data: any) => void) => () => void;
  };
}
