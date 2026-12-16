import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { VERSION } from '../src/version.mjs';
const dist=new URL('../dist/',import.meta.url);
const required=[`KH-Studio-${VERSION}-Setup.exe`,`KH-Studio-${VERSION}-Windows.zip`,'org.thirlmere.khstudio.streamDeckPlugin','KH Studio - 15 Key.streamDeckProfile'];
const files=readdirSync(dist);
for(const name of required)assert.ok(files.includes(name),`Missing ${name}`);
const executable=readFileSync(new URL(required[0],dist));assert.equal(executable.subarray(0,2).toString(),'MZ');assert.ok(executable.length>1000000,'Installer is unexpectedly small');
const manifest=JSON.parse(readFileSync(new URL('../release/org.thirlmere.khstudio.sdPlugin/manifest.json',import.meta.url),'utf8'));
assert.equal(manifest.Version,VERSION+'.0');
const sums=readFileSync(new URL('SHA256SUMS.txt',dist),'utf8').trim().split('\n');
for(const line of sums){const match=/^([a-f0-9]{64})  (.+)$/.exec(line);assert.ok(match,'Invalid checksum line');assert.equal(createHash('sha256').update(readFileSync(new URL(match[2],dist))).digest('hex'),match[1]);}
assert.equal(sums.length,required.length);console.log(`PASS release artifacts and SHA256: ${VERSION}`);
