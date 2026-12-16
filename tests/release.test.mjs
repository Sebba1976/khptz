import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseVersion, validateVersion } from '../tools/release-version.mjs';
import { releaseFiles } from '../tools/release-files.mjs';
test('each workflow run receives a distinct version without a bot commit',()=>{
  assert.equal(releaseVersion('0.1.0',1),'0.1.1');
  assert.equal(releaseVersion('0.1.0',2),'0.1.2');
  assert.equal(releaseVersion('1.4.7',100),'1.4.107');
});
test('manual minor changes and Elgato version limits are respected',()=>{
  assert.equal(releaseVersion('0.2.0',9),'0.2.9');
  assert.throws(()=>releaseVersion('0.1.65535',1),/65535/);
  assert.throws(()=>validateVersion('0.1.0-beta'),/three-part/);
});
test('missing or malformed workflow numbers cannot create misleading releases',()=>{
  for(const run of [undefined,0,-1,1.5,'bad'])assert.throws(()=>releaseVersion('0.1.0',run),/positive integer/);
});
test('GitHub asset names remain unchanged when uploaded, so checksum filenames match',()=>{
  const files=releaseFiles('0.1.9');
  assert.equal(files.length,5);assert.equal(new Set(files).size,5);
  for(const file of files)assert.match(file,/^[A-Za-z0-9._-]+$/);
  assert.ok(files.includes('KH-Studio-Presets.streamDeckProfile'));
  assert.ok(files.includes('KH-Studio-PTZ.streamDeckProfile'));
});
