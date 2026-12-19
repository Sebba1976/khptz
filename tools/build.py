"""Build the versioned Stream Deck plugin and a source/portable bundle."""
from pathlib import Path
import json, os, re, shutil, stat, struct, subprocess, zipfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
VERSION = PACKAGE['version']
if not re.fullmatch(r'\d+\.\d+\.\d+', VERSION) or any(int(n) > 65535 for n in VERSION.split('.')):
    raise SystemExit('Version must have three numeric components in the range 0-65535')
RELEASE = ROOT / 'release'
PLUGIN = RELEASE / 'org.thirlmere.khstudio.sdPlugin'
RELEASE.mkdir(exist_ok=True)
subprocess.run(['python',str(ROOT/'tools/prepare-vbcable.py')],check=True)
if PLUGIN.exists():
    if PLUGIN.resolve().parent != RELEASE.resolve() or PLUGIN.resolve().name != PLUGIN.name:
        raise SystemExit('Refusing to clean a plugin staging directory outside release/')
    def remove_readonly(function, path, error):
        if not isinstance(error, PermissionError):
            raise error
        os.chmod(path, stat.S_IWRITE)
        function(path)
    shutil.rmtree(PLUGIN, onexc=remove_readonly)
PLUGIN.mkdir()
for name in ['src', 'web', 'remote', 'icons']:
    shutil.copytree(ROOT / name, PLUGIN / name, ignore=shutil.ignore_patterns('app.ico','shutdown.ico'))
for name in ['property-inspector.html', 'inspector.js']:
    shutil.copy2(ROOT / name, PLUGIN / name)
(PLUGIN / 'tools').mkdir()
for dependency in ['node-forge','qrcode-generator','nodemailer','fflate']:
    shutil.copytree(ROOT / 'node_modules' / dependency, PLUGIN / 'node_modules' / dependency)
shutil.copy2(ROOT / 'tools/displays.ps1', PLUGIN / 'tools/displays.ps1')
for helper in ['audio-devices.ps1','install-vbcable.ps1','close-obs.ps1']:
    shutil.copy2(ROOT/'tools'/helper,PLUGIN/'tools'/helper)
(PLUGIN/'assets').mkdir()
shutil.copy2(ROOT/'assets/VBCABLE_Driver_Pack46.zip',PLUGIN/'assets/VBCABLE_Driver_Pack46.zip')
(PLUGIN / 'package.json').write_text(json.dumps({
    'name':PACKAGE['name'], 'version':VERSION, 'private':True, 'type':'module', 'dependencies':PACKAGE.get('dependencies',{})
}, indent=2), encoding='utf-8')

# Wrap the existing 256px PNG in an ICO directory without recompressing it.
png = (ROOT / 'icons/plugin.png').read_bytes()
width, height = struct.unpack('>II', png[16:24])
if (width, height) != (256, 256):
    raise SystemExit('icons/plugin.png must be 256 x 256')
ico = struct.pack('<HHH', 0, 1, 1) + struct.pack('<BBBBHHII', 0, 0, 0, 0, 1, 32, len(png), 22) + png
(ROOT / 'icons/app.ico').write_bytes(ico)
red=(ROOT/'icons/shutdown.png').read_bytes()
assert struct.unpack('>II',red[16:24])==(256,256)
(ROOT/'icons/shutdown.ico').write_bytes(struct.pack('<HHH',0,1,1)+struct.pack('<BBBBHHII',0,0,0,0,1,32,len(red),22)+red)

layouts = json.loads((ROOT / 'src/layouts.json').read_text(encoding='utf-8'))
profile_name = 'KH Studio'
profile_path = PLUGIN / (profile_name + '.streamDeckProfile')
subprocess.run(['node',str(ROOT/'tools/build-profile.mjs'),str(profile_path)],check=True)
shutil.copy2(profile_path, RELEASE / profile_path.name)
for directory in [RELEASE, ROOT/'dist']:
    for obsolete in ['KH Studio - Presets.streamDeckProfile','KH Studio - PTZ.streamDeckProfile','KH-Studio-Presets.streamDeckProfile','KH-Studio-PTZ.streamDeckProfile','KH Studio - 15 Key.streamDeckProfile','KH-Studio-15-Key.streamDeckProfile']:
        if (directory/obsolete).is_file(): (directory/obsolete).unlink()
