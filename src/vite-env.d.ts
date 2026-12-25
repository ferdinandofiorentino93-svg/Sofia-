/// <reference types="vite/client" />

interface Window {
  sofia: {
    systemInfo: () => Promise<{
      platform: string;
      arch: string;
      totalMemory: number;
      freeMemory: number;
      cpuCount: number;
      cpuModel: string;
      appVersion: string;
    }>;
    openExternal: (url: string) => Promise<boolean>;
    copy: (text: string) => Promise<boolean>;
    ollamaStatus: () => Promise<Array<{ name: string; size: number; modified_at?: string }>>;
    ollamaChat: (payload: Record<string, unknown>) => Promise<any>;
    ollamaEmbed: (payload: Record<string, unknown>) => Promise<{ embeddings: number[][] }>;
    ollamaPull: (model: string) => Promise<{ success: boolean }>;
    onPullProgress: (callback: (data: any) => void) => () => void;
  };
}
