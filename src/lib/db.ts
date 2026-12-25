import type { Chapter, CharacterSheet, IdeaNote, IndexRecord, PlaceSheet, Project } from "../types";

type StoreName = "projects" | "ideas" | "chapters" | "characters" | "places" | "index";
const DB_NAME = "sofia-studio-local";
const DB_VERSION = 1;

let database: Promise<IDBDatabase> | undefined;

function openDb(): Promise<IDBDatabase> {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of ["projects", "ideas", "chapters", "characters", "places", "index"]) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: "id" });
        }
        const index = request.transaction?.objectStore("index");
        if (index && !index.indexNames.contains("projectId")) index.createIndex("projectId", "projectId", { unique: false });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Impossibile aprire l'archivio locale."));
    });
  }
  return database;
}

async function request<T>(store: StoreName, mode: IDBTransactionMode, action: (objectStore: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error("Errore nell'archivio locale."));
    tx.onabort = () => reject(tx.error ?? new Error("Operazione locale annullata."));
  });
}

export const getAll = <T>(store: StoreName) => request<T[]>(store, "readonly", s => s.getAll());
export const getById = <T>(store: StoreName, id: string) => request<T | undefined>(store, "readonly", s => s.get(id));
export const put = <T extends { id: string }>(store: StoreName, value: T) => request<IDBValidKey>(store, "readwrite", s => s.put(value));
export const remove = (store: StoreName, id: string) => request<undefined>(store, "readwrite", s => s.delete(id));

export async function allForProject<T extends { projectId: string }>(store: StoreName, projectId: string): Promise<T[]> {
  const records = await getAll<T>(store);
  return records.filter(record => record.projectId === projectId);
}

export async function deleteProjectData(projectId: string): Promise<void> {
  const stores: StoreName[] = ["ideas", "chapters", "characters", "places", "index"];
  for (const store of stores) {
    const records = await allForProject<{ id: string; projectId: string }>(store, projectId);
    for (const record of records) await remove(store, record.id);
  }
  await remove("projects", projectId);
}

export async function exportProject(project: Project): Promise<string> {
  const [ideas, chapters, characters, places, index] = await Promise.all([
    allForProject<IdeaNote>("ideas", project.id),
    allForProject<Chapter>("chapters", project.id),
    allForProject<CharacterSheet>("characters", project.id),
    allForProject<PlaceSheet>("places", project.id),
    allForProject<IndexRecord>("index", project.id)
  ]);
  return JSON.stringify({ format: "sofia-studio-project", version: 1, exportedAt: new Date().toISOString(), project, ideas, chapters, characters, places, index }, null, 2);
}

export async function importProject(json: string): Promise<Project> {
  const data = JSON.parse(json) as {
    format?: string; version?: number; project: Project;
    ideas?: IdeaNote[]; chapters?: Chapter[]; characters?: CharacterSheet[]; places?: PlaceSheet[]; index?: IndexRecord[];
  };
  if (data.format !== "sofia-studio-project" || !data.project?.id || !data.project?.name) {
    throw new Error("Il file selezionato non è un progetto Sofia valido.");
  }
  await put("projects", data.project);
  for (const item of data.ideas ?? []) await put("ideas", item);
  for (const item of data.chapters ?? []) await put("chapters", item);
  for (const item of data.characters ?? []) await put("characters", item);
  for (const item of data.places ?? []) await put("places", item);
  for (const item of data.index ?? []) await put("index", item);
  return data.project;
}
