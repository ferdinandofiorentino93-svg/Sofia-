export type IdeaKind = "concept" | "dialogue" | "scene" | "plot" | "character" | "place" | "atmosphere" | "research";
export type EntityKind = "idea" | "chapter" | "character" | "place";

export interface Project {
  id: string;
  name: string;
  genre: string;
  logline: string;
  world: string;
  style: string;
  createdAt: number;
  updatedAt: number;
}

export interface IdeaNote {
  id: string;
  projectId: string;
  title: string;
  kind: IdeaKind;
  content: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Chapter {
  id: string;
  projectId: string;
  number: number;
  title: string;
  summary: string;
  content: string;
  status: "outline" | "draft" | "revised" | "final";
  previousChapterId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CharacterSheet {
  id: string;
  projectId: string;
  name: string;
  role: string;
  description: string;
  personality: string;
  goal: string;
  conflict: string;
  appearance: string;
  voice: string;
  relationships: string;
  locations: string;
  secrets: string;
  arc: string;
  sourceIds: string[];
  updatedAt: number;
}

export interface PlaceSheet {
  id: string;
  projectId: string;
  name: string;
  description: string;
  atmosphere: string;
  history: string;
  details: string;
  narrativeRole: string;
  sourceIds: string[];
  updatedAt: number;
}

export interface IndexRecord {
  id: string;
  projectId: string;
  entityType: EntityKind;
  entityId: string;
  title: string;
  text: string;
  vector?: number[];
  updatedAt: number;
}

export interface SearchHit extends IndexRecord {
  score: number;
}
