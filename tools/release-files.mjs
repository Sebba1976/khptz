export function supportingFiles(version) {
  return [
    { source:'org.thirlmere.khstudio.streamDeckPlugin', asset:'org.thirlmere.khstudio.streamDeckPlugin' },
    { source:'KH Studio - Presets.streamDeckProfile', asset:'KH-Studio-Presets.streamDeckProfile' },
    { source:'KH Studio - PTZ.streamDeckProfile', asset:'KH-Studio-PTZ.streamDeckProfile' },
    { source:`KH-Studio-${version}-Windows.zip`, asset:`KH-Studio-${version}-Windows.zip` }
  ];
}
export function releaseFiles(version) {
  return [...supportingFiles(version).map(file=>file.asset),`KH-Studio-${version}-Setup.exe`].sort();
}
