"""Bake the downloaded ambientCG CC0 archives into small, tintable PBR tiles.

Usage: python3 import_surfaces.py /path/to/downloaded/archives
Requires Pillow. The normal game build uses the checked-in baked tiles, offline.
"""
from pathlib import Path
import hashlib
import io
import json
import sys
import zipfile
from PIL import Image, ImageEnhance, ImageStat

out = Path(__file__).parent / 'surfaces'
out.mkdir(exist_ok=True)
manifest = []
for name, ident, contrast in [('brick', 'Bricks052', .82), ('stone', 'Concrete034', .9), ('metal', 'Metal032', .7)]:
    archive = Path(sys.argv[1]) / (ident + '.zip')
    with zipfile.ZipFile(archive) as z:
        def read(channel):
            return Image.open(io.BytesIO(z.read(f'{ident}_1K-JPG_{channel}.jpg'))).convert('RGB').resize((512, 512), Image.Resampling.LANCZOS)
        # Preserve surface variation while retaining each district's vertex-painted palette.
        lum = read('Color').convert('L')
        mean = ImageStat.Stat(lum).mean[0]
        lum = lum.point(lambda x: max(0, min(255, round(221 + (x - mean) * contrast))))
        Image.merge('RGB', (lum, lum, lum)).save(out / f'{name}-color.jpg', quality=88, subsampling=0, optimize=True)
        read('NormalGL').save(out / f'{name}-normal.jpg', quality=92, subsampling=0, optimize=True)
        rough = read('Roughness').convert('L')
        # R is unused, G roughness, B fully metallic; dielectric factors override B.
        full = Image.new('L', (512, 512), 255)
        Image.merge('RGB', (full, rough, full)).save(out / f'{name}-orm.jpg', quality=90, subsampling=0, optimize=True)
    manifest.append({'id': ident, 'author': 'Lennart Demes / ambientCG', 'license': 'CC0-1.0',
                     'source': f'https://ambientcg.com/view?id={ident}',
                     'download': f'https://ambientcg.com/get?file={ident}_1K-JPG.zip',
                     'archiveSHA256': hashlib.sha256(archive.read_bytes()).hexdigest(),
                     'outputs': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.glob(name + '-*.jpg'))}})
(out / 'sources.json').write_text(json.dumps(manifest, indent=2) + '\n')
print('Prepared 3 CC0 PBR surfaces:', sum(p.stat().st_size for p in out.glob('*.jpg')), 'bytes')
