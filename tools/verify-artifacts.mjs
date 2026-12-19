import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { VERSION } from '../src/version.mjs';
import { releaseFiles } from './release-files.mjs';
const dist=new URL('../dist/',import.meta.url);
const required=releaseFiles(VERSION);
const files=readdirSync(dist);
for(const name of required)assert.ok(files.includes(name),`Missing ${name}`);
const executable=readFileSync(new URL(`KH-Studio-${VERSION}-Setup.exe`,dist));assert.equal(executable.subarray(0,2).toString(),'MZ');assert.ok(executable.length>1000000,'Installer is unexpectedly small');
assert.match(readFileSync(new URL('win-unpacked/resources/app/tools/close-obs.ps1',dist),'utf8'),/PostMessage/,'Packaged clean-shutdown helper is missing');
assert.equal(createHash('sha256').update(readFileSync(new URL('win-unpacked/resources/app/assets/VBCABLE_Driver_Pack46.zip',dist))).digest('hex'),'bc44e8974191a5a2427d6c979e2dab08dbb09925f3f435dfa2f0ba3e45b6eb90','Bundled driver differs from the original verified vendor package');
assert.ok(readFileSync(new URL('win-unpacked/resources/app/tools/audio-devices.ps1',dist),'utf8').includes('EnumAudioEndpoints'));
const manifest=JSON.parse(readFileSync(new URL('../release/org.thirlmere.khstudio.sdPlugin/manifest.json',import.meta.url),'utf8'));
assert.equal(manifest.Version,VERSION+'.0');
const sums=readFileSync(new URL('SHA256SUMS.txt',dist),'utf8').trim().split('\n');
for(const line of sums){const match=/^([a-f0-9]{64})  (.+)$/.exec(line);assert.ok(match,'Invalid checksum line');assert.equal(createHash('sha256').update(readFileSync(new URL(match[2],dist))).digest('hex'),match[1]);}
assert.equal(sums.length,required.length);console.log(`PASS release artifacts and SHA256: ${VERSION}`);