manifest = {
    '$schema':'https://schemas.elgato.com/streamdeck/plugins/manifest.json',
    'UUID':'org.thirlmere.khstudio','Name':'KH Studio','Version':VERSION+'.0',
    'Author':'Thirlmere KH','Description':'USB video, Ethernet PTZ, OBS and Zoom with Presets and PTZ pages in one profile.',
    'Category':'KH Studio','CategoryIcon':'icons/category','Icon':'icons/plugin',
    'CodePath':'src/plugin.mjs','PropertyInspectorPath':'property-inspector.html','SDKVersion':2,
    'Software':{'MinimumVersion':'7.1'},'Nodejs':{'Version':'24'},'OS':[{'Platform':'windows','MinimumVersion':'10'}],
    'Profiles':[{'Name':profile_name,'DeviceType':0,'AutoInstall':False,'DontAutoSwitchWhenInstalled':False,'Readonly':True}],
    'Actions':[{'UUID':'org.thirlmere.khstudio.control','Name':'KH Studio Key','Icon':'icons/action',
        'Tooltip':'Customize the Presets and PTZ pages in KH Studio.','Controllers':['Keypad'],'UserTitleEnabled':False,
        'States':[{'Image':'icons/default-key','ShowTitle':True,'TitleAlignment':'bottom'}]}]
}
(PLUGIN/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
with zipfile.ZipFile(profile_path) as archive:
    documents=[json.loads(archive.read(name)) for name in archive.namelist() if name.endswith('manifest.json')]
assert len(manifest['Profiles'])==1 and len(documents)==3
assert len(documents[0]['Pages']['Pages'])==2
assert all(len(document['Controllers'][0]['Actions'])==15 for document in documents[1:])
local_cli = ROOT / 'node_modules/.bin' / ('streamdeck.cmd' if os.name == 'nt' else 'streamdeck')
cli = str(local_cli) if local_cli.exists() else shutil.which('streamdeck.cmd') or shutil.which('streamdeck')
if not cli:
    raise SystemExit('Elgato CLI missing. Run npm ci first.')
subprocess.run([cli,'validate','--no-update-check',str(PLUGIN)],check=True)
subprocess.run([cli,'pack',str(PLUGIN),'--output',str(RELEASE),'--force','--no-file-list','--no-update-check'],check=True)

bundle = RELEASE / f'KH-Studio-{VERSION}-Windows.zip'
with zipfile.ZipFile(bundle,'w',zipfile.ZIP_DEFLATED) as archive:
    # Whitelist source directories: never include Git data, dependencies or runtime settings.
    sources = []
    for folder in ['src','web','remote','icons','tools','tests','desktop','docs','android','assets']:
        sources.extend(path for path in (ROOT / folder).rglob('*') if path.is_file() and not any(part in ['__pycache__','.gradle','build'] for part in path.relative_to(ROOT).parts) and path.suffix != '.pyc' and path.name != 'local.properties')
    for name in ['README.md','AGENTS.md','CHANGELOG.md','package.json','package-lock.json','property-inspector.html','inspector.js','Start KH Studio.cmd','Install Stream Deck Plugin.cmd']:
        if (ROOT / name).exists(): sources.append(ROOT / name)
    sources.extend(path for path in RELEASE.iterdir() if path.is_file() and path.suffix in ['.streamDeckPlugin','.streamDeckProfile'])
    for dependency in ['node-forge','qrcode-generator','nodemailer','fflate']:
        sources.extend(path for path in (ROOT / 'node_modules' / dependency).rglob('*') if path.is_file())
    for path in sorted(sources):
        archive.write(path,Path(f'KH-Studio-{VERSION}') / path.relative_to(ROOT))
with zipfile.ZipFile(bundle) as archive:
    for required in ['node_modules/node-forge/lib/index.js','node_modules/qrcode-generator/dist/qrcode.js','node_modules/nodemailer/dist/esm/nodemailer.js','node_modules/fflate/esm/index.mjs','src/admin-auth.mjs','web/admin.js','remote/index.html']:
        if f'KH-Studio-{VERSION}/{required}' not in archive.namelist():
            raise SystemExit('Portable bundle is missing '+required)
print('Built Stream Deck installer and portable bundle:',VERSION)
