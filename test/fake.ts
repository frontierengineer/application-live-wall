import type { ActionContext, MethodCallContext, PanelContext, PanelInput, Result, StoreChange, SubscriptionContext, ToastInput } from '../../application';
import { registration as host } from '../host.ts';
import translations from '../translations.json' with { type: 'json' };

// An installation as Live Wall sees it: one store and one host for every screen, the surfaces, and the workers. What
// crosses between them takes a moment, as it does between computers, and is a copy.

const words: Record<string, string> = translations.en;
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const none = { unsubscribe() {} };

interface FakeSurface { id: string; title: string; inputs: PanelInput[] }
interface FakeWorker { id: string; title: string; connected: boolean }

export class FakeInstallation {
  kept = new Map<string, { value: string; revision: number }>();
  surfaces: FakeSurface[] = [];
  workers: FakeWorker[] = [];
  toasts: ToastInput[] = [];
  inDeck = 0;
  writes: string[] = [];
  // What every write answers in place of writing; null writes.
  writing: { ok: false; message: string; retriable: boolean } | null = null;
  // While the host starts it refuses every call; asked counts the subscriptions asked for.
  starting = false;
  asked = 0;
  // Whether the confirm the platform draws is answered yes.
  sure = true;
  latency = 0;
  private revision = 0;
  private followers = new Set<() => void>();
  private watchers = new Set<{ prefix: string; handler: (change: StoreChange) => void }>();

  surface(id: string, title: string, inputs: PanelInput[] = ['pointer', 'keyboard']): this {
    this.surfaces.push({ id, title, inputs });
    return this;
  }

  worker(id: string, title: string, connected = true): this {
    this.workers.push({ id, title, connected });
    return this;
  }

  private async crossed(): Promise<void> {
    await (this.latency === 0 ? Promise.resolve() : new Promise((done) => { setTimeout(done, this.latency); }));
  }

  private changed(key: string, kind: StoreChange['kind']): void {
    for (const { prefix, handler } of this.watchers) if (key.startsWith(prefix)) void this.crossed().then(() => handler({ key, kind }));
  }

  store = {
    getJsonEntry: async (key: string) => {
      await this.crossed();
      const entry = this.kept.get(key);
      return ok(entry ? { value: JSON.parse(entry.value), revision: String(entry.revision) } : null);
    },
    getJson: async (key: string) => {
      await this.crossed();
      return ok(this.kept.has(key) ? JSON.parse(this.kept.get(key)!.value) : null);
    },
    getString: async (key: string) => ok(this.kept.has(key) ? JSON.parse(this.kept.get(key)!.value) : null),
    putJsonEntry: async ({ key, value, revision }: { key: string; value: unknown; revision: string | null }) => {
      await this.crossed();
      if (this.writing) return this.writing;
      const entry = this.kept.get(key);
      const current = entry ? String(entry.revision) : null;
      if (current !== revision) return { ok: false, message: 'It was written since.', retriable: true, detail: { revision: current } };
      this.put(key, value);
      return ok({ revision: String(this.revision) });
    },
    putString: async ({ key, value }: { key: string; value: string }) => { this.put(key, value); return ok(undefined); },
    delete: async (key: string) => {
      await this.crossed();
      if (this.kept.delete(key)) this.changed(key, 'deleted');
      return ok(undefined);
    },
    list: async (prefix: string) => ok([...this.kept.keys()].filter((key) => key.startsWith(prefix)).sort()),
    watch: (prefix: string, handler: (change: StoreChange) => void) => {
      const watcher = { prefix, handler };
      this.watchers.add(watcher);
      return { unsubscribe: () => { this.watchers.delete(watcher); } };
    },
  };

  put(key: string, value: unknown): void {
    this.kept.set(key, { value: JSON.stringify(value), revision: ++this.revision });
    this.writes.push(key);
    this.changed(key, 'written');
  }

  base() {
    const answers = ({ id, title }: FakeSurface, inputs: PanelInput[]) => ({ id, type: 'workstation', title: () => title, language: () => 'en', inputs: () => inputs });
    return {
      applicationId: 'github.com/frontierengineer/application-live-wall',
      store: this.store,
      translate: (token: string, values: Record<string, string | number> = {}) => (words[token] ?? `no words for ${token}`).replace(/\{([a-z]\w*)\}/g, (whole: string, name: string) => (name in values ? String(values[name]) : whole)),
      logger: { warn: async () => {} },
      surfaces: {
        // As Frontier answers: in the list no screen has its inputs, and asked for alone it has.
        list: async () => ok(this.surfaces.map((each) => answers(each, []))),
        get: async (surfaceId: string) => { const found = this.surfaces.find((each) => each.id === surfaceId)!; return ok(answers(found, found.inputs)); },
        onChanged: () => none,
      },
      workers: { list: async () => ok(this.workers.map(({ id, title, connected }) => ({ id, title: () => title, isConnected: () => connected }))), onChanged: () => none },
      toasts: { show: async (toast: ToastInput) => { this.toasts.push(toast); return ok(undefined); } },
      modals: { confirm: async () => ok(this.sure) },
      panels: { inDeck: async () => ok(Array.from({ length: this.inDeck }, () => ({}))) },
    };
  }

  call(methodId: 'describe' | 'report-load', input: Record<string, unknown>) {
    return host.methods[methodId].call(this.base() as unknown as MethodCallContext, input);
  }

  async follow(input: Record<string, unknown>, handler: (message: never) => void) {
    this.asked += 1;
    if (this.starting) return { ok: false as const, unavailable: true as const, message: 'Live Wall is not ready.' };
    const ends: (() => void)[] = [];
    let ended = false;
    const context = { ...this.base(), subscription: {
      publish: async (message: unknown) => {
        if (ended) return { ok: false, message: 'The subscription ended.', retriable: false };
        await this.crossed();
        handler(structuredClone(message) as never);
        return ok(undefined);
      },
      end: () => {},
      onEnd: (callback: () => void) => { ends.push(callback); return none; },
    } } as unknown as SubscriptionContext<Record<string, unknown>>;
    const answered = await host.methods['follow-wall'].subscribe(context, input);
    if (answered) return answered;
    let lost: (failure: { ok: false; message: string; retriable: boolean }) => void = () => {};
    const leave = (): void => { if (ended) return; ended = true; this.followers.delete(lose); for (const end of ends) end(); };
    const lose = (): void => { leave(); lost({ ok: false, message: 'The connection dropped.', retriable: true }); };
    this.followers.add(lose);
    return ok({ unsubscribe: leave, onLost: (handler: typeof lost) => { lost = handler; } });
  }

  // Every subscription to the host is lost at once, as when the Host starts again, and each subscriber is told so.
  lose(): void {
    for (const lose of [...this.followers]) lose();
  }

  panel(surfaceId: string): PanelContext {
    const base = this.base();
    const { id, title, inputs } = this.surfaces.find((surface) => surface.id === surfaceId)!;
    return {
      ...base,
      currentSurface: { id, type: 'workstation', title: () => title, language: () => 'en', inputs: () => inputs },
      methods: { subscribe: (_applicationId: string, _methodId: string, input: Record<string, unknown>, handler: (message: never) => void) => this.follow(input, handler) },
    } as unknown as PanelContext;
  }

  action(surfaceId: string, sessionId: string | null = null): ActionContext {
    return { ...this.panel(surfaceId), sessionId } as unknown as ActionContext;
  }
}
