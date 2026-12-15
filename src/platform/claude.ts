// Everything that touches the Claude artifact runtime: sign-in, storage and the model.
import type { CoachProvider } from '../core/coach.ts';
import type { Collections, Name, Store } from '../core/store.ts';

interface Snap { id: string; data(): Record<string, unknown> | undefined }
interface Doc { set(d: object): Promise<void>; delete(): Promise<void> }
interface Db { collection(path: string): { get(): Promise<{ docs: Snap[] }>; doc(id: string): Doc } }
interface Sample { json(input: string, o?: { signal?: AbortSignal }): Promise<unknown> }
interface Runtime { use(name: string): Promise<unknown> }

const runtime = () => (window as unknown as { claude?: Runtime }).claude;

export async function connectCoach(): Promise<CoachProvider | null> {
  const sample = (await runtime()?.use('sample')) as Sample | null | undefined;
  return sample ? { json: (prompt, signal) => sample.json(prompt, { signal }) } : null;
}

/** Saves in this browser only. Used in development and when the artifact store is out of reach. */
class BrowserStore implements Store {
  readonly durable = false;
  private memory = new Map<string, string>();
  private read(key: string) { try { return localStorage.getItem(key); } catch { return this.memory.get(key) ?? null; } }
  private load<N extends Name>(name: N): Record<string, Collections[N]> {
    try { return JSON.parse(this.read(`chess-coach/${name}`) ?? '{}'); } catch { return {}; }
  }
  async all<N extends Name>(name: N) { return Object.values(this.load(name)); }
  async put<N extends Name>(name: N, item: Collections[N]) {
    this.write(name, { ...this.load(name), [idOf(item)]: item });
  }
  async remove(name: Name, id: string) {
    const { [id]: _, ...rest } = this.load(name);
    this.write(name, rest);
  }
  private write(name: Name, items: object) {
    const text = JSON.stringify(items);
    this.memory.set(`chess-coach/${name}`, text);
    try { localStorage.setItem(`chess-coach/${name}`, text); } catch { /* memory keeps it for this visit */ }
  }
}

const idOf = (item: Collections[Name]) => item.id;

/** The artifact database, under the viewer's private path. Writes to one document never overlap. */
class ArtifactStore implements Store {
  readonly durable = true;
  private writes = new Map<string, Promise<void>>();
  private db: Db;
  private user: string;
  constructor(db: Db, user: string) { this.db = db; this.user = user; }
  private list(name: Name) { return this.db.collection(`data/users/${this.user}/lists/${name}`); }
  async all<N extends Name>(name: N) {
    const { docs } = await this.list(name).get();
    return docs.map((d) => structuredClone(d.data())).filter((d) => !!d) as unknown as Collections[N][];
  }
  put<N extends Name>(name: N, item: Collections[N]): Promise<void> {
    // Plain JSON only: this also drops undefined fields.
    const body = JSON.parse(JSON.stringify(item)) as object;
    return this.write(name, idOf(item), (doc) => doc.set(body));
  }
  remove(name: Name, id: string) { return this.write(name, id, (doc) => doc.delete()); }
  private write(name: Name, id: string, act: (doc: Doc) => Promise<void>): Promise<void> {
    const key = `${name}/${id}`;
    const next = (this.writes.get(key) ?? Promise.resolve()).catch(() => {}).then(() => act(this.list(name).doc(id)));
    this.writes.set(key, next);
    return next;
  }
}

export async function openStore(): Promise<Store> {
  const rt = runtime();
  if (!rt) return new BrowserStore();
  const [db, user] = (await Promise.all([rt.use('db'), rt.use('user')])) as [Db | null, { id(): Promise<string | null> } | null];
  const id = await user?.id();
  return db && id ? new ArtifactStore(db, id) : new BrowserStore();
}
