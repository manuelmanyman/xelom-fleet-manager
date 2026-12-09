#!/usr/bin/env python3
"""build.py - stamps sw.js with a version (hash of all app files) and the precache list. Run before every upload:  python3 build.py"""
import hashlib, os, re, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pkg") if os.path.isdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "pkg")) else os.path.dirname(os.path.abspath(__file__))
SKIP = {"sw.js", "build.py", "firestore.rules"}
files = []
for d, _, fs in os.walk(root):
    for f in fs:
        p = os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/")
        if f in SKIP or p.endswith(".map") or p.startswith(".") or p.startswith("_docs/"): continue
        if p.startswith("data/fresh-machines.json") : pass
        files.append(p)
files.sort()
h = hashlib.sha256()
for p in files: h.update(p.encode()); h.update(open(os.path.join(root, p), "rb").read())
ver = h.hexdigest()[:10]
pre = ["./"] + [p for p in files if not re.search(r"\.(xlsx|zip|pdf)$", p)]
tpl = open(os.path.join(root, "sw.js"), encoding="utf-8").read()
tpl = re.sub(r'const VERSION = "[^"]*";', f'const VERSION = "{ver}";', tpl)
tpl = re.sub(r'const PRECACHE = "[^"]*"\.split', 'const PRECACHE = "' + "|".join(pre) + '".split', tpl)
open(os.path.join(root, "sw.js"), "w", encoding="utf-8").write(tpl)
print("version", ver, "-", len(pre), "files precached")
