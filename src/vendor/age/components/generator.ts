import { Randomizer } from "../types";
import { isInteger } from "./utils";
import { randInt } from "./utils";

// Bounded O(n+m) generation, with parallel edges allowed as in the original.
// Connected/tree mode samples a random spanning tree; no uniform-tree claim is made.
function generatorSize(config: Randomizer): number {
  const n = Number(config.nodeCount);
  if (!isInteger(config.nodeCount) || !Number.isSafeInteger(n) || n < 0 || n > 1_000) throw Error("n must be an integer between 0 and 1000.");
  return n;
}
export function generateRandomGraph(config: Randomizer): Array<number[]> {
  const n = generatorSize(config);
  const m = config.tree ? Math.max(0, n - 1) : Number(config.edgeCount);
  if ((!config.tree && !isInteger(config.edgeCount)) || !Number.isSafeInteger(m) || m < 0 || m > 5_000) throw Error("m must be an integer between 0 and 5000.");
  if (n < 2 && m > 0) throw Error("too many edges!");
  if (config.connected && n > 0 && m < n - 1) throw Error("insufficient edges!");
  if (!Number.isSafeInteger(config.indexing)) throw Error("invalid indexing");
  const ans: number[][] = [];
  if ((config.connected || config.tree) && n > 1) {
    const vertices = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = randInt(0, i); [vertices[i], vertices[j]] = [vertices[j], vertices[i]]; }
    for (let i = 1; i < n; i++) ans.push([vertices[i] + config.indexing, vertices[randInt(0, i - 1)] + config.indexing]);
  }
  while (ans.length < m) {
    const u = randInt(0, n - 1);
    const candidate = randInt(0, n - 2);
    const v = candidate >= u ? candidate + 1 : candidate;
    ans.push([u + config.indexing, v + config.indexing]);
  }
  return ans;
}

export function generateRandomNodeLabels(
  randomizerConfig: Randomizer,
): string {
  if (
    !isInteger(randomizerConfig.nodeLabelMin) ||
    !isInteger(randomizerConfig.nodeLabelMax)
  ) {
    throw Error(`invalid node label range`);
  }

  const l = parseInt(randomizerConfig.nodeLabelMin);
  const r = parseInt(randomizerConfig.nodeLabelMax);

  if (r < l) {
    throw Error(`invalid node label range`);
  }

  const n = generatorSize(randomizerConfig);
  const ans = new Array<number>();

  for (let i = 0; i < n; i++) {
    ans.push(randInt(l, r));
  }

  return ans.join(" ");
}
