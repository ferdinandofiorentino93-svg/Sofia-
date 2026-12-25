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
  const record: IndexRecord = { ...input, updatedAt: Date.now() };
  try {
    record.vector = await embed(`${input.title}\n${input.text}`);
  } catch {
    // L'indice testuale resta comunque disponibile se Ollama o il modello embedding non sono pronti.
  }
  await put("index", record);
}

function lexicalScore(query: string, text: string): number {
  const words = query.toLocaleLowerCase("it").split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);
  if (!words.length) return 0;
  const content = text.toLocaleLowerCase("it");
  return words.reduce((score, word) => score + (content.includes(word) ? 1 : 0), 0) / words.length;
}

export async function semanticSearch(projectId: string, query: string, limit = 10): Promise<SearchHit[]> {
  const records = await allForProject<IndexRecord>("index", projectId);
  let queryVector: number[] | undefined;
  try { queryVector = await embed(query); } catch { /* fallback lessicale */ }
  return records.map(record => {
    const semantic = queryVector && record.vector ? cosineSimilarity(queryVector, record.vector) : 0;
    const lexical = lexicalScore(query, `${record.title}\n${record.text}`);
    const score = queryVector && record.vector ? semantic * 0.82 + lexical * 0.18 : lexical;
    return { ...record, score };
  }).filter(hit => hit.score > 0.06).sort((a, b) => b.score - a.score).slice(0, limit);
}
