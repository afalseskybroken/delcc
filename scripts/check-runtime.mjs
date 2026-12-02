import { fileURLToPath } from "node:url";
import path from "node:path";
import * as nodeModule from "node:module";

// node:module.stripTypeScriptTypes was added to the Node 22 line in 22.13.0.
export const MIN_NODE = "22.13.0";
export const NODE_ENGINES = "^22.13.0 || >=24.0.0";
export function supportedNode(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) return false;
  const actual = match.slice(1).map(Number), minimum = MIN_NODE.split(".").map(Number);
  if (actual[0] >= 24) return true;
  if (actual[0] !== 22) return false;
  for (let i = 0; i < minimum.length; i++) {
    if (actual[i] !== minimum[i]) return actual[i] > minimum[i];
  }
  return true;
}
export function supportedRuntime(version, typeStripper) {
  return supportedNode(version) && typeof typeStripper === "function";
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!supportedRuntime(process.versions.node, nodeModule.stripTypeScriptTypes)) {
    console.error(`runtime: Node ${NODE_ENGINES} with node:module.stripTypeScriptTypes required; found ${process.versions.node}`);
    process.exitCode = 1;
  } else console.log(`runtime: Node ${process.versions.node} matches ${NODE_ENGINES}; stripTypeScriptTypes available`);
}
