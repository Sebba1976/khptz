export function validateVersion(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version) || version.split('.').some(n=>Number(n)>65535)) throw Error('Use a three-part version with components 0–65535');
  return version;
}
export function releaseVersion(base, runNumber) {
  validateVersion(base);
  const run = Number(runNumber);
  if (!Number.isSafeInteger(run) || run < 1) throw Error('GITHUB_RUN_NUMBER must be a positive integer');
  const [major,minor,patch] = base.split('.').map(Number);
  return validateVersion(`${major}.${minor}.${patch+run}`);
}
