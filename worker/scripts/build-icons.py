#!/usr/bin/env python3
"""The icons of corpus.333.eco, by MA's shared tools (.claude/lib/logos), which copy the brand layer's pictures (brand.333.eco/logos) and stamp them.

    python3 scripts/build-icons.py

The page wears the logo of THonly, which keeps these papers (founder 2026-12-22): icon.svg · favicon-96x96.png · favicon.ico in the browser's tab, on no
ground; apple-touch-icon.png · icon-192.png · page-512.png on a home screen, on the night ground (founder 2026-12-26, /build Default 38).
⛔ /favicon.svg and /icon-512.png are the MCP server's own icon, which its registry entry names: this script never touches them."""
import os, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(HERE, "public")
LIB, ENV = os.path.join(HERE, "..", "..", "..", "..", ".claude", "lib", "logos"), {**os.environ, "HOST": "https://corpus.333.eco/"}
HOME = {"apple-touch-icon.png": "apple-touch-icon.png", "icon-192.png": "icon-192.png", "page-512.png": "icon-512.png"}   # ours → the tool's name for it
subprocess.run([sys.executable, os.path.join(LIB, "icons.py"), "thonly", OUT, "icon.svg=svg", "favicon-96x96.png=96", "favicon.ico=ico"], check=True, env=ENV)
with tempfile.TemporaryDirectory() as tmp:
    for ours, name in HOME.items(): shutil.copy(os.path.join(OUT, ours), os.path.join(tmp, name))
    subprocess.run([sys.executable, os.path.join(LIB, "app-icon.py"), "thonly", tmp], check=True, env=ENV)
    for ours, name in HOME.items(): shutil.copy(os.path.join(tmp, name), os.path.join(OUT, ours))
