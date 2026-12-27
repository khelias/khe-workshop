// The lists and numbers of a part's layout.scad, each JSON on a line of its own, as scripts/workshop.py `scad_lists` reads them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const read = (id, name) => readFileSync(join(import.meta.dirname, '..', '..', 'parts', id, name), 'utf8');
export const scadLists = (id) => Object.fromEntries([...read(id, 'layout.scad').matchAll(/^(\w+) = (.*);$/gm)].map(([, name, list]) => [name, JSON.parse(list)]));
