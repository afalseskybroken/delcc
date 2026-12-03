// delcc version-consistency gate: all seven version-carrying files must carry the
// same strict-semver version, and README's "What works (v…)" line must carry the same
// version in the human release-name spelling. Exists because README drifted for
// twenty-one bumps (0.2.2a → 0.2.22a) while the manifests moved — checks don't drift.
// v[BREAKING].[NON_BREAKING].[TWEAK][MATURITY] + channel tag → machine `X.Y.Z-tag`;
// name carries the scheme verbatim: `v0.2.23a-alpha` (README §Versioning).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (msg) => { console.error(`lint-versions: ${msg}`); process.exit(1); };

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const cargo = fs.readFileSync(path.join(root, 'src-tauri/Cargo.toml'), 'utf8');
const npmLock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const cargoLock = fs.readFileSync(path.join(root, 'src-tauri/Cargo.lock'), 'utf8');

const machine = pkg.version;
const m = /^(\d+)\.(\d+)\.(\d+)-([a-z]+)$/.exec(machine);
if (!m) fail(`package.json version "${machine}" is not strict semver with a channel tag (X.Y.Z-tag)`);
const [, breaking, wave, tweak, maturity] = m;

const cargoVersion = /^version\s*=\s*"([^"]+)"/m.exec(cargo)?.[1];
if (cargoVersion !== machine) fail(`Cargo.toml version ${JSON.stringify(cargoVersion)} != package.json ${JSON.stringify(machine)}`);
if (conf.version !== machine) fail(`tauri.conf.json version ${JSON.stringify(conf.version)} != package.json ${JSON.stringify(machine)}`);
if (npmLock.version !== machine) fail(`package-lock.json top-level version ${JSON.stringify(npmLock.version)} != package.json ${JSON.stringify(machine)}`);
if (npmLock.packages?.['']?.version !== machine) fail(`package-lock.json root package version ${JSON.stringify(npmLock.packages?.['']?.version)} != package.json ${JSON.stringify(machine)}`);
const appEntries = cargoLock.split(/^\[\[package\]\]\s*$/m)
  .filter(block => /^name\s*=\s*"delcc-app"\s*$/m.test(block));
if (appEntries.length !== 1) fail('Cargo.lock must contain exactly one delcc-app package entry');
const lockedVersion = /^version\s*=\s*"([^\"]+)"/m.exec(appEntries[0])?.[1];
if (lockedVersion !== machine) fail(`Cargo.lock delcc-app version ${JSON.stringify(lockedVersion)} != package.json ${JSON.stringify(machine)}`);

// human release-name spelling inside the parentheses: 0.2.23a-alpha (the `v` prefix
// is consumed by the heading regex below — keep this value prefix-free to match)
const name = `${breaking}.${wave}.${tweak}${maturity[0]}-${maturity}`;
const readmeEn = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const readmeVi = fs.readFileSync(path.join(root, 'README.vi.md'), 'utf8');
const headingEn = /^## What works \(v([^)]+)\)/m.exec(readmeEn)?.[1];
const headingVi = /^## [^\n]*\(v([^)]+)\)/m.exec(readmeVi)?.[1];
if (headingEn !== name) fail(`README.md "What works (…)" says ${JSON.stringify(headingEn)}, expected ${JSON.stringify(name)} — update the heading when bumping`);
if (headingVi !== name) fail(`README.vi.md features heading says ${JSON.stringify(headingVi)}, expected ${JSON.stringify(name)} — update the heading when bumping`);

console.log(`lint-versions: OK — machine ${machine}, release name ${name} in README ×2, SPDX ${pkg.license}`);
