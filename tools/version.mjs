import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { releaseVersion, validateVersion } from './release-version.mjs';
const packageFile = fileURLToPath(new URL('../package.json',import.meta.url));
const pkg = JSON.parse(readFileSync(packageFile,'utf8'));
let version = pkg.version;
if (process.argv.includes('--ci')) {
  version = releaseVersion(pkg.version,process.env.GITHUB_RUN_NUMBER);
} else if (process.argv.includes('--version')) version = process.argv[process.argv.indexOf('--version')+1];
validateVersion(version);
pkg.version=version; writeFileSync(packageFile,JSON.stringify(pkg,null,2)+'\n');
const lockFile = fileURLToPath(new URL('../package-lock.json',import.meta.url));
try { const lock=JSON.parse(readFileSync(lockFile,'utf8'));lock.version=version;if(lock.packages?.[''])lock.packages[''].version=version;writeFileSync(lockFile,JSON.stringify(lock,null,2)+'\n'); }
catch(error) { if(error.code!=='ENOENT')throw error; }
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,`version=${version}\ntag=v${version}\n`);
console.log(version);
