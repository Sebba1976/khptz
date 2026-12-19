export function supportingFiles(version) {
  return [
    { source:'org.thirlmere.khstudio.streamDeckPlugin', asset:'org.thirlmere.khstudio.streamDeckPlugin' },
    { source:'KH Studio.streamDeckProfile', asset:'KH-Studio.streamDeckProfile' },
    { source:`KH-Studio-${version}-Windows.zip`, asset:`KH-Studio-${version}-Windows.zip` }
  ];
}
export function releaseFiles(version) {
  return [...supportingFiles(version).map(file=>file.asset),`KH-Studio-${version}-Setup.exe`].sort();
}
