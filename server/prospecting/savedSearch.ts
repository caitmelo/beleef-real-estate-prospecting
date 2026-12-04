import fs from "node:fs";
import path from "node:path";
import { canonicalSuburb } from "../../shared/suburbs";

export interface SavedSearch {
  suburbs: string[];
  includeSurrounding: boolean;
}

export const EMPTY_SEARCH: SavedSearch = {
  suburbs: [],
  includeSurrounding: false,
};

export interface SearchStore {
  get(): Promise<SavedSearch>;
  save(search: SavedSearch): Promise<void>;
}

export function normaliseSearch(input: unknown): SavedSearch {
  const body =
    input && typeof input === "object"
      ? (input as Record<string, unknown>)
      : {};
  const raw = Array.isArray(body.suburbs) ? body.suburbs : [];
  const suburbs: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const name = canonicalSuburb(item);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    suburbs.push(name);
  }
  return {
    suburbs,
    includeSurrounding: body.includeSurrounding === true,
  };
}

export function createMemorySearch(
  initial: SavedSearch = EMPTY_SEARCH
): SearchStore {
  let current = initial;
  return {
    async get() {
      return current;
    },
    async save(search) {
      current = search;
    },
  };
}

export function createFileSearch(filePath: string): SearchStore {
  return {
    async get() {
      try {
        const raw = await fs.promises.readFile(filePath, "utf8");
        return normaliseSearch(JSON.parse(raw));
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") return EMPTY_SEARCH;
        throw error;
      }
    },
    async save(search) {
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp`;
      await fs.promises.writeFile(tmp, JSON.stringify(search, null, 2));
      await fs.promises.rename(tmp, filePath);
    },
  };
}
