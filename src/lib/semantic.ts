import { allForProject, put, remove } from "./db";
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
    await remove("index", record.id);
  }

  // Nomic Embed v2 accetta finestre corte: i capitoli lunghi vengono indicizzati a segmenti sovrapposti.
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
      projectId: input.projectId,
      entityType: input.entityType,
      entityId: input.entityId,
      title: input.title,
      text: chunks[i],
      updatedAt: Date.now()
    };
    try {
      record.vector = await embed(input.title + "\n" + chunks[i]);
    } catch {
      // Mantiene l'indice testuale se Ollama o il modello embedding non sono ancora pronti.
    }
    await put("index", record);
  }
}

function lexicalScore(query: string, text: string): number {
  const words = query.toLocaleLowerCase("it").split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2);
  if (!words.length) return 0;
  const content = text.toLocaleLowerCase("it");
  return words.reduce((score, word) => score + (content.includes(word) ? 1 : 0), 0) / words.length;
}

export async function semanticSearch(projectId: string, query: string, limit = 10): Promise<SearchHit[]> {
  const records = await allForProject<IndexRecord>("index", projectId);
  let queryVector: number[] | undefined;
  try {
    queryVector = await embed(query);
  } catch {
    // Fallback lessicale: la ricerca resta utilizzabile anche senza il modello embedding.
  }

  const ranked = records.map(record => {
    const semantic = queryVector && record.vector ? cosineSimilarity(queryVector, record.vector) : 0;
    const lexical = lexicalScore(query, record.title + "\n" + record.text);
    const score = queryVector && record.vector ? semantic * 0.82 + lexical * 0.18 : lexical;
    return { ...record, score };
  }).filter(hit => hit.score > 0.06).sort((a, b) => b.score - a.score);

  // Un capitolo può avere più segmenti: mostra una sola voce con il segmento più pertinente.
  const bestByEntity = new Map<string, SearchHit>();
  for (const hit of ranked) {
    const key = hit.entityType + ":" + hit.entityId;
    if (!bestByEntity.has(key)) bestByEntity.set(key, hit);
  }
  return [...bestByEntity.values()].slice(0, limit);
}
