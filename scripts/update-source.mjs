// Adds a release to the SideStore / AltStore source file (altstore/source.json).
// Newest version first: SideStore compares the first entry with the installed app.
//
// Usage: node scripts/update-source.mjs <version> <buildNumber> <ipaSizeBytes> <downloadURL> [date]
import { readFileSync, writeFileSync } from 'node:fs';

const [version, buildVersion, size, downloadURL, date = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
if (!version || !buildVersion || !size || !downloadURL) {
  console.error('usage: update-source.mjs <version> <buildNumber> <ipaSizeBytes> <downloadURL> [date]');
  process.exit(1);
}

const path = 'altstore/source.json';
const source = JSON.parse(readFileSync(path, 'utf8'));
const app = source.apps.find((a) => a.bundleIdentifier === 'dev.heimdall.nightfab');
if (!app) throw new Error('Nightfab app missing from source.json');

app.versions = app.versions.filter((v) => !(v.version === version && v.buildVersion === buildVersion));
app.versions.unshift({
  version,
  buildVersion,
  date,
  localizedDescription: `Nightfab ${version} (build ${buildVersion}).`,
  downloadURL,
  size: Number(size),
  minOSVersion: '16.0',
});

writeFileSync(path, JSON.stringify(source, null, 2) + '\n');
console.log(`source.json: added ${version} (${buildVersion})`);
