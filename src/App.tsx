import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  BookOpen, Sparkles, Lightbulb, Users, MapPin, Search, Settings, Plus, ChevronRight,
  ChevronDown, PanelLeftClose, PanelLeftOpen, WandSparkles, Save, Download, Upload,
  LoaderCircle, Check, CircleAlert, Cpu, HardDrive, MessageSquareText, Clapperboard,
  FileText, Trash2, ArrowUpRight, RefreshCw, BookMarked, Layers3, X, Menu, Copy,
  BrainCircuit, Feather, Library, ScrollText, MoreHorizontal
} from "lucide-react";
import { allForProject, deleteProjectData, exportProject, getAll, importProject, put, remove } from "./lib/db";
import { chat, EMBEDDING_MODEL, OLLAMA_DOWNLOAD, recommendedWriterModel } from "./lib/ollama";
import { indexEntity, semanticSearch } from "./lib/semantic";
import { ON_DEVICE_MODELS, canDownloadOnDeviceModel, getOnDeviceModel, recommendOnDeviceModel } from "./lib/mobile-models";
import type { Chapter, CharacterSheet, IdeaKind, IdeaNote, PlaceSheet, Project, SearchHit } from "./types";

type Section = "home" | "ideas" | "manuscript" | "characters" | "places" | "search" | "settings";
type RuntimeInfo = Awaited<ReturnType<typeof window.sofia.systemInfo>>;
const uid = () => crypto.randomUUID();
const emptyCharacter = (projectId = ""): CharacterSheet => ({
  id: uid(), projectId, name: "", role: "", description: "", personality: "", goal: "", conflict: "",
  appearance: "", voice: "", relationships: "", locations: "", secrets: "", arc: "", sourceIds: [], updatedAt: Date.now()
});
const emptyPlace = (projectId = ""): PlaceSheet => ({
  id: uid(), projectId, name: "", description: "", atmosphere: "", history: "", details: "",
  narrativeRole: "", sourceIds: [], updatedAt: Date.now()
});

const ideaKinds: { value: IdeaKind; label: string; icon: string }[] = [
  { value: "concept", label: "Idea concettuale", icon: "✦" },
  { value: "dialogue", label: "Dialogo", icon: "“" },
  { value: "scene", label: "Scena", icon: "▧" },
  { value: "plot", label: "Svolta narrativa", icon: "↗" },
  { value: "character", label: "Personaggio", icon: "♙" },
  { value: "place", label: "Luogo", icon: "⌖" },
  { value: "atmosphere", label: "Atmosfera", icon: "◌" },
  { value: "research", label: "Ricerca / riferimento", icon: "⌕" }
];

function formatSize(bytes: number): string {
  if (!bytes) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = bytes, index = 0;
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index++; }
  return `${size.toFixed(index > 1 ? 1 : 0)} ${units[index]}`;
}

