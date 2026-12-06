import { InputFormat } from "../types";

export function randInt(l: number, r: number) {
  const len = r - l + 1;
  return Math.floor(Math.random() * len) + l;
}

export function clamp(x: number, l: number, r: number) {
  return Math.max(l, Math.min(x, r));
}

export function isInteger(s: string) {
  return parseInt(s).toString() === s;
}

// Internal ownership is delimited metadata; user rho/dot characters are data.
const NODE_PREFIX = /^\u0001age:([pe]):(\d+):/;
export function padNode(u: string, testCaseNumber: number, inputFormat: InputFormat) {
  return `\u0001age:${inputFormat === "parentChild" ? "p" : "e"}:${testCaseNumber}:${JSON.stringify(u)}`;
}
export function getHiddenPrefix(u: string) { return NODE_PREFIX.exec(u)?.[0] ?? ""; }
export function stripNode(u: string) {
  const prefix = getHiddenPrefix(u);
  if (!prefix) return u;
  try { const value: unknown = JSON.parse(u.slice(prefix.length)); return typeof value === "string" ? value : u; }
  catch { return u; }
}
export function getTestCase(u: string) { return Number(NODE_PREFIX.exec(u)?.[2] ?? 0); }
export function sortNodes(nodes: string[], toStrip: boolean = true) {
  const sorted = [...nodes].sort((a, b) => {
    const x = stripNode(a), y = stripNode(b), xi = isInteger(x), yi = isInteger(y);
    if (xi && yi) return Number(x) - Number(y) || a.localeCompare(b);
    if (xi !== yi) return xi ? -1 : 1;
    return x < y ? -1 : x > y ? 1 : a.localeCompare(b);
  });
  return toStrip ? sorted.map(stripNode) : sorted;
}

export function getDefaultGraph() {
  return {
    nodes: new Array<string>(),
    adj: new Map<string, string[]>(),
    rev: new Map<string, string[]>(),
    edges: new Array<string>(),
    edgeLabels: new Map<string, string>(),
    nodeLabels: new Map<string, string>(),
  };
}

export function getIdealCurvature(edgeIdx: number) {
  let ans = Math.floor((edgeIdx + 1) / 2);
  if (edgeIdx % 2 == 1) {
    ans *= -1;
  }
  return ans;
}
