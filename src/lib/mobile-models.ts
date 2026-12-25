export interface OnDeviceModel {
  id: string;
  name: string;
  filename: string;
  downloadUrl: string;
  expectedBytes: number;
  sizeLabel: string;
  sha256: string;
  description: string;
  minimumRamGiB: number;
}

export const ON_DEVICE_MODELS: OnDeviceModel[] = [
  {
    id: "gemma4-e2b-it",
    name: "Gemma 4 E2B IT",
    filename: "gemma-4-E2B-it.litertlm",
    downloadUrl: "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm",
    expectedBytes: 0,
    sizeLabel: "circa 2,48 GB",
    sha256: "3bbd6af6e175fec302cf1a0ebbbf13a0dd15a446215e20abec980042d9f27415",
    description: "La scelta di qualità più alta per telefoni con molta RAM e spazio libero. Adatto a scrittura, dialoghi e sviluppo narrativo.",
    minimumRamGiB: 8
  },
  {
    id: "qwen3-0.6b",
    name: "Qwen3 0.6B",
    filename: "Qwen3-0.6B.litertlm",
    downloadUrl: "https://huggingface.co/litert-community/Qwen3-0.6B/resolve/main/Qwen3-0.6B.litertlm",
    expectedBytes: 613722264,
    sizeLabel: "614 MB",
    sha256: "c5f39b4191926786c3e6668b62af4d6eb15248dfc7a5348252a9b406f33f2108",
    description: "Modello compatto per telefoni con meno memoria. Occupa meno spazio, mantenendo la generazione del testo interamente sul dispositivo.",
    minimumRamGiB: 4
  }
];

const GIB = 1024 ** 3;

export function getOnDeviceModel(id: string): OnDeviceModel {
  const model = ON_DEVICE_MODELS.find(item => item.id === id);
  if (!model) throw new Error("Modello Android non riconosciuto.");
  return model;
}

export function recommendOnDeviceModel(
  totalMemory: number,
  freeStorage: number,
  availableMemory: number = totalMemory
): OnDeviceModel {
  const ramGiB = totalMemory / GIB;
  const availableRamGiB = availableMemory / GIB;
  const storageGiB = freeStorage / GIB;

  // Gemma 4 E2B offers the stronger writing quality, but it needs a
  // conservative RAM and storage headroom to avoid pressure on mid-range phones.
  if (ramGiB >= 8 && availableRamGiB >= 3.8 && storageGiB >= 4.5) return ON_DEVICE_MODELS[0];
  return ON_DEVICE_MODELS[1];
}

export function canDownloadOnDeviceModel(model: OnDeviceModel, freeStorage: number): boolean {
  const required = model.expectedBytes > 0 ? model.expectedBytes : 2_480_000_000;
  return freeStorage >= required + Math.max(512 * 1024 * 1024, required * 0.1);
}
