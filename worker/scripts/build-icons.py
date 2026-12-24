#!/usr/bin/env python3
"""The corpus's icon: the B-Emblem from the brand layer (never a hand-made heart), in AMETHYST, the gem for letters and text
(the B-Gem media map, MA memory project_brand_identity). Written to public/ and served by the Worker at /favicon.svg and
/icon-512.png (the MCP Registry's icon). demo.333.eco's build-icons.py, the recipe: the emblem centred by its bbox.

    python3 scripts/build-icons.py      (reads the vendored brand layer in ../../demo.333.eco/brand)"""
import io, os, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.environ.get("DEMO_333", os.path.join(HERE, "..", "..", "demo.333.eco")))
from brand import EMBLEM, tok
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
ACCENT, BG = tok("color-amethyst"), tok("l-bg")
GLYPH = '<path transform="translate(12 12) scale(.82) translate(-12.7237 -11.2776)" d="%s" fill="%s"/>' % (EMBLEM, ACCENT)
out = os.path.join(HERE, "public")
io.open(os.path.join(out, "favicon.svg"), "w", encoding="utf-8").write(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="%s"/>%s</svg>\n' % (BG, GLYPH))
# (file, size, margin): the registry's icon, the phone's home screen, the manifest's and the tab's fallback. icon-512.png is left as it is.
for name, px, pad in (("icon-192.png", 192, .12), ("apple-touch-icon.png", 180, .12), ("favicon-96x96.png", 96, .04)) + ((("icon-512.png", 512, .12),) if "--all" in sys.argv else ()):
    win = max(px, 500)
    tile = ('<!doctype html><html><body style="margin:%dpx;background:%s"><svg xmlns="http://www.w3.org/2000/svg" viewBox="%s %s %s %s" '
            'width="%d" height="%d" style="display:block">%s</svg></body></html>' % ((win - px) // 2, BG, -24 * pad, -24 * pad, 24 * (1 + 2 * pad), 24 * (1 + 2 * pad), px, px, GLYPH))
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "t.html"); io.open(src, "w", encoding="utf-8").write(tile)
        # Headless Chrome won't open a window under 500 px, so the shot is taken larger, the icon in its middle, and cut to size.
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=%d,%d" % (win, win),
                        "--screenshot=" + os.path.join(tmp, "s.png"), "file://" + src], check=True, capture_output=True)
        subprocess.run(["sips", "-c", str(px), str(px), os.path.join(tmp, "s.png"), "--out", os.path.join(out, name)], check=True, capture_output=True)
print("icons →", out)
