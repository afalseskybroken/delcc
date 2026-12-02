// Interactive graph budgets are checked before parsing and before engine publication.
export const MAX_GRAPH_NODES = 1_000;
export const MAX_GRAPH_EDGES = 5_000;
export const MAX_GRAPH_TEXT = 512 * 1024;
export function graphInputProblem(...values: string[]): string | null {
  if (values.reduce((n, s) => n + s.length, 0) > MAX_GRAPH_TEXT) return "Graph input exceeds 512 KiB.";
  let bytes = 0;
  for (const value of values) for (const character of value) {
    const point = character.codePointAt(0)!;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
    if (bytes > MAX_GRAPH_TEXT) return "Graph input exceeds 512 KiB.";
  }
  let tokens = 0;
  for (const value of values) {
    for (const match of value.matchAll(/[^\s,\[\]]+/g)) {
      if (++tokens > MAX_GRAPH_EDGES * 3 + MAX_GRAPH_NODES) return "Graph input exceeds the work budget.";
      if (match[0].length > 128) return "Graph identifiers and labels must be at most 128 characters.";
    }
  }
  return null;
}
export function graphSizeProblem(nodes: number, edges: number): string | null {
  return nodes > MAX_GRAPH_NODES || edges > MAX_GRAPH_EDGES
    ? `Graph limit: ${MAX_GRAPH_NODES} vertices and ${MAX_GRAPH_EDGES} edges.` : null;
}
