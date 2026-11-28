#!/usr/bin/env python3
"""Best-effort tweak injection for SignHub signing jobs.

Copies uploaded .dylib files (or .dylib files found inside .deb payloads) into
the app bundle and adds LC_LOAD_DYLIB entries to the main executable with LIEF.
zsign signs the modified bundle afterwards. This is intentionally conservative:
if any tweak cannot be injected the job fails instead of silently ignoring it.
"""
import glob
import os
import plistlib
import shutil
import subprocess
import sys

import lief

work = sys.argv[1]          # unpacked IPA bundle only
out = sys.argv[2]
tweaks_dir = sys.argv[3] if len(sys.argv) > 3 else work

apps = glob.glob(os.path.join(work, "Payload", "*.app"))
if len(apps) != 1:
    raise SystemExit("Expected exactly one .app bundle in Payload/")
app = apps[0]

info_path = os.path.join(app, "Info.plist")
with open(info_path, "rb") as handle:
    info = plistlib.load(handle)
executable = info.get("CFBundleExecutable")
if not executable:
    raise SystemExit("Info.plist has no CFBundleExecutable")
target = os.path.join(app, executable)
if not os.path.isfile(target):
    raise SystemExit(f"Main executable not found: {executable}")

dylibs = []
for path in sorted(glob.glob(os.path.join(tweaks_dir, "tweak_*"))):
    if os.path.basename(path) in {"ipa", "p12", "profile"}:
        continue
    with open(path, "rb") as handle:
        magic = handle.read(8)
    if magic.startswith(b"!<arch>"):
        deb_dir = os.path.join(tweaks_dir, "deb_" + os.path.basename(path))
        os.makedirs(deb_dir, exist_ok=True)
        subprocess.run(["ar", "x", os.path.abspath(path)], cwd=deb_dir, check=True)
        for archive in glob.glob(os.path.join(deb_dir, "data.tar*")):
            subprocess.run(["tar", "xf", archive], cwd=deb_dir, check=True)
        candidates = glob.glob(os.path.join(deb_dir, "**", "*.dylib"), recursive=True)
    else:
        candidates = [path]
    if not candidates:
        raise SystemExit(f"No .dylib found in {os.path.basename(path)}")
    for candidate in candidates:
        name = os.path.basename(candidate)
        if not name.endswith(".dylib"):
            name += ".dylib"
        dest = os.path.join(app, name)
        shutil.copy2(candidate, dest)
        dylibs.append("@executable_path/" + name)

if not dylibs:
    raise SystemExit("No tweaks were provided")

fat = lief.MachO.parse(target)
if fat is None:
    raise SystemExit("LIEF could not parse the main executable")
try:
    binaries = [fat.at(i) for i in range(len(fat))]
except Exception:
    binaries = [fat.at(0)]
for binary in binaries:
    for name in dylibs:
        if binary.find_library(os.path.basename(name)):
            continue
        binary.add(lief.MachO.DylibCommand.load_dylib(name))
fat.write(target)

subprocess.run(["zip", "-q", "-r", os.path.abspath(out), "."], cwd=work, check=True)
print(f"Injected {len(dylibs)} tweak(s) into {executable}")