function extractJson(text: string): Record<string, string> {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Non è stato possibile leggere la scheda strutturata prodotta dal modello.");
  return JSON.parse(match[0]);
}

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [section, setSection] = useState<Section>("home");
  const [ideas, setIdeas] = useState<IdeaNote[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [characters, setCharacters] = useState<CharacterSheet[]>([]);
  const [places, setPlaces] = useState<PlaceSheet[]>([]);
  const [activeChapterId, setActiveChapterId] = useState("");
  const [runtime, setRuntime] = useState<RuntimeInfo | null>(null);
  const [installedModels, setInstalledModels] = useState<{name:string;size:number}[]>([]);
  const [ollamaOnline, setOllamaOnline] = useState(false);
  const [androidModelId, setAndroidModelId] = useState(localStorage.getItem("sofia-android-model") || "");
  const [androidModelStatus, setAndroidModelStatus] = useState<{
    models: Array<{ id: string; name: string; fileName: string; installed: boolean; sizeBytes: number }>;
    loadedModelId: string;
  } | null>(null);
  const [writerModel, setWriterModel] = useState(localStorage.getItem("sofia-writer-model") || "qwen3:4b");
  const [embeddingModel, setEmbeddingModel] = useState(localStorage.getItem("sofia-embedding-model") || EMBEDDING_MODEL);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [pullStatus, setPullStatus] = useState("");
  const [pullPercent, setPullPercent] = useState(0);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [projectDraft, setProjectDraft] = useState({ name: "", genre: "Romanzo", logline: "", style: "" });
  const [ideaDraft, setIdeaDraft] = useState({ title: "", kind: "concept" as IdeaKind, content: "", tags: "" });
  const [chapterDraft, setChapterDraft] = useState({ title: "", direction: "", target: "900" });
  const [editingChapter, setEditingChapter] = useState<Chapter | null>(null);
  const [characterForm, setCharacterForm] = useState<CharacterSheet | null>(null);
  const [characterQuery, setCharacterQuery] = useState("");
  const [placeForm, setPlaceForm] = useState<PlaceSheet | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  const activeChapter = useMemo(() => chapters.find(c => c.id === activeChapterId) ?? null, [chapters, activeChapterId]);
  const memoryGiB = runtime ? runtime.totalMemory / (1024 ** 3) : 0;
  const recommended = runtime ? recommendedWriterModel(runtime.totalMemory) : { model: "qwen3:4b", reason: "Configurazione iniziale compatta." };
  const androidRecommended = runtime?.platform === "android"
    ? recommendOnDeviceModel(runtime.totalMemory, runtime.freeStorage ?? 0, runtime.freeMemory)
    : ON_DEVICE_MODELS[1];
  const activeAndroidModelId = androidModelId || androidRecommended.id;
  const selectedAndroidModel = getOnDeviceModel(activeAndroidModelId);
  const selectedAndroidModelStatus = androidModelStatus?.models.find(m => m.id === activeAndroidModelId);
  const androidModelInstalled = Boolean(selectedAndroidModelStatus?.installed);
  const androidModelLoaded = androidModelStatus?.loadedModelId === activeAndroidModelId;
  const writerInstalled = installedModels.some(m => m.name === writerModel || m.name.startsWith(writerModel.split(":")[0] + ":"));
  const embeddingInstalled = installedModels.some(m => m.name.startsWith(embeddingModel.split(":")[0] + ":"));

  useEffect(() => {
    void boot();
    const off = window.sofia.onPullProgress((data) => {
      if (data.total && data.completed) setPullPercent(Math.min(100, Math.round(data.completed / data.total * 100)));
      setPullStatus(data.status || "Download in corso…");
    });
    return off;
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!project) return;
    void loadProject(project.id);
  }, [project?.id]);

  useEffect(() => {
    localStorage.setItem("sofia-writer-model", writerModel);
  }, [writerModel]);
  useEffect(() => {
    localStorage.setItem("sofia-embedding-model", embeddingModel);
  }, [embeddingModel]);
  useEffect(() => {
    if (androidModelId) localStorage.setItem("sofia-android-model", androidModelId);
  }, [androidModelId]);
  useEffect(() => {
    if (runtime?.platform !== "android" || !androidModelStatus) return;
    const selectedIsInstalled = androidModelStatus.models.some(model => model.id === activeAndroidModelId && model.installed);
    setOllamaOnline(selectedIsInstalled);
  }, [runtime?.platform, activeAndroidModelId, androidModelStatus]);

  async function boot() {
    try {
      const [info, list] = await Promise.all([window.sofia.systemInfo(), getAll<Project>("projects")]);
      setRuntime(info);
      setProjects(list.sort((a,b) => b.updatedAt - a.updatedAt));
      if (list.length) setProject(list[0]);
      if (info.platform === "android") {
        const preferred = localStorage.getItem("sofia-android-model") ||
          recommendOnDeviceModel(info.totalMemory, info.freeStorage ?? 0, info.freeMemory).id;
        setAndroidModelId(preferred);
        await refreshModels("android", info, preferred);
      } else {
        await refreshModels("desktop", info);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Avvio non riuscito.");
    }
  }

  async function refreshModels(platformOverride?: string, deviceInfo?: RuntimeInfo, selectedModelId?: string): Promise<boolean> {
    if ((platformOverride || runtime?.platform) === "android") {
      try {
        if (!window.sofia.localModelStatus) throw new Error("Runtime AI locale non disponibile.");
        const status = await window.sofia.localModelStatus();
        setAndroidModelStatus(status);
        const selectedId = selectedModelId || androidModelId ||
          recommendOnDeviceModel((deviceInfo || runtime)?.totalMemory ?? 0, (deviceInfo || runtime)?.freeStorage ?? 0).id;
        const installed = status.models.filter(model => model.installed);
        setInstalledModels(installed.map(model => ({ name: model.name, size: model.sizeBytes })));
        const selectedInstalled = status.models.some(model => model.id === selectedId && model.installed);
        setOllamaOnline(selectedInstalled);
        setError("");
        return selectedInstalled;
      } catch (error) {
        setAndroidModelStatus(null);
        setInstalledModels([]);
        setOllamaOnline(false);
        if (error instanceof Error) setError(error.message);
        return false;
      }
    }

    try {
      if (!window.sofia.ollamaStatus) throw new Error("Runtime Ollama non disponibile.");
      const models = await window.sofia.ollamaStatus();
      setInstalledModels(models);
      setOllamaOnline(true);
      setError("");
      return true;
    } catch {
      setInstalledModels([]);
      setOllamaOnline(false);
      return false;
    }
  }

  async function loadAndroidModel(modelId: string) {
    if (!window.sofia.loadLocalModel) {
      setError("Il runtime AI sul telefono non è disponibile in questa build.");
      return;
    }
    setBusy("load:" + modelId);
    setPullStatus("Caricamento del modello nella memoria del telefono…");
    try {
      await window.sofia.loadLocalModel(modelId);
      await refreshModels("android", runtime ?? undefined, modelId);
      notify("Modello caricato. L'intelligenza artificiale è pronta sul telefono.");
    } catch (e) {
      report(e);
    } finally {
      setBusy("");
      window.setTimeout(() => setPullStatus(""), 5000);
    }
  }

  async function loadProject(projectId: string) {
    const [nextIdeas, nextChapters, nextCharacters, nextPlaces] = await Promise.all([
      allForProject<IdeaNote>("ideas", projectId),
      allForProject<Chapter>("chapters", projectId),
      allForProject<CharacterSheet>("characters", projectId),
      allForProject<PlaceSheet>("places", projectId)
    ]);
    setIdeas(nextIdeas.sort((a,b) => b.updatedAt - a.updatedAt));
    setChapters(nextChapters.sort((a,b) => a.number - b.number));
    setCharacters(nextCharacters.sort((a,b) => a.name.localeCompare(b.name, "it")));
    setPlaces(nextPlaces.sort((a,b) => a.name.localeCompare(b.name, "it")));
    if (nextChapters.length && !nextChapters.some(c => c.id === activeChapterId)) {
      setActiveChapterId(nextChapters[nextChapters.length - 1].id);
      setEditingChapter(nextChapters[nextChapters.length - 1]);
    } else if (!nextChapters.length) {
      setActiveChapterId("");
      setEditingChapter(null);
    }
  }

  function notify(message: string) { setToast(message); setError(""); }
  function report(e: unknown) { setError(e instanceof Error ? e.message : "Si è verificato un errore inatteso."); }

  async function createProject() {
    const name = projectDraft.name.trim();
    if (!name) return;
    const next: Project = {
      id: uid(), name, genre: projectDraft.genre, logline: projectDraft.logline.trim(), world: "",
      style: projectDraft.style.trim(), createdAt: Date.now(), updatedAt: Date.now()
    };
    await put("projects", next);
    const all = await getAll<Project>("projects");
    setProjects(all.sort((a,b) => b.updatedAt - a.updatedAt));
    setProject(next);
    setCreateProjectOpen(false);
    setProjectDraft({ name: "", genre: "Romanzo", logline: "", style: "" });
    setSection("home");
    notify("Nuovo progetto creato.");
  }

  async function saveIdea() {
    if (!project || !ideaDraft.content.trim()) return;
    setBusy("idea-save");
    try {
      const note: IdeaNote = {
        id: uid(), projectId: project.id, title: ideaDraft.title.trim() || "Appunto senza titolo",
        kind: ideaDraft.kind, content: ideaDraft.content.trim(),
        tags: ideaDraft.tags.split(",").map(x => x.trim()).filter(Boolean), createdAt: Date.now(), updatedAt: Date.now()
      };
      await put("ideas", note);
      await indexEntity({ id: `idea:${note.id}`, projectId: project.id, entityType: "idea", entityId: note.id, title: note.title, text: `${note.kind}. ${note.content}. Tag: ${note.tags.join(", ")}` });
      setIdeaDraft({ title: "", kind: "concept", content: "", tags: "" });
      await loadProject(project.id);
      notify("Idea salvata nell'archivio narrativo.");
    } catch (e) { report(e); } finally { setBusy(""); }
  }

  async function deleteIdea(note: IdeaNote) {
    if (!project) return;
    await remove("ideas", note.id);
    await remove("index", `idea:${note.id}`);
    await loadProject(project.id);
    notify("Appunto eliminato.");
  }

  async function saveChapter() {
    if (!project || !editingChapter || !editingChapter.content.trim()) return;
    setBusy("chapter-save");
    try {
      const updated = { ...editingChapter, updatedAt: Date.now() };
      await put("chapters", updated);
      await indexEntity({
        id: `chapter:${updated.id}`, projectId: project.id, entityType: "chapter", entityId: updated.id,
        title: `Capitolo ${updated.number}: ${updated.title}`, text: `${updated.summary}\n${updated.content}`
      });
      await loadProject(project.id);
      setActiveChapterId(updated.id);
      notify("Capitolo salvato e aggiunto alla memoria semantica.");
    } catch (e) { report(e); } finally { setBusy(""); }
  }

  async function generateChapter() {
    if (!project || !ollamaOnline) { setError(runtime?.platform === "android" ? "Scarica il modello linguistico nelle Impostazioni prima di generare un capitolo." : "Avvia Ollama prima di generare un capitolo."); return; }
    if (!chapterDraft.direction.trim()) { setError("Aggiungi almeno un'indicazione creativa per il capitolo."); return; }
    setBusy("chapter-generate");
    setError("");
    try {
      const ordered = [...chapters].sort((a,b) => a.number - b.number);
      const previous = ordered[ordered.length - 1];
      const hits = await semanticSearch(project.id, chapterDraft.direction, 8);
      const relatedContext = hits.map(h => `[${h.entityType.toUpperCase()}] ${h.title}\n${h.text.slice(0, 1700)}`).join("\n\n");
      const continuity = previous
        ? `CAPITOLO PRECEDENTE — ${previous.title}\nRiassunto: ${previous.summary || "Non disponibile"}\nUltima parte del testo:\n${previous.content.slice(-5200)}`
        : "Questo è il primo capitolo del manoscritto.";
      const characterContext = characters.map(c => `${c.name}: ${c.role}. ${c.description}. Obiettivo: ${c.goal}. Conflitto: ${c.conflict}. Voce: ${c.voice}`).join("\n");
      const system = `Sei Sofia, un'assistente editoriale e co-autrice per narrativa in lingua italiana. Scrivi prosa letteraria naturale, concreta e leggibile. Rispetta rigorosamente la continuità: non contraddire i fatti espliciti del canone, non cambiare nomi, relazioni, luoghi o motivazioni già stabiliti. Non trasformare le ipotesi dell'autore in fatti canonici senza indicazione. Mostra attraverso azioni, dettagli sensoriali e dialoghi; evita spiegazioni generiche, ripetizioni e riassunti travestiti da scena. Non aggiungere intestazioni o note fuori dal testo del capitolo. Stile richiesto: ${project.style || "narrativa contemporanea curata"}. Genere: ${project.genre}.`;
      const prompt = `PROGETTO: ${project.name}\nSINOSSI: ${project.logline || "Non definita"}\n\nCONTINUITÀ:\n${continuity}\n\nPERSONAGGI CANONICI:\n${characterContext || "Nessuna scheda ancora definita."}\n\nMEMORIA NARRATIVA RILEVANTE (recuperata con ricerca semantica):\n${relatedContext || "Nessun appunto pertinente trovato."}\n\nINDICAZIONI DELL'AUTORE PER QUESTO CAPITOLO:\n${chapterDraft.direction}\n\nScrivi il capitolo ${ordered.length + 1}, circa ${chapterDraft.target} parole. Deve riprendere organicamente dal punto in cui si è interrotto il precedente, quando presente. Dai priorità alle istruzioni dell'autore e usa la memoria come vincolo di coerenza, non come materiale da copiare. Mantieni i fili aperti e non risolvere anticipatamente le svolte non richieste.`;
      const text = await chat(writerModel, system, prompt, 0.84);
      const next: Chapter = {
        id: uid(), projectId: project.id, number: ordered.length + 1,
        title: chapterDraft.title.trim() || `Capitolo ${ordered.length + 1}`,
        summary: text.split(/\n\s*\n/).slice(0, 2).join(" ").slice(0, 480),
        content: text, status: "draft", previousChapterId: previous?.id, createdAt: Date.now(), updatedAt: Date.now()
      };
      await put("chapters", next);
      await indexEntity({ id: `chapter:${next.id}`, projectId: project.id, entityType: "chapter", entityId: next.id, title: `Capitolo ${next.number}: ${next.title}`, text: `${next.summary}\n${next.content}` });
      await loadProject(project.id);
      setActiveChapterId(next.id);
      setEditingChapter(next);
      setChapterDraft({ title: "", direction: "", target: "900" });
      notify("Nuovo capitolo generato e collegato al precedente.");
    } catch (e) { report(e); } finally { setBusy(""); }
  }

  async function saveCharacter() {
    if (!project || !characterForm || !characterForm.name.trim()) return;
    setBusy("character-save");
    try {
      const saved = { ...characterForm, name: characterForm.name.trim(), updatedAt: Date.now() };
      await put("characters", saved);
      const text = [saved.role, saved.description, saved.personality, saved.goal, saved.conflict, saved.appearance, saved.voice, saved.relationships, saved.locations, saved.secrets, saved.arc].filter(Boolean).join("\n");
      await indexEntity({ id: `character:${saved.id}`, projectId: project.id, entityType: "character", entityId: saved.id, title: saved.name, text });
      await loadProject(project.id);
      setCharacterForm(null);
      notify("Scheda personaggio salvata e indicizzata.");
    } catch (e) { report(e); } finally { setBusy(""); }
  }

  async function generateCharacterSheet() {
    if (!project || !characterQuery.trim()) { setError("Inserisci un nome o una descrizione del personaggio."); return; }
    if (!ollamaOnline) { setError(runtime?.platform === "android" ? "Scarica il modello linguistico nelle Impostazioni prima di ricostruire una scheda." : "Verifica che Ollama sia avviato."); return; }
    setBusy("character-ai");
    setError("");
    try {
      const hits = await semanticSearch(project.id, characterQuery, 12);
      const context = hits.map(h => `[${h.entityType}] ${h.title}\n${h.text}`).join("\n\n");
      const system = "Sei un editor di narrativa. Ricostruisci schede personaggio coerenti usando solo le informazioni presenti nel contesto. Distingui i fatti espliciti dalle deduzioni; lascia vuoti i campi non documentati. Rispondi esclusivamente con un oggetto JSON valido, senza markdown.";
      const prompt = `PROGETTO: ${project.name}\nPERSONAGGIO DA RICOSTRUIRE: ${characterQuery}\n\nFONTI RECUPERATE CON RICERCA SEMANTICA:\n${context || "Archivio vuoto: crea una scheda iniziale usando solo il nome e la descrizione forniti."}\n\nRestituisci JSON con queste chiavi stringa: name, role, description, personality, goal, conflict, appearance, voice, relationships, locations, secrets, arc. Il campo name deve usare il nome indicato, se disponibile. Non inventare dettagli biografici come fossero certi; quando un elemento è solo dedotto, dichiaralo come ipotesi.`;
      const raw = await chat(writerModel, system, prompt, 0.35);
      const data = extractJson(raw);
      const form: CharacterSheet = {
        ...emptyCharacter(project.id),
        name: data.name || characterQuery.split(/[,.:;]/)[0].trim(),
        role: data.role || "", description: data.description || "", personality: data.personality || "",
        goal: data.goal || "", conflict: data.conflict || "", appearance: data.appearance || "",
        voice: data.voice || "", relationships: data.relationships || "", locations: data.locations || "",
        secrets: data.secrets || "", arc: data.arc || "", sourceIds: hits.map(h => h.id)
      };
      setCharacterForm(form);
      setSection("characters");
      notify(hits.length ? `Scheda preparata usando ${hits.length} fonti pertinenti.` : "Bozza di scheda preparata: completa i dettagli mancanti.");
    } catch (e) { report(e); } finally { setBusy(""); }
  }

  async function savePlace() {
    if (!project || !placeForm || !placeForm.name.trim()) return;
    setBusy("place-save");
    try {
      const saved = { ...placeForm, name: placeForm.name.trim(), updatedAt: Date.now() };
      await put("places", saved);
      const text = [saved.description, saved.atmosphere, saved.history, saved.details, saved.narrativeRole].filter(Boolean).join("\n");
      await indexEntity({ id: `place:${saved.id}`, projectId: project.id, entityType: "place", entityId: saved.id, title: saved.name, text });
      await loadProject(project.id);
      setPlaceForm(null);
      notify("Scheda luogo salvata.");
    } catch (e) { report(e); } finally { setBusy(""); }
  }

  async function runSearch() {
    if (!project || !searchQuery.trim()) return;
    setSearching(true);
    try { setSearchHits(await semanticSearch(project.id, searchQuery, 16)); }
    catch (e) { report(e); }
    finally { setSearching(false); }
  }

  async function createCharacterFromIdea(note: IdeaNote) {
    setCharacterQuery(note.content);
    setSection("characters");
    setCharacterForm({ ...emptyCharacter(project?.id), name: note.title });
    notify("Compila la scheda a partire dall'appunto selezionato.");
  }


  async function rebuildSemanticIndex() {
    if (!project) return;
    setBusy("index-rebuild");
    setError("");
    try {
      const [allIdeas, allChapters, allCharacters, allPlaces] = await Promise.all([
        allForProject<IdeaNote>("ideas", project.id),
        allForProject<Chapter>("chapters", project.id),
        allForProject<CharacterSheet>("characters", project.id),
        allForProject<PlaceSheet>("places", project.id)
      ]);
      for (const note of allIdeas) {
        await indexEntity({ id: "idea:" + note.id, projectId: project.id, entityType: "idea", entityId: note.id, title: note.title, text: note.kind + ". " + note.content + ". Tag: " + note.tags.join(", ") });
      }
      for (const ch of allChapters) {
        await indexEntity({ id: "chapter:" + ch.id, projectId: project.id, entityType: "chapter", entityId: ch.id, title: "Capitolo " + ch.number + ": " + ch.title, text: ch.summary + "\n" + ch.content });
      }
      for (const c of allCharacters) {
        const text = [c.role,c.description,c.personality,c.goal,c.conflict,c.appearance,c.voice,c.relationships,c.locations,c.secrets,c.arc].filter(Boolean).join("\n");
        await indexEntity({ id: "character:" + c.id, projectId: project.id, entityType: "character", entityId: c.id, title: c.name, text });
      }
      for (const p of allPlaces) {
        const text = [p.description,p.atmosphere,p.history,p.details,p.narrativeRole].filter(Boolean).join("\n");
        await indexEntity({ id: "place:" + p.id, projectId: project.id, entityType: "place", entityId: p.id, title: p.name, text });
      }
      notify("Indice semantico aggiornato: " + (allIdeas.length + allChapters.length + allCharacters.length + allPlaces.length) + " contenuti.");
    } catch (e) { report(e); } finally { setBusy(""); }
  }

  async function removeChapter(chapter: Chapter) {
    if (!project) return;
    await remove("chapters", chapter.id);
    await remove("index", `chapter:${chapter.id}`);
    const remaining = chapters.filter(c => c.id !== chapter.id).sort((a,b) => a.number - b.number);
    for (let i=0;i<remaining.length;i++) {
      const updated = { ...remaining[i], number: i + 1, previousChapterId: i ? remaining[i - 1].id : undefined };
      await put("chapters", updated);
      await indexEntity({ id: `chapter:${updated.id}`, projectId: project.id, entityType: "chapter", entityId: updated.id, title: `Capitolo ${updated.number}: ${updated.title}`, text: `${updated.summary}\n${updated.content}` });
    }
    await loadProject(project.id);
    setEditingChapter(null);
    setActiveChapterId("");
    notify("Capitolo eliminato e numerazione aggiornata.");
  }

  async function exportCurrentProject() {
    if (!project) return;
    const blob = new Blob([await exportProject(project)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-sofia.json`; a.click();
    URL.revokeObjectURL(url);
    notify("Backup del progetto esportato.");
  }

  async function importProjectFile(file?: File) {
    if (!file) return;
    try {
      const imported = await importProject(await file.text());
      const list = await getAll<Project>("projects");
      setProjects(list.sort((a,b) => b.updatedAt - a.updatedAt));
      setProject(imported);
      notify("Progetto importato.");
    } catch (e) { report(e); }
  }

  async function deleteCurrentProject() {
    if (!project) return;
    if (!window.confirm(`Eliminare definitivamente "${project.name}" e tutti i suoi contenuti locali?`)) return;
    await deleteProjectData(project.id);
    const list = await getAll<Project>("projects");
    setProjects(list);
    setProject(list[0] ?? null);
    setSection("home");
    notify("Progetto eliminato.");
  }

  async function downloadModel(model: string) {
    if (runtime?.platform === "android") {
      const localModel = getOnDeviceModel(model);
      const freeStorage = runtime.freeStorage ?? 0;
      if (!canDownloadOnDeviceModel(localModel, freeStorage)) {
        setError(`Spazio libero insufficiente. Per installare ${localModel.name} servono almeno ${localModel.sizeLabel} più spazio temporaneo. Libera memoria sul telefono e riprova.`);
        return;
      }
      if (!window.sofia.downloadLocalModel) {
        setError("Il download dei modelli locali non è disponibile in questa build.");
        return;
      }
      setBusy(`pull:${model}`);
      setPullPercent(0);
      setPullStatus(`Preparazione del download di ${localModel.name} sul telefono…`);
      try {
        await window.sofia.downloadLocalModel(localModel.id);
        const status = await window.sofia.localModelStatus?.();
        if (status) {
          setAndroidModelStatus(status);
          setInstalledModels(status.models.filter(item => item.installed).map(item => ({ name: item.name, size: item.sizeBytes })));
          setOllamaOnline(status.models.some(item => item.id === model && item.installed));
        }
        setPullPercent(100);
        setPullStatus("Modello scaricato e verificato. Caricamento nella memoria…");
        if (window.sofia.loadLocalModel) {
          await window.sofia.loadLocalModel(localModel.id);
          const refreshed = await window.sofia.localModelStatus?.();
          if (refreshed) setAndroidModelStatus(refreshed);
        }
        notify(`${localModel.name} scaricato e pronto sul telefono.`);
      } catch (e) {
        await refreshModels("android");
        report(e);
      } finally {
        setBusy("");
        window.setTimeout(() => { setPullStatus(""); setPullPercent(0); }, 5000);
      }
      return;
    }

    if (!ollamaOnline) {
      setError("Ollama non è raggiungibile. Avvialo prima di scaricare un modello.");
      return;
    }
    if (!window.sofia.ollamaPull) {
      setError("Download Ollama non disponibile in questa versione desktop.");
      return;
    }
    setPullStatus("Preparazione download…");
    setPullPercent(0);
    setBusy(`pull:${model}`);
    try {
      await window.sofia.ollamaPull(model);
      await refreshModels("desktop");
      setPullPercent(100);
      setPullStatus("Modello pronto");
      notify(`${model} installato.`);
    } catch (e) {
      report(e);
    } finally {
      setBusy("");
      window.setTimeout(() => { setPullStatus(""); setPullPercent(0); }, 4500);
    }
  }

  async function openSearchHit(hit: SearchHit) {
    if (hit.entityType === "chapter") {
      setSection("manuscript"); setActiveChapterId(hit.entityId);
      const chapter = chapters.find(c => c.id === hit.entityId);
      setEditingChapter(chapter ?? null);
    } else if (hit.entityType === "character") {
      setSection("characters"); setCharacterForm(characters.find(c => c.id === hit.entityId) ?? null);
    } else if (hit.entityType === "place") {
      setSection("places"); setPlaceForm(places.find(p => p.id === hit.entityId) ?? null);
    } else {
      setSection("ideas");
    }
  }

  const nav = [
    { id: "home" as const, label: "Panoramica", icon: BookOpen },
    { id: "ideas" as const, label: "Taccuino creativo", icon: Lightbulb, count: ideas.length },
    { id: "manuscript" as const, label: "Manoscritto", icon: ScrollText, count: chapters.length },
    { id: "characters" as const, label: "Personaggi", icon: Users, count: characters.length },
    { id: "places" as const, label: "Luoghi", icon: MapPin, count: places.length },
    { id: "search" as const, label: "Memoria semantica", icon: Search }
  ];
  const sectionTitles: Record<Section, string> = {
    home: "La tua officina narrativa", ideas: "Taccuino creativo", manuscript: "Manoscritto",
    characters: "Atlante dei personaggi", places: "Atlante dei luoghi", search: "Memoria semantica", settings: "Impostazioni locali"
  };
  const noProjectInfo: Record<Section, { eyebrow: string; description: string; detail: string }> = {
    home: { eyebrow: "PANORAMICA", description: "La tua officina creativa è pronta.", detail: "Crea un progetto per iniziare a raccogliere il materiale della storia." },
    ideas: { eyebrow: "TACCUINO CREATIVO", description: "Qui raccoglierai idee, dialoghi e scene.", detail: "Crea un progetto per salvare i tuoi appunti e ritrovarli in seguito." },
    manuscript: { eyebrow: "MANOSCRITTO", description: "Qui scriverai e collegherai i capitoli.", detail: "Crea un progetto per iniziare il manoscritto e mantenere la continuità tra i capitoli." },
    characters: { eyebrow: "ATLANTE DEI PERSONAGGI", description: "Qui costruirai le schede dei personaggi.", detail: "Crea un progetto per definire protagonisti, relazioni, obiettivi e archi narrativi." },
    places: { eyebrow: "ATLANTE DEI LUOGHI", description: "Qui organizzerai le ambientazioni.", detail: "Crea un progetto per salvare luoghi, atmosfere e dettagli del mondo narrativo." },
    search: { eyebrow: "MEMORIA SEMANTICA", description: "Qui potrai cercare tra idee e capitoli per significato.", detail: "Crea un progetto e aggiungi contenuti per attivare la ricerca nella tua storia." },
    settings: { eyebrow: "PREFERENZE", description: "Gestisci il modello linguistico locale.", detail: "Puoi scaricare e configurare il modello AI anche senza creare un progetto." }
  };

  function navigateTo(next: Section) {
    setSection(next);
    setError("");
    document.querySelector(".page-scroll")?.scrollTo({ top: 0, behavior: "auto" });
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark">S</div>
          {!sidebarCollapsed && <div className="brand-copy"><strong>SOFIA</strong><span>CREATIVE STUDIO</span></div>}
          <button className="icon-btn sidebar-toggle" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} title="Comprimi menu">
            {sidebarCollapsed ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}
          </button>
        </div>
        <div className="side-project-label">{!sidebarCollapsed && "PROGETTO ATTIVO"}</div>
        <button className="project-switcher" onClick={() => setCreateProjectOpen(true)}>
          <div className="project-avatar">{project?.name?.slice(0,1).toUpperCase() || "＋"}</div>
          {!sidebarCollapsed && <><span className="project-name">{project?.name || "Crea un progetto"}</span><ChevronDown size={14}/></>}
        </button>
        <div className="side-divider"/>
        <div className="nav-caption">{!sidebarCollapsed && "IL LABORATORIO"}</div>
        <nav className="side-nav" aria-label="Navigazione principale">
          {nav.map(item => {
            const Icon = item.icon;
            return <button
              type="button"
              key={item.id}
              data-section={item.id}
              aria-current={section === item.id ? "page" : undefined}
              className={`nav-item ${section === item.id ? "active" : ""}`}
              onClick={() => navigateTo(item.id)}
              title={item.label}
            >
              <Icon size={18}/>{!sidebarCollapsed && <><span>{item.label}</span>{item.count !== undefined && <em>{item.count}</em>}</>}
            </button>;
          })}
        </nav>
        <div className="side-bottom">
          <div className="local-status"><span className={ollamaOnline ? "status-dot online" : "status-dot"}/>{!sidebarCollapsed && <span>{runtime?.platform === "android" ? (androidModelLoaded ? "AI pronta sul telefono" : androidModelInstalled ? "Modello sul telefono" : "Modello non installato") : (ollamaOnline ? "AI locale connessa" : "AI locale non connessa")}</span>}</div>
          <button type="button" className={`nav-item ${section === "settings" ? "active" : ""}`} onClick={() => navigateTo("settings")} title="Impostazioni" aria-current={section === "settings" ? "page" : undefined}><Settings size={18}/>{!sidebarCollapsed && <span>Impostazioni</span>}</button>
          {!sidebarCollapsed && <div className="privacy-note"><div className="privacy-icon"><HardDrive size={14}/></div><span>I tuoi testi restano sul dispositivo. Nessun cloud obbligatorio.</span></div>}
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>SOFIA STUDIO</span><ChevronRight size={13}/><strong>{sectionTitles[section]}</strong></div>
          <div className="topbar-actions">
            <div className={`connection-pill ${ollamaOnline ? "connected" : ""}`}><span className="status-dot"/>{runtime?.platform === "android" ? (androidModelLoaded ? "AI pronta sul telefono" : androidModelInstalled ? "Modello scaricato" : "Modello da scaricare") : (ollamaOnline ? "Ollama attivo" : "Ollama offline")}</div>
            <button className="icon-btn" onClick={() => void refreshModels(runtime?.platform === "android" ? "android" : "desktop")} title={runtime?.platform === "android" ? "Aggiorna modelli locali" : "Aggiorna stato Ollama"}><RefreshCw size={16}/></button>
            <button className="avatar-button" onClick={() => setSection("settings")}>S</button>
          </div>
        </header>

        <div className="page-scroll" key={`${section}:${project?.id ?? "no-project"}`}>
          {!project && section === "home" ? (
            <div className="welcome-screen">
              <div className="welcome-orb"><Feather size={34}/></div>
              <span className="eyebrow">IL TUO SPAZIO CREATIVO PRIVATO</span>
              <h1>Ogni storia comincia<br/><i>da un'intuizione.</i></h1>
              <p>Raccogli idee, sviluppa personaggi, costruisci mondi e trasforma appunti sparsi in capitoli coerenti. La tua intelligenza artificiale lavora in locale, insieme a te.</p>
              <button className="primary-btn" onClick={() => setCreateProjectOpen(true)}><Plus size={17}/> Crea il primo progetto</button>
              <div className="welcome-foot"><span><HardDrive size={14}/> Archivio locale</span><span><BrainCircuit size={14}/> {runtime?.platform === "android" ? "AI sul telefono" : "AI con Ollama"}</span><span><BookOpen size={14}/> Capitoli collegati</span></div>
            </div>
          ) : !project && section !== "settings" ? (
            <div className="content-wrap empty-project-page">
              <PageIntro eyebrow={noProjectInfo[section].eyebrow} title={sectionTitles[section]} description={noProjectInfo[section].description}/>
              <div className="panel empty-project-panel">
                <div className="panel-round-icon"><BookOpen size={20}/></div>
                <h3>{noProjectInfo[section].detail}</h3>
                <p>La barra laterale resta sempre attiva: puoi passare da una sezione all'altra e creare il progetto quando sei pronto.</p>
                <button className="primary-btn" onClick={() => setCreateProjectOpen(true)}><Plus size={16}/> Crea il primo progetto</button>
                <button className="text-btn" onClick={() => setSection("settings")}><Cpu size={15}/> {runtime?.platform === "android" ? "Configura AI sul telefono" : "Oppure configura Ollama"}</button>
              </div>
            </div>
          ) : section === "home" ? (
            <div className="content-wrap">
              <div className="hero-panel">
                <div className="hero-copy">
                  <div className="eyebrow"><span className="eyebrow-line"/> IL TUO SPAZIO DI SCRITTURA</div>
                  <h1>Le storie prendono<br/><i>forma qui.</i></h1>
                  <p>{project!.logline || "Dai forma alle tue intuizioni. Sofia tiene insieme idee, personaggi e continuità narrativa mentre tu decidi dove portare la storia."}</p>
                  <button className="primary-btn" onClick={() => setSection("ideas")}><Plus size={16}/> Aggiungi un'intuizione</button>
                </div>
                <div className="hero-art">
                  <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
                  <div className="hero-book"><BookOpen size={42}/><span>STORIA<br/>IN DIVENIRE</span></div>
                  <div className="floating-note note-a"><Sparkles size={13}/> IDEA</div>
                  <div className="floating-note note-b"><MessageSquareText size={13}/> DIALOGO</div>
                  <div className="floating-note note-c"><Users size={13}/> PERSONAGGIO</div>
                </div>
              </div>

              <div className="section-heading"><div><span className="eyebrow">PANORAMICA</span><h2>Il tuo universo narrativo</h2></div><button className="text-btn" onClick={() => setSection("settings")}>Configura l'AI <ArrowUpRight size={14}/></button></div>
              <div className="stats-grid">
                <div className="stat-card"><div className="stat-icon amber"><Lightbulb size={18}/></div><span>Intuizioni raccolte</span><strong>{ideas.length.toString().padStart(2,"0")}</strong><small>Idee, scene e dialoghi</small></div>
                <div className="stat-card"><div className="stat-icon violet"><BookMarked size={18}/></div><span>Capitoli scritti</span><strong>{chapters.length.toString().padStart(2,"0")}</strong><small>Con continuità narrativa</small></div>
                <div className="stat-card"><div className="stat-icon blue"><Users size={18}/></div><span>Personaggi</span><strong>{characters.length.toString().padStart(2,"0")}</strong><small>Schede nell'atlante</small></div>
                <div className="stat-card"><div className="stat-icon green"><MapPin size={18}/></div><span>Luoghi</span><strong>{places.length.toString().padStart(2,"0")}</strong><small>Ambientazioni definite</small></div>
              </div>

              <div className="home-columns">
                <div className="panel recent-panel">
                  <div className="panel-heading"><div><span className="eyebrow">IN LAVORAZIONE</span><h3>Ultimi capitoli</h3></div><button className="subtle-btn" onClick={() => setSection("manuscript")}>Apri manoscritto <ArrowUpRight size={13}/></button></div>
                  {chapters.length ? [...chapters].slice(-3).reverse().map(ch => <button className="chapter-row" key={ch.id} onClick={() => {setActiveChapterId(ch.id);setEditingChapter(ch);setSection("manuscript");}}><div className="chapter-number">{String(ch.number).padStart(2,"0")}</div><div className="chapter-row-copy"><strong>{ch.title}</strong><span>{ch.summary || "Nessun riassunto disponibile"}</span></div><ChevronRight size={16}/></button>) : <div className="empty-inline"><BookOpen size={20}/><span>Ancora nessun capitolo. Le tue idee possono diventare il primo.</span></div>}
                </div>
                <div className="panel assistant-panel">
                  <div className="assistant-symbol"><Sparkles size={19}/></div><span className="eyebrow">SOFIA AI</span><h3>Una voce in più<br/>nel tuo laboratorio.</h3>
                  <p>Metti in relazione appunti, dialoghi e dettagli del mondo narrativo. Sofia recupera il contesto prima di aiutarti a scrivere.</p>
                  <div className="assistant-model"><span className={ollamaOnline ? "status-dot online" : "status-dot"}/><div><strong>{writerModel}</strong><small>{ollamaOnline ? "Pronto a collaborare" : runtime?.platform === "android" ? "Scarica il modello per iniziare" : "Configura Ollama per iniziare"}</small></div></div>
                  <button className="outline-btn" onClick={() => setSection("settings")}>Configura assistente <ChevronRight size={15}/></button>
                </div>
              </div>
              <div className="project-meta"><span><BookOpen size={13}/> {project!.genre}</span><span>Creato il {new Date(project!.createdAt).toLocaleDateString("it-IT")}</span><button onClick={() => void exportCurrentProject()}><Download size={13}/> Esporta progetto</button></div>
            </div>
          ) : section === "ideas" ? (
            <div className="content-wrap">
              <PageIntro eyebrow="RACCOLTA CREATIVA" title="Non perdere nessuna intuizione." description="Un dialogo, un'immagine, una svolta, un frammento di mondo. Qui ogni idea trova posto e diventa parte della memoria della storia."/>
              <div className="ideas-layout">
                <div className="panel form-panel">
                  <div className="panel-heading"><div><span className="eyebrow">NUOVO FRAMMENTO</span><h3>Metti a fuoco un'idea</h3></div><div className="panel-round-icon"><Lightbulb size={17}/></div></div>
                  <label>Titolo o riferimento<input value={ideaDraft.title} onChange={e=>setIdeaDraft({...ideaDraft,title:e.target.value})} placeholder="Es. La promessa sotto la pioggia"/></label>
                  <label>Tipo di contenuto<select value={ideaDraft.kind} onChange={e=>setIdeaDraft({...ideaDraft,kind:e.target.value as IdeaKind})}>{ideaKinds.map(k=><option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
                  <label>Il tuo appunto<textarea className="idea-textarea" value={ideaDraft.content} onChange={e=>setIdeaDraft({...ideaDraft,content:e.target.value})} placeholder="Scrivi liberamente. Può essere una frase, una scena dettagliata, un dialogo o un pensiero ancora da sviluppare…"/></label>
                  <label>Tag <span className="label-hint">separati da virgola</span><input value={ideaDraft.tags} onChange={e=>setIdeaDraft({...ideaDraft,tags:e.target.value})} placeholder="es. protagonista, conflitto, finale"/></label>
                  <button className="primary-btn full-btn" disabled={!ideaDraft.content.trim() || busy==="idea-save"} onClick={()=>void saveIdea()}>{busy==="idea-save"?<LoaderCircle className="spin" size={16}/>:<Plus size={16}/>} Aggiungi al taccuino</button>
                  <div className="form-foot"><BrainCircuit size={14}/> L'appunto verrà indicizzato per la ricerca semantica.</div>
                </div>
                <div className="ideas-archive">
                  <div className="archive-header"><div><span className="eyebrow">IL TUO ARCHIVIO</span><h3>{ideas.length} frammenti narrativi</h3></div><div className="archive-sort">Più recenti <ChevronDown size={13}/></div></div>
                  {ideas.length ? ideas.map(note=><IdeaCard key={note.id} note={note} onDelete={()=>void deleteIdea(note)} onCharacter={()=>void createCharacterFromIdea(note)}/>) : <EmptyState icon={<Lightbulb size={23}/>} title="Il taccuino è ancora vuoto" text="Aggiungi un'idea, una battuta o una scena. Sofia la terrà a disposizione per i prossimi capitoli."/>}
                </div>
              </div>
            </div>
          ) : section === "manuscript" ? (
            <div className="content-wrap manuscript-wrap">
              <PageIntro eyebrow="SCRITTURA E CONTINUITÀ" title="Costruisci la storia, un capitolo alla volta." description="Ogni capitolo ricorda il precedente. La memoria semantica recupera idee e dettagli pertinenti, così la narrazione può evolvere senza perdere coerenza."/>
              <div className="manuscript-grid">
                <aside className="chapter-sidebar">
                  <div className="chapter-side-head"><span className="eyebrow">INDICE DEL LIBRO</span><strong>{chapters.length} capitoli</strong></div>
                  {chapters.map(ch=><button key={ch.id} className={`chapter-select ${activeChapterId===ch.id?"selected":""}`} onClick={()=>{setActiveChapterId(ch.id);setEditingChapter(ch);}}><span className="chapter-select-no">{String(ch.number).padStart(2,"0")}</span><span className="chapter-select-title">{ch.title}</span><span className="tiny-status"/></button>)}
                  <div className="chapter-side-foot"><span><Layers3 size={13}/> Collegamento progressivo</span><span>Ogni capitolo eredita il contesto precedente.</span></div>
                </aside>
                <div className="manuscript-main">
                  {editingChapter ? (
                    <div className="panel editor-panel">
                      <div className="editor-top"><div><span className="eyebrow">CAPITOLO {editingChapter.number.toString().padStart(2,"0")}</span><input className="chapter-title-input" value={editingChapter.title} onChange={e=>setEditingChapter({...editingChapter,title:e.target.value})}/></div><div className="editor-actions"><select value={editingChapter.status} onChange={e=>setEditingChapter({...editingChapter,status:e.target.value as Chapter["status"]})}><option value="outline">Scaletta</option><option value="draft">Bozza</option><option value="revised">Revisionato</option><option value="final">Definitivo</option></select><button className="icon-btn danger-quiet" onClick={()=>void removeChapter(editingChapter)} title="Elimina capitolo"><Trash2 size={16}/></button></div></div>
                      <div className="editor-summary"><span>NOTA DI CONTINUITÀ</span><p>{editingChapter.summary || "Il riassunto viene aggiornato quando salvi il testo."}</p></div>
                      <textarea className="manuscript-textarea" value={editingChapter.content} onChange={e=>setEditingChapter({...editingChapter,content:e.target.value})} placeholder="La tua storia comincia qui…"/>
                      <div className="editor-bottom"><span>{editingChapter.content.trim().split(/\s+/).filter(Boolean).length.toLocaleString("it-IT")} parole · aggiornato {new Date(editingChapter.updatedAt).toLocaleDateString("it-IT")}</span><button className="primary-btn" onClick={()=>void saveChapter()} disabled={busy==="chapter-save"}>{busy==="chapter-save"?<LoaderCircle className="spin" size={16}/>:<Save size={16}/>} Salva capitolo</button></div>
                    </div>
                  ) : <div className="empty-editor"><ScrollText size={30}/><h3>Il prossimo capitolo aspetta te.</h3><p>Parti da un'idea, indica la scena e lascia che Sofia costruisca una prima stesura con la memoria del tuo progetto.</p></div>}
                  <div className="panel generation-panel">
                    <div className="generation-head"><div className="generation-icon"><WandSparkles size={18}/></div><div><span className="eyebrow">CO-SCRITTURA CON SOFIA</span><h3>{chapters.length ? "Continua la narrazione" : "Dai vita al primo capitolo"}</h3></div><span className="local-only-label">LOCALE</span></div>
                    <div className="generation-fields">
                      <label>Titolo (facoltativo)<input value={chapterDraft.title} onChange={e=>setChapterDraft({...chapterDraft,title:e.target.value})} placeholder={`Capitolo ${chapters.length+1}`}/></label>
                      <label>Indicazioni creative<textarea value={chapterDraft.direction} onChange={e=>setChapterDraft({...chapterDraft,direction:e.target.value})} placeholder="Descrivi cosa deve accadere, l'atmosfera, i dialoghi desiderati, i personaggi presenti, una svolta o un'immagine da sviluppare…"/></label>
                      <div className="generation-footer"><label>Estensione<select value={chapterDraft.target} onChange={e=>setChapterDraft({...chapterDraft,target:e.target.value})}><option value="500">Breve · 500 parole</option><option value="900">Media · 900 parole</option><option value="1400">Lunga · 1.400 parole</option><option value="2000">Estesa · 2.000 parole</option></select></label><div className="generation-tools"><span><BrainCircuit size={13}/> {writerModel}</span><button className="primary-btn" onClick={()=>void generateChapter()} disabled={busy==="chapter-generate" || !ollamaOnline}>{busy==="chapter-generate"?<LoaderCircle className="spin" size={16}/>:<Sparkles size={16}/>} Genera capitolo</button></div></div>
                    </div>
                    <div className="generation-footnote"><Check size={13}/> Sofia utilizza i capitoli precedenti, le schede e gli appunti più pertinenti.</div>
                  </div>
                </div>
              </div>
            </div>
          ) : section === "characters" ? (
            <div className="content-wrap">
              <PageIntro eyebrow="ATLANTE NARRATIVO" title="Personaggi, non semplici nomi." description="Costruisci caratterizzazione, desideri, contraddizioni e relazioni. Sofia può recuperare le tracce sparse nell'archivio e raccoglierle in una scheda coerente."/>
              <div className="character-ai-bar"><div className="character-ai-icon"><BrainCircuit size={19}/></div><div className="character-ai-copy"><strong>Ricostruisci una scheda dalla memoria</strong><span>Cerca un personaggio negli appunti e nei capitoli, poi lascia che Sofia organizzi le informazioni trovate.</span></div><input value={characterQuery} onChange={e=>setCharacterQuery(e.target.value)} placeholder="Nome o descrizione del personaggio…"/><button className="primary-btn" onClick={()=>void generateCharacterSheet()} disabled={busy==="character-ai" || !characterQuery.trim() || !ollamaOnline}>{busy==="character-ai"?<LoaderCircle className="spin" size={16}/>:<Sparkles size={16}/>} Ricostruisci</button></div>
              <div className="section-heading compact"><div><span className="eyebrow">ARCHIVIO PERSONAGGI</span><h2>{characters.length} schede definite</h2></div><button className="outline-btn" onClick={()=>setCharacterForm(emptyCharacter(project!.id))}><Plus size={15}/> Nuovo personaggio</button></div>
              {characterForm ? <CharacterEditor value={characterForm} setValue={setCharacterForm} onSave={()=>void saveCharacter()} onCancel={()=>setCharacterForm(null)} busy={busy==="character-save"}/> : characters.length ? <div className="character-grid">{characters.map(c=><button className="character-card" key={c.id} onClick={()=>setCharacterForm(c)}><div className="character-monogram">{c.name.slice(0,1).toUpperCase()}</div><div className="character-card-role">{c.role || "PERSONAGGIO"}</div><h3>{c.name}</h3><p>{c.description || "Nessuna descrizione ancora inserita."}</p><div className="character-card-meta"><span>{c.goal ? "Obiettivo definito" : "Da sviluppare"}</span><ChevronRight size={15}/></div></button>)}</div> : <EmptyState icon={<Users size={24}/>} title="L'atlante è tutto da scrivere" text="Aggiungi una scheda o cerca un personaggio tra le tue idee per far emergere ciò che hai già immaginato."/>}
            </div>
          ) : section === "places" ? (
            <div className="content-wrap">
              <PageIntro eyebrow="ATLANTE DELLE AMBIENTAZIONI" title="I luoghi custodiscono le storie." description="Definisci spazi, atmosfera, storia e funzione narrativa. Un luogo può diventare un elemento vivo della trama, non soltanto uno sfondo."/>
              <div className="section-heading compact"><div><span className="eyebrow">LUOGHI DELLA STORIA</span><h2>{places.length} ambientazioni</h2></div><button className="outline-btn" onClick={()=>setPlaceForm(emptyPlace(project!.id))}><Plus size={15}/> Nuovo luogo</button></div>
              {placeForm ? <PlaceEditor value={placeForm} setValue={setPlaceForm} onSave={()=>void savePlace()} onCancel={()=>setPlaceForm(null)} busy={busy==="place-save"}/> : places.length ? <div className="place-grid">{places.map(p=><button className="place-card" key={p.id} onClick={()=>setPlaceForm(p)}><div className="place-card-image"><MapPin size={22}/><span>AMBIENTAZIONE</span></div><div className="place-card-body"><h3>{p.name}</h3><p>{p.description || p.atmosphere || "Un luogo ancora da descrivere."}</p><small>{p.narrativeRole || "Funzione narrativa da definire"}</small></div></button>)}</div> : <EmptyState icon={<MapPin size={24}/>} title="Nessun luogo mappato" text="Aggiungi un'ambientazione per fissare dettagli, storia e atmosfera del tuo mondo narrativo."/>}
            </div>
          ) : section === "search" ? (
            <div className="content-wrap">
              <PageIntro eyebrow="RICERCA E CONTINUITÀ" title="Ritrova ciò che la storia non deve dimenticare." description="Cerca per significato, non solo per parole identiche. Sofia confronta il testo con appunti, capitoli, personaggi e luoghi del progetto."/>
              <div className="semantic-search-box"><div className="search-glyph"><Search size={20}/></div><input value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void runSearch();}} placeholder="Es. la paura del protagonista di essere abbandonato…"/><button className="primary-btn" onClick={()=>void runSearch()} disabled={searching || !searchQuery.trim()}>{searching?<LoaderCircle className="spin" size={16}/>:<Search size={16}/>} Cerca nella storia</button></div>
              <div className="search-engine-note"><BrainCircuit size={14}/><span>{embeddingInstalled ? embeddingModel : "Ricerca ibrida: testo + semantica (installa il modello embedding per la massima precisione)"}</span><span className="dot-separator"/>Archivio limitato al progetto attivo</div>
              {searchHits.length ? <div className="search-results">{searchHits.map(hit=><button className="search-result" key={hit.id} onClick={()=>void openSearchHit(hit)}><div className={`result-type ${hit.entityType}`}>{hit.entityType==="idea"?<Lightbulb size={16}/>:hit.entityType==="chapter"?<BookOpen size={16}/>:hit.entityType==="character"?<Users size={16}/>:<MapPin size={16}/>}</div><div className="result-content"><span className="result-kicker">{hit.entityType==="idea"?"APPUNTO":hit.entityType==="chapter"?"CAPITOLO":hit.entityType==="character"?"PERSONAGGIO":"LUOGO"}</span><strong>{hit.title}</strong><p>{hit.text.slice(0,280)}{hit.text.length>280?"…":""}</p></div><div className="result-score"><span>{Math.round(hit.score*100)}%</span><small>corrispondenza</small><ChevronRight size={15}/></div></button>)}</div> : searchQuery && !searching ? <EmptyState icon={<Search size={24}/>} title="Nessuna corrispondenza trovata" text="Prova a esprimere il concetto in un altro modo o aggiungi altri frammenti all'archivio."/> : <div className="search-hints"><div><span>01</span><strong>Scrivi un concetto</strong><p>Una battuta, una motivazione, una scena o un dettaglio del mondo.</p></div><div><span>02</span><strong>La memoria confronta i significati</strong><p>Il modello embedding collega passaggi anche se usano parole differenti.</p></div><div><span>03</span><strong>Riprendi il filo</strong><p>Apri la fonte trovata e riportala nel tuo processo creativo.</p></div></div>}
            </div>
          ) : (
            <div className="content-wrap">
              <PageIntro
                eyebrow="PREFERENZE E MODELLI"
                title="La tua intelligenza artificiale, a casa tua."
                description={runtime?.platform === "android"
                  ? "Il modello linguistico viene scaricato nella memoria privata del telefono ed eseguito direttamente qui. Dopo il primo download, Sofia può scrivere anche senza connessione."
                  : "Sofia usa Ollama come motore locale. I testi non vengono inviati a servizi esterni: installi i modelli una volta e li usi sul tuo computer."}
              />

              {runtime?.platform === "android" ? (
                <>
                  <div className="settings-grid">
                    <div className="panel settings-panel">
                      <div className="settings-heading">
                        <div className="settings-icon"><Cpu size={18}/></div>
                        <div><span className="eyebrow">TELEFONO RILEVATO</span><h3>Risorse del dispositivo</h3></div>
                      </div>
                      <div className="hardware-row"><span>Dispositivo</span><strong>{runtime.deviceModel || "Android"}</strong></div>
                      <div className="hardware-row"><span>Architettura</span><strong>{runtime.arch || "—"}</strong></div>
                      <div className="hardware-row"><span>RAM totale</span><strong>{memoryGiB.toFixed(1)} GB</strong></div>
                      <div className="hardware-row"><span>RAM disponibile</span><strong>{runtime.freeMemory ? formatSize(runtime.freeMemory) : "—"}</strong></div>
                      <div className="hardware-row"><span>Spazio libero</span><strong>{runtime.freeStorage ? formatSize(runtime.freeStorage) : "—"}</strong></div>
                      <div className="recommendation">
                        <div className="recommendation-head"><Sparkles size={15}/> MODELLO CONSIGLIATO PER QUESTO TELEFONO</div>
                        <strong>{androidRecommended.name}</strong>
                        <p>{androidRecommended.description}</p>
                        {androidModelId !== androidRecommended.id && <button className="outline-btn" onClick={() => setAndroidModelId(androidRecommended.id)}>Usa il modello consigliato</button>}
                      </div>
                    </div>

                    <div className="panel settings-panel">
                      <div className="settings-heading">
                        <div className="settings-icon violet"><BrainCircuit size={18}/></div>
                        <div><span className="eyebrow">AI INTERAMENTE LOCALE</span><h3>Modello linguistico</h3></div>
                      </div>
                      <label>Modello da installare
                        <select value={activeAndroidModelId} onChange={e => setAndroidModelId(e.target.value)}>
                          {ON_DEVICE_MODELS.map(model => <option key={model.id} value={model.id}>{model.name} · {model.sizeLabel}</option>)}
                        </select>
                      </label>
                      <div className="model-reason">
                        <span className={androidModelInstalled ? "status-dot online" : "status-dot"}/>
                        <span>{androidModelInstalled ? (androidModelLoaded ? "Modello caricato e pronto" : "Modello scaricato sul telefono") : "Modello non ancora installato"}</span>
                      </div>
                      <p className="small-muted">{selectedAndroidModel.description} Dimensione download: {selectedAndroidModel.sizeLabel}. Il file viene salvato nella memoria privata di Sofia, non dentro l'APK.</p>
                      {!androidModelInstalled && (
                        <button className="primary-btn full-btn" onClick={() => void downloadModel(activeAndroidModelId)} disabled={busy.startsWith("pull:") || !canDownloadOnDeviceModel(selectedAndroidModel, runtime.freeStorage ?? 0)}>
                          {busy === "pull:" + activeAndroidModelId ? <LoaderCircle className="spin" size={16}/> : <Download size={16}/>}
                          Scarica modello sul telefono
                        </button>
                      )}
                      {androidModelInstalled && !androidModelLoaded && (
                        <button className="primary-btn full-btn" onClick={() => void loadAndroidModel(activeAndroidModelId)} disabled={busy.startsWith("load:")}>
                          {busy === "load:" + activeAndroidModelId ? <LoaderCircle className="spin" size={16}/> : <BrainCircuit size={16}/>}
                          Carica modello nella memoria
                        </button>
                      )}
                      {androidModelLoaded && <div className="model-reason"><span className="status-dot online"/><span>Pronto per generare testi offline</span></div>}
                      {pullStatus && (
                        <div className="pull-progress">
                          <div className="pull-label"><span>{pullStatus}</span><strong>{pullPercent}%</strong></div>
                          <div className="progress-track"><div style={{width: pullPercent + "%"}}/></div>
                        </div>
                      )}
                      <p className="small-muted">Il primo download richiede una connessione Internet e può essere voluminoso. Una volta verificato e installato, il modello resta sul telefono e continua a funzionare anche senza connessione.</p>
                    </div>
                  </div>
                  <div className="panel ollama-panel">
                    <div className="security-note"><HardDrive size={15}/><span>Modelli, cache e progetti restano nella memoria privata di questa app. La generazione viene eseguita sul dispositivo; Internet serve soltanto per scaricare il file del modello la prima volta.</span></div>
                    <div className="reindex-row">
                      <div><strong>Ricerca nella memoria narrativa</strong><small>Su Android la ricerca usa l'indice locale testuale; il modello linguistico viene usato per scrivere, sviluppare personaggi e capitoli.</small></div>
                      <span className="small-muted">Funziona offline</span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="settings-grid">
                    <div className="panel settings-panel">
                      <div className="settings-heading"><div className="settings-icon"><Cpu size={18}/></div><div><span className="eyebrow">SISTEMA RILEVATO</span><h3>Risorse del dispositivo</h3></div></div>
                      <div className="hardware-row"><span>Sistema operativo</span><strong>{runtime?.platform === "linux" ? "Linux" : runtime?.platform || "Rilevamento…" } · {runtime?.arch || "—"}</strong></div>
                      <div className="hardware-row"><span>Memoria RAM</span><strong>{runtime ? memoryGiB.toFixed(1) + " GB" : "—"}</strong></div>
                      <div className="hardware-row"><span>Processori logici</span><strong>{runtime?.cpuCount ?? "—"}</strong></div>
                      <div className="hardware-row"><span>Processore</span><strong className="hardware-cpu">{runtime?.cpuModel || "—"}</strong></div>
                      <div className="recommendation"><div className="recommendation-head"><Sparkles size={15}/> MODELLO CONSIGLIATO</div><strong>{recommended.model}</strong><p>{recommended.reason}</p><button className="outline-btn" onClick={() => setWriterModel(recommended.model)}>Usa questo modello</button></div>
                    </div>
                    <div className="panel settings-panel">
                      <div className="settings-heading"><div className="settings-icon violet"><BrainCircuit size={18}/></div><div><span className="eyebrow">MOTORE DI SCRITTURA</span><h3>Modello generativo</h3></div></div>
                      <label>Modello attivo<select value={writerModel} onChange={e => setWriterModel(e.target.value)}><option value="qwen3:4b">Qwen 3 · 4B (compatto)</option><option value="qwen3:8b">Qwen 3 · 8B (bilanciato)</option><option value="qwen3:14b">Qwen 3 · 14B (qualità superiore)</option></select></label>
                      <div className="model-reason"><span className={writerInstalled ? "status-dot online" : "status-dot"}/><span>{writerInstalled ? "Modello installato e disponibile" : "Modello non ancora installato"}</span></div>
                      {!writerInstalled && <button className="primary-btn full-btn" onClick={() => void downloadModel(writerModel)} disabled={busy.startsWith("pull:")}>{busy === "pull:" + writerModel ? <LoaderCircle className="spin" size={16}/> : <Download size={16}/>} Scarica {writerModel}</button>}
                      <div className="settings-divider"/>
                      <div className="settings-heading small"><div className="settings-icon green"><Layers3 size={17}/></div><div><span className="eyebrow">RICERCA SEMANTICA</span><h3>Modello embedding</h3></div></div>
                      <label>Modello per la memoria<select value={embeddingModel} onChange={e => setEmbeddingModel(e.target.value)}><option value="nomic-embed-text-v2-moe">Nomic Embed v2 MoE · multilingue</option><option value="nomic-embed-text">Nomic Embed Text · leggero</option></select></label>
                      <div className="model-reason"><span className={embeddingInstalled ? "status-dot online" : "status-dot"}/><span>{embeddingInstalled ? "Modello di ricerca installato" : "Necessario per la ricerca semantica completa"}</span></div>
                      {!embeddingInstalled && <button className="outline-btn full-btn" onClick={() => void downloadModel(embeddingModel)} disabled={busy.startsWith("pull:")}><Download size={15}/> Scarica modello embedding</button>}
                      <p className="small-muted">Nomic Embed v2 supporta numerose lingue, compreso l'italiano, e serve esclusivamente a trovare contenuti simili per significato.</p>
                    </div>
                  </div>

                  <div className="panel ollama-panel">
                    <div className="ollama-brand"><div className="ollama-mark">O</div><div><span className="eyebrow">MOTORE LOCALE</span><h3>Ollama</h3><p>Gestisce i modelli direttamente sul tuo Linux.</p></div><span className={"connection-pill " + (ollamaOnline ? "connected" : "")}><span className="status-dot"/>{ollamaOnline ? "Connesso" : "Non rilevato"}</span></div>
                    <div className="ollama-actions"><button className="primary-btn" onClick={() => void window.sofia.openExternal(OLLAMA_DOWNLOAD)}><Download size={16}/> Scarica Ollama per Linux <ArrowUpRight size={14}/></button><button className="outline-btn" onClick={() => void refreshModels("desktop")}><RefreshCw size={15}/> Verifica connessione</button></div>
                    <div className="terminal-command"><code>curl -fsSL https://ollama.com/install.sh | sh</code><button className="icon-btn" onClick={() => void window.sofia.copy("curl -fsSL https://ollama.com/install.sh | sh")} title="Copia comando"><Copy size={15}/></button></div>
                    {pullStatus && <div className="pull-progress"><div className="pull-label"><span>{pullStatus}</span><strong>{pullPercent}%</strong></div><div className="progress-track"><div style={{width: pullPercent + "%"}}/></div></div>}
                    <div className="installed-models"><strong>Modelli rilevati</strong>{installedModels.length ? installedModels.map(m => <span key={m.name}>{m.name}<small>{formatSize(m.size)}</small></span>) : <p>{ollamaOnline ? "Nessun modello ancora installato." : "Avvia Ollama per vedere i modelli disponibili."}</p>}</div>
                    <div className="security-note"><HardDrive size={15}/><span>I progetti sono salvati in IndexedDB nel profilo locale dell'applicazione. Le richieste ai modelli passano solo attraverso il servizio Ollama su 127.0.0.1.</span></div>
                    <div className="reindex-row"><div><strong>Ricostruisci l'indice semantico</strong><small>Rigenera gli embedding di note, capitoli, personaggi e luoghi dopo aver installato il modello di ricerca.</small></div><button className="outline-btn" onClick={() => void rebuildSemanticIndex()} disabled={!ollamaOnline || !embeddingInstalled || busy === "index-rebuild"}>{busy === "index-rebuild" ? <LoaderCircle className="spin" size={15}/> : <RefreshCw size={15}/>} Aggiorna indice</button></div>
                  </div>
                </>
              )}

              {project && <div className="panel backup-panel">
                <div><span className="eyebrow">PORTABILITÀ</span><h3>Backup del tuo lavoro</h3><p>Esporta o importa l'intero progetto, comprese schede, capitoli, note e indice semantico.</p></div>
                <div className="backup-actions"><button className="outline-btn" onClick={() => void exportCurrentProject()}><Download size={15}/> Esporta progetto JSON</button><label className="outline-btn upload-label"><Upload size={15}/> Importa progetto<input type="file" accept=".json,application/json" onChange={e => void importProjectFile(e.target.files?.[0])}/></label><button className="text-btn danger-text" onClick={() => void deleteCurrentProject()}><Trash2 size={14}/> Elimina progetto</button></div>
              </div>}
            </div>
          )}
        </div>

        <footer className="statusbar"><span><span className="status-dot online"/> Tutto salvato localmente</span><span>{project?.name || "Nessun progetto attivo"}</span><span>Sofia Studio · v0.1.0</span></footer>
      </main>

      {createProjectOpen && <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setCreateProjectOpen(false);}}><div className="modal-card"><button className="modal-close icon-btn" onClick={()=>setCreateProjectOpen(false)}><X size={17}/></button><span className="eyebrow">NUOVO UNIVERSO NARRATIVO</span><h2>Da dove comincia la tua storia?</h2><p>Crea uno spazio di lavoro indipendente per raccogliere idee, capitoli e personaggi.</p><label>Nome del progetto<input autoFocus value={projectDraft.name} onChange={e=>setProjectDraft({...projectDraft,name:e.target.value})} placeholder="Es. La città sommersa"/></label><label>Genere<select value={projectDraft.genre} onChange={e=>setProjectDraft({...projectDraft,genre:e.target.value})}><option>Romanzo</option><option>Fantasy</option><option>Fantascienza</option><option>Thriller</option><option>Giallo / Noir</option><option>Horror</option><option>Romance</option><option>Storico</option><option>Memoir</option><option>Altro</option></select></label><label>Premessa narrativa<textarea value={projectDraft.logline} onChange={e=>setProjectDraft({...projectDraft,logline:e.target.value})} placeholder="La storia in poche righe…"/></label><label>Stile o riferimenti<input value={projectDraft.style} onChange={e=>setProjectDraft({...projectDraft,style:e.target.value})} placeholder="Es. realistico, asciutto, gotico…"/></label><button className="primary-btn full-btn" disabled={!projectDraft.name.trim()} onClick={()=>void createProject()}><Plus size={16}/> Crea progetto</button></div></div>}

      {error && <div className="toast error-toast"><CircleAlert size={16}/><span>{error}</span><button onClick={()=>setError("")}><X size={14}/></button></div>}
      {toast && <div className="toast success-toast"><Check size={16}/>{toast}</div>}
    </div>
  );
}

function PageIntro({eyebrow,title,description}:{eyebrow:string;title:string;description:string}) {
  return <div className="page-intro"><span className="eyebrow"><span className="eyebrow-line"/>{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>;
}

function EmptyState({icon,title,text}:{icon:React.ReactNode;title:string;text:string}) {
  return <div className="empty-state"><div>{icon}</div><h3>{title}</h3><p>{text}</p></div>;
}

function IdeaCard({note,onDelete,onCharacter}:{note:IdeaNote;onDelete:()=>void;onCharacter:()=>void}) {
  const kind = ideaKinds.find(k=>k.value===note.kind);
  return <article className="idea-card"><div className="idea-kind">{kind?.icon || "✦"}<span>{kind?.label || note.kind}</span></div><h3>{note.title}</h3><p>{note.content}</p><div className="idea-card-bottom"><div className="idea-tags">{note.tags.map(tag=><span key={tag}>#{tag}</span>)}</div><div className="idea-card-actions">{note.kind==="character"&&<button onClick={onCharacter} title="Crea scheda personaggio"><Users size={14}/></button>}<button onClick={onDelete} title="Elimina appunto"><Trash2 size={14}/></button></div></div></article>;
}

function CharacterEditor({value,setValue,onSave,onCancel,busy}:{value:CharacterSheet;setValue:(v:CharacterSheet)=>void;onSave:()=>void;onCancel:()=>void;busy:boolean}) {
  const field = (key:keyof CharacterSheet,label:string,hint:string,area=false) => <label>{label}{area?<textarea value={String(value[key] ?? "")} onChange={e=>setValue({...value,[key]:e.target.value})} placeholder={hint}/>:<input value={String(value[key] ?? "")} onChange={e=>setValue({...value,[key]:e.target.value})} placeholder={hint}/>}</label>;
  return <div className="panel entity-editor"><div className="entity-editor-head"><div><span className="eyebrow">SCHEDA PERSONAGGIO</span><h3>{value.name || "Nuovo personaggio"}</h3></div><button className="icon-btn" onClick={onCancel}><X size={17}/></button></div><div className="entity-form-grid">{field("name","Nome","Nome e cognome")}{field("role","Ruolo nella storia","Protagonista, antagonista, alleato…")}{field("description","Caratterizzazione","Chi è? Che cosa lo rende unico?",true)}{field("personality","Personalità","Tratti dominanti, contraddizioni, paure…",true)}{field("goal","Desiderio / obiettivo","Che cosa vuole ottenere?",true)}{field("conflict","Conflitto","Ostacolo esterno e conflitto interiore…",true)}{field("appearance","Aspetto","Segni distintivi, abbigliamento, gestualità…",true)}{field("voice","Voce e dialoghi","Lessico, ritmo, tic verbali…",true)}{field("relationships","Relazioni","Legami, alleanze, rivalità…",true)}{field("locations","Luoghi associati","Dove vive, lavora, si sente a casa…",true)}{field("secrets","Segreti","Informazioni note all'autore, non per forza al lettore…",true)}{field("arc","Arco di trasformazione","Come cambia nel corso della storia?",true)}</div><div className="entity-editor-actions"><button className="text-btn" onClick={onCancel}>Annulla</button><button className="primary-btn" onClick={onSave} disabled={!value.name.trim()||busy}>{busy?<LoaderCircle className="spin" size={16}/>:<Save size={16}/>} Salva scheda</button></div></div>;
}

function PlaceEditor({value,setValue,onSave,onCancel,busy}:{value:PlaceSheet;setValue:(v:PlaceSheet)=>void;onSave:()=>void;onCancel:()=>void;busy:boolean}) {
  const field = (key:keyof PlaceSheet,label:string,hint:string) => <label>{label}<textarea value={String(value[key] ?? "")} onChange={e=>setValue({...value,[key]:e.target.value})} placeholder={hint}/></label>;
  return <div className="panel entity-editor"><div className="entity-editor-head"><div><span className="eyebrow">SCHEDA AMBIENTAZIONE</span><h3>{value.name || "Nuovo luogo"}</h3></div><button className="icon-btn" onClick={onCancel}><X size={17}/></button></div><label>Nome del luogo<input value={value.name} onChange={e=>setValue({...value,name:e.target.value})} placeholder="Nome del luogo"/></label><div className="entity-form-grid">{field("description","Descrizione","Com'è fatto questo luogo?")}{field("atmosphere","Atmosfera","Luci, suoni, odori, sensazioni…")}{field("history","Storia e contesto","Origine, eventi, memoria collettiva…")}{field("details","Dettagli ricorrenti","Oggetti, architettura, elementi sensoriali…")}{field("narrativeRole","Funzione narrativa","Perché questo luogo è importante per la storia?")}</div><div className="entity-editor-actions"><button className="text-btn" onClick={onCancel}>Annulla</button><button className="primary-btn" onClick={onSave} disabled={!value.name.trim()||busy}>{busy?<LoaderCircle className="spin" size={16}/>:<Save size={16}/>} Salva luogo</button></div></div>;
}

export default App;
