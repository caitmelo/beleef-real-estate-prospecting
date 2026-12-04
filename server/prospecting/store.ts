import fs from "node:fs";
import path from "node:path";
import type { ProspectRun } from "../../shared/prospecting";

export interface RunStore {
  list(): Promise<ProspectRun[]>;
  save(run: ProspectRun): Promise<void>;
  latest(): Promise<ProspectRun | null>;
}

const MAX_RUNS = 60;

export function createMemoryStore(initial: ProspectRun[] = []): RunStore {
  const runs = [...initial];
  return {
    async list() {
      return [...runs];
    },
    async save(run) {
      runs.unshift(run);
      if (runs.length > MAX_RUNS) runs.length = MAX_RUNS;
    },
    async latest() {
      return runs[0] ?? null;
    },
  };
}

export function createFileStore(filePath: string): RunStore {
  let queue: Promise<void> = Promise.resolve();

  async function read(): Promise<ProspectRun[]> {
    try {
      const raw = await fs.promises.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as { runs?: ProspectRun[] };
      return Array.isArray(parsed.runs) ? parsed.runs : [];
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return [];
      throw error;
    }
  }

  function write(runs: ProspectRun[]): Promise<void> {
    const task = queue.then(async () => {
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp`;
      await fs.promises.writeFile(
        tmp,
        JSON.stringify({ version: 1, runs }, null, 2)
      );
      await fs.promises.rename(tmp, filePath);
    });
    queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  return {
    async list() {
      await queue;
      return read();
    },
    async save(run) {
      const current = await read();
      const runs = [run, ...current.filter(item => item.id !== run.id)].slice(
        0,
        MAX_RUNS
      );
      await write(runs);
    },
    async latest() {
      const runs = await read();
      return runs[0] ?? null;
    },
  };
}
