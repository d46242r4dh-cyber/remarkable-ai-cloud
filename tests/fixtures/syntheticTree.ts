// SYNTHETIC folder trees for Stage 1C-4 discovery and selection tests.
// Identifiers are generated (00000000-0000-4000-8000-<n>), never real tablet IDs.
// Field names follow the Stage 1B root-listing observation; nested listing
// formats are UNVERIFIED and modelled on the root listing.

import type { IncomingMessage, ServerResponse } from 'node:http';

/** Synthetic identifier number n (1..2^48). */
export function sid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export const STAMP = '2026-01-01T00:00:00.000Z';

export type Raw = Record<string, unknown>;

export function folder(n: number, parent: number | null, name = `Synthetic Folder ${n}`): Raw {
  return { ID: sid(n), Type: 'CollectionType', VisibleName: name, VissibleName: name, Parent: parent === null ? '' : sid(parent), ModifiedClient: STAMP, Bookmarked: false };
}

export function doc(n: number, parent: number | null, name = `Synthetic Notebook ${n}`): Raw {
  return { ID: sid(n), Type: 'DocumentType', VisibleName: name, VissibleName: name, Parent: parent === null ? '' : sid(parent), ModifiedClient: STAMP, Bookmarked: false };
}

/** Listings keyed by folder number (null = root). */
export type Tree = Map<number | null, Raw[]>;

/**
 * Mock handler serving a tree at /documents/ and at the nested form given.
 * Unknown paths return 404. `onRequest` runs before answering (e.g. to abort).
 */
export function treeHandler(
  tree: Tree,
  form: 'trailing-slash' | 'no-slash',
  onRequest?: (url: string) => void | Promise<void>,
): (req: IncomingMessage, res: ServerResponse) => void {
  const routes = new Map<string, Raw[]>();
  for (const [key, entries] of tree) {
    const path = key === null ? '/documents/' : form === 'trailing-slash' ? `/documents/${sid(key)}/` : `/documents/${sid(key)}`;
    routes.set(path, entries);
  }
  return (req, res) => {
    void (async () => {
      await onRequest?.(req.url ?? '');
      const body = routes.get(req.url ?? '');
      if (body === undefined) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end('[]');
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    })();
  };
}

/**
 * A chain root -> folder 1 -> folder 2 -> ... -> folder depth, with one
 * document (number 1000 + depth) in the deepest folder (or the root for depth 0).
 */
export function chainTree(depth: number): Tree {
  const tree: Tree = new Map();
  for (let level = 0; level <= depth; level++) {
    const here = level === 0 ? null : level;
    const entries: Raw[] = [];
    if (level < depth) entries.push(folder(level + 1, here));
    else entries.push(doc(1000 + depth, here, 'Synthetic Target'));
    tree.set(here, entries);
  }
  return tree;
}
