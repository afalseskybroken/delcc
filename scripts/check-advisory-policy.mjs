import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Blocking policy: production high/critical. Low/moderate remain reviewable output.
// There is no asserted historical vulnerability baseline.
export function assessAdvisories(report, npmExit = 0) {
  if (!report || report.auditReportVersion !== 2 || report.error) return { ok: false, reason: "audit service failed or returned an unsupported report" };
  const counts = report.metadata?.vulnerabilities;
  if (!counts || !["info", "low", "moderate", "high", "critical", "total"].every(key => Number.isSafeInteger(counts[key]) && counts[key] >= 0)) {
    return { ok: false, reason: "audit response has no complete severity counts" };
  }
  if (counts.total !== counts.info + counts.low + counts.moderate + counts.high + counts.critical) return { ok: false, reason: "audit severity counts are inconsistent" };
  if (counts.high || counts.critical) return { ok: false, reason: `production advisories: ${counts.high} high, ${counts.critical} critical` };
  if (npmExit !== 0) return { ok: false, reason: `npm audit did not complete successfully (exit ${npmExit})` };
  return { ok: true, reason: `production high/critical gate passed; ${counts.low} low and ${counts.moderate} moderate require review, not an invented no-growth baseline` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [file, exit = "0"] = process.argv.slice(2);
    if (!file || !/^\d+$/.test(exit)) throw new Error("usage: check-advisory-policy.mjs audit.json [npm-exit-status]");
    const result = assessAdvisories(JSON.parse(fs.readFileSync(file, "utf8")), Number(exit));
    console.log(`advisory policy: ${result.reason}`);
    if (!result.ok) process.exitCode = 1;
  } catch (error) { console.error(`advisory policy: ${error.message}`); process.exitCode = 1; }
}
