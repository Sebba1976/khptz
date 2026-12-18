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
    shutil.copytree(ROOT / name, PLUGIN / name, ignore=shutil.ignore_patterns('app.ico'))
for name in ['property-inspector.html', 'inspector.js']:
    shutil.copy2(ROOT / name, PLUGIN / name)
(PLUGIN / 'tools').mkdir()
for dependency in ['node-forge','qrcode-generator','nodemailer','fflate']:
    shutil.copytree(ROOT / 'node_modules' / dependency, PLUGIN / 'node_modules' / dependency)
shutil.copy2(ROOT / 'tools/displays.ps1', PLUGIN / 'tools/displays.ps1')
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

layouts = json.loads((ROOT / 'src/layouts.json').read_text(encoding='utf-8'))
profile_names = {'B':'KH Studio - Presets','A':'KH Studio - PTZ'}
for page, profile_name in profile_names.items():
    profile = {'Name':profile_name,'Version':'1.0','Actions':{}}
    for slot, key in layouts[page].items():
        profile['Actions'][slot] = {
            'Name':'KH Studio Key','UUID':'org.thirlmere.khstudio.control',
            'Settings':{'layout':page,'slot':slot},'State':0,
            'States':[{'FFamily':'Segoe UI','FSize':'12','FStyle':'Bold','FUnderline':'off',
                       'Title':'','TitleAlignment':'bottom','TitleColor':'#ffffff','TitleShow':'show'}]
        }
    profile_path = PLUGIN / (profile_name + '.streamDeckProfile')
    profile_uuid = '5B8F7FA1-CFBA-421B-B5F5-38D788B05102' if page=='B' else '9EE484F1-FE70-44D2-B9D1-1FF90D460910'
    with zipfile.ZipFile(profile_path,'w',zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(profile_uuid+'.sdProfile/manifest.json',json.dumps(profile))
    shutil.copy2(profile_path, RELEASE / profile_path.name)
for obsolete in [RELEASE/'KH Studio - 15 Key.streamDeckProfile', ROOT/'dist'/'KH Studio - 15 Key.streamDeckProfile', ROOT/'dist'/'KH-Studio-15-Key.streamDeckProfile']:
    if obsolete.is_file(): obsolete.unlink()
manifest = {
    '$schema':'https://schemas.elgato.com/streamdeck/plugins/manifest.json',
    'UUID':'org.thirlmere.khstudio', 'Name':'KH Studio', 'Version':VERSION+'.0',
    'Author':'Thirlmere KH', 'Description':'USB video, Ethernet PTZ, automatic OBS scenes and Zoom Virtual Camera. Customizable preset and PTZ layouts.',
    'Category':'KH Studio', 'CategoryIcon':'icons/category', 'Icon':'icons/plugin',
    'CodePath':'src/plugin.mjs', 'PropertyInspectorPath':'property-inspector.html',
    'SDKVersion':2, 'Software':{'MinimumVersion':'7.1'}, 'Nodejs':{'Version':'24'},
    'OS':[{'Platform':'windows','MinimumVersion':'10'}],
    'Profiles':[{'Name':name,'DeviceType':0,'AutoInstall':True,'DontAutoSwitchWhenInstalled':page!='B','Readonly':True} for page,name in profile_names.items()],
    'Actions':[{'UUID':'org.thirlmere.khstudio.control','Name':'KH Studio Key','Icon':'icons/action',
                'Tooltip':'Customize this key in KH Studio. Presets and PTZ have separate profiles.', 'Controllers':['Keypad'],'UserTitleEnabled':False,
                'States':[{'Image':'icons/default-key','ShowTitle':True,'TitleAlignment':'bottom'}]}]
}
(PLUGIN / 'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
# Static profile titles outrank runtime setTitle; every key must instead bind to
# its own layout so the same coordinate can have different Presets/PTZ settings.
assert manifest['Actions'][0]['UserTitleEnabled'] is False
assert len(manifest['Profiles']) == 2
for page, name in profile_names.items():
    with zipfile.ZipFile(PLUGIN / (name+'.streamDeckProfile')) as archive:
        document=json.loads(archive.read(archive.namelist()[0]))
    assert document['Name']==name and len(document['Actions'])==15
    for slot, action in document['Actions'].items():
        assert action['Settings']=={'layout':page,'slot':slot}
        assert action['States'][0]['Title']==''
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
    for folder in ['src','web','remote','icons','tools','tests','desktop','docs','android']:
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
