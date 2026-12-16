#!/usr/bin/env python3
"""Build the standalone browser extension from wplace-helper.user.js into dist/."""
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
source = (ROOT / "wplace-helper.user.js").read_text(encoding="utf-8")
manifest = json.loads((ROOT / "extension" / "manifest.json").read_text(encoding="utf-8"))

version = re.search(r"^// @version\s+(\S+)", source, re.M).group(1)
if manifest["version"] != version:
    raise SystemExit(f"Version mismatch: userscript {version}, manifest {manifest['version']}")

# Drop the userscript header. The extension already runs in the page's own
# world, so main() is called directly instead of through an inline <script>.
code = re.sub(r"\A// ==UserScript==.*?// ==/UserScript==\s*", "", source, flags=re.S)
code, count = re.subn(r"  // Inject into the page.*?  s\.remove\(\);\n", "  main();\n", code, flags=re.S)
if count != 1:
    raise SystemExit("Injection block not found in wplace-helper.user.js")

dist = ROOT / "dist"
unpacked = dist / "wplace-helper-extension"
unpacked.mkdir(parents=True, exist_ok=True)
files = {"manifest.json": json.dumps(manifest, indent=2) + "\n", "wplace-helper.js": code}
for name in ("background.js", "content.js"):
    files[name] = (ROOT / "extension" / name).read_text(encoding="utf-8")
archive = dist / f"wplace-helper-extension-{version}.zip"
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
    for name, text in files.items():
        (unpacked / name).write_text(text, encoding="utf-8")
        info = zipfile.ZipInfo(f"wplace-helper-extension/{name}", (2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        z.writestr(info, text)
print(archive.relative_to(ROOT))
