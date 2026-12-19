"""Keep the manufacturer's original signed driver package intact; pin its digest."""
from pathlib import Path
import hashlib, urllib.request
root=Path(__file__).resolve().parents[1]
target=root/'assets'/'VBCABLE_Driver_Pack46.zip'
digest='bc44e8974191a5a2427d6c979e2dab08dbb09925f3f435dfa2f0ba3e45b6eb90'
if not target.exists():
    with urllib.request.urlopen('https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack46.zip',timeout=60) as response:
        data=response.read(10*1024*1024)
    if hashlib.sha256(data).hexdigest()!=digest: raise SystemExit('VB-CABLE package hash mismatch')
    target.parent.mkdir(exist_ok=True)
    target.write_bytes(data)
if hashlib.sha256(target.read_bytes()).hexdigest()!=digest: raise SystemExit('VB-CABLE package hash mismatch')
print('Verified original VB-CABLE driver package')
