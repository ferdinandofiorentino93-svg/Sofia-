export const OLLAMA_DOWNLOAD = "https://ollama.com/download/linux";
export const WRITER_MODEL = "qwen3:4b";
export const EMBEDDING_MODEL = "nomic-embed-text-v2-moe";

export interface RuntimeInfo {
  platform: string;
  arch: string;
  totalMemory: number;
  freeMemory: number;
  cpuCount: number;
  cpuModel: string;
  appVersion: string;
}

export function recommendedWriterModel(totalMemory: number): { model: string; reason: string } {
  const gib = totalMemory / (1024 ** 3);
  if (gib >= 30) return { model: "qwen3:14b", reason: "La memoria disponibile consente un modello più ricco nella resa narrativa e nella continuità." };
  if (gib >= 15) return { model: "qwen3:8b", reason: "Buon equilibrio fra qualità della prosa, contesto e velocità su un sistema con almeno 16 GB di RAM." };
  return { model: WRITER_MODEL, reason: "Scelta prudente per sistemi Linux con memoria limitata: modello compatto e multilingue adatto alla scrittura e al dialogo." };
}

export async function chat(model: string, system: string, prompt: string, temperature = 0.82): Promise<string> {
  const response = await window.sofia.ollamaChat({
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt }
    ],
    options: { temperature, num_ctx: 12288 }
  });
  const result = response?.message?.content;
  if (typeof result !== "string" || !result.trim()) throw new Error("Il modello non ha restituito testo. Riprova o verifica il modello selezionato.");
  return result.trim();
}

export async function embed(text: string, model?: string): Promise<number[] | undefined> {
  const clean = text.trim().slice(0, 9000);
  const selectedModel = model || localStorage.getItem("sofia-embedding-model") || EMBEDDING_MODEL;
  if (!clean) return undefined;
  const response = await window.sofia.ollamaEmbed({ model: selectedModel, input: clean });
  return response.embeddings?.[0];
}

export async function pull(model: string): Promise<void> {
  await window.sofia.ollamaPull(model);
}
