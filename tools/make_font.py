"""Rebuild fonts/zilong-kai.woff2 from the full TW-Kai font, keeping only the characters the game uses.
Needs: pip install fonttools brotli
Run:   python3 tools/make_font.py path/to/TW-Kai.ttf
"""
import hashlib
import re
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
text = "".join((root / f).read_text(encoding="utf-8") for f in ("index.html", "dragon3d.js"))
want = {ord(c) for c in text if ord(c) > 32} | set(range(32, 127))
font = TTFont(sys.argv[1])
have = set(font.getBestCmap())
print("not in font:", "".join(chr(c) for c in sorted(want - have)))
opts = subset.Options(flavor="woff2", layout_features=[], hinting=False, name_IDs=[0, 1, 2, 4, 5, 6])
s = subset.Subsetter(opts)
s.populate(unicodes=want & have)
s.subset(font)
for rec in font["name"].names:
    if rec.nameID in (1, 4, 6):
        rec.string = "ZiLongKai" if rec.nameID == 6 else "ZiLong Kai"
out = root / "fonts" / "zilong-kai.woff2"
out.parent.mkdir(exist_ok=True)
subset.save_font(font, str(out), opts)
print(len(want & have), "characters,", out.stat().st_size, "bytes")

# Give the font a new address whenever it changes, so browsers never show an old copy with characters missing.
page = root / "index.html"
tag = hashlib.sha256(out.read_bytes()).hexdigest()[:8]
page.write_text(re.sub(r"(zilong-kai\.woff2\?v=)\w+", r"\g<1>" + tag, page.read_text(encoding="utf-8")), encoding="utf-8")
