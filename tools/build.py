#!/usr/bin/env python3
"""배포 zip 만들기.

module.json의 version에 맞춰 download 주소를 고치고,
git이 관리하는 모듈 파일만 모아 dist/crafter-core-<버전>.zip을 만든다(최상위 폴더 없음).
이전 버전 zip은 지운다. Foundry는 저장소 main의 module.json(매니페스트)을 보고 업데이트한다.
"""
import json
import pathlib
import subprocess
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = "https://raw.githubusercontent.com/neleupaseu/fvtt-crafter-core/main"
EXCLUDE_TOP = {"dist", "tools", "CLAUDE.md", ".gitignore"}

manifest_path = ROOT / "module.json"
data = json.loads(manifest_path.read_text(encoding="utf-8"))
version = data["version"]
data["manifest"] = f"{RAW}/module.json"
data["download"] = f"{RAW}/dist/crafter-core-{version}.zip"
manifest_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

files = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT, capture_output=True, check=True).stdout.decode().split("\0")
files = [f for f in files if f and f.split("/")[0] not in EXCLUDE_TOP]

dist = ROOT / "dist"
dist.mkdir(exist_ok=True)
for old in dist.glob("crafter-core-*.zip"):
    old.unlink()
out = dist / f"crafter-core-{version}.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(files):
        if (ROOT / f).is_file():
            z.write(ROOT / f, f)
print(out.relative_to(ROOT), len(files), "files")
