import { allForProject, put } from "./db";
import { embed } from "./ollama";
import type { EntityKind, IndexRecord, SearchHit } from "../types";

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? dot / (Math.sqrt(aa) * Math.sqrt(bb)) : 0;
}

export async function indexEntity(input: {
  id: string; projectId: string; entityType: EntityKind; entityId: string; title: string; text: string;
}): Promise<void> {
  const previous = await allForProject<IndexRecord>("index", input.projectId);
  for (const record of previous.filter(item => item.entityType === input.entityType && item.entityId === input.entityId)) {
    await import("./db").then(({ remove }) => remove("index", record.id));
  }
  const clean = input.text.trim();
  const chunks: string[] = [];
  if (clean.length <= 1450) chunks.push(clean);
  else {
    let start = 0;
    while (start < clean.length) {
      const end = Math.min(clean.length, start + 1450);
      chunks.push(clean.slice(start, end));
      if (end === clean.length) break;
      start = end - 180;
    }
  }
  if (!chunks.length) chunks.push("");
  for (let i = 0; i < chunks.length; i++) {
    const record: IndexRecord = {
      id: chunks.length === 1 ? input.id : input.id + ":chunk:" + i,
      projectId: input.projectId, entityType: input.entityType, entityId: input.entityId,
      title: input.title, text: chunks[i], updatedAt: Date.now()
    };
    try {
      record.vector = await embed(input.title + "\\n" + chunks[i]);
    } catch {
      // L'indice testuale resta comunque disponibile se Ollama o il modello embedding non sono pronti.
    }
    await put("index", record);
  }
}
