#!/usr/bin/env python3
"""Cross-platform release packager for Windows portable zailao-v<version>.zip.

Uses Python's zipfile module so non-ASCII filenames always set the ZIP UTF-8
flag (bit 11 / 0x0800), preventing GBK mojibake when built on macOS or Linux.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import zipfile

ROOT_ITEMS = (
    "server.js",
    "lib",
    "web",
    "tools",
    "docs",
    "assets",
    "README.md",
    "package.json",
    "version.json",
    "启动再捞我一下.bat",
    "启动再捞我一下.vbs",
    "start.vbs",
    "再捞我一下.exe",
    "Microsoft.Web.WebView2.Core.dll",
    "Microsoft.Web.WebView2.WinForms.dll",
    "WebView2Loader.dll",
    ".gitignore",
    ".gitattributes",
)
RUNTIME_FILES = ("node.exe", "LICENSE")
SKIP_DIR_NAMES = {"data", "node_modules", "__pycache__", "__MACOSX", ".git"}
SKIP_FILE_NAMES = {".DS_Store", "Thumbs.db", "desktop.ini"}
SENSITIVE_FILES = {
    "annotations.json",
    "ai-threads.json",
    "progress.json",
    "config.json",
    "runtime.json",
}
REQUIRED_ARCHIVE_FILES = (
    "version.json",
    "server.js",
    "runtime/node/node.exe",
    "启动再捞我一下.vbs",
    "再捞我一下.exe",
    "Microsoft.Web.WebView2.Core.dll",
    "Microsoft.Web.WebView2.WinForms.dll",
    "WebView2Loader.dll",
)


def should_skip(rel_posix: str, is_dir: bool) -> bool:
    """Return True for scratch, cache, OS junk, or user-data paths."""
    parts = rel_posix.split("/")
    name = parts[-1]
    if any(part in SKIP_DIR_NAMES for part in parts[:-1]):
        return True
    if is_dir:
        return name in SKIP_DIR_NAMES
    if name in SKIP_FILE_NAMES or name in SENSITIVE_FILES:
        return True
    if ".bak" in name or name.endswith((".pyc", ".pyo")):
        return True
    if len(parts) == 2 and parts[0] == "tools" and name.startswith("_") and name.endswith(".mjs"):
        return True
    return False


def collect_entries(fuyan_root: Path, runtime_dir: Path) -> list[tuple[Path, str]]:
    """Collect (source_path, archive_posix_path) pairs for the release zip."""
    entries: list[tuple[Path, str]] = []
    for item in ROOT_ITEMS:
        src = fuyan_root / item
        if not src.exists():
            continue
        if src.is_file():
            entries.append((src, item))
            continue
        for dirpath, dirnames, filenames in os.walk(src):
            cur = Path(dirpath)
            rel_dir = cur.relative_to(fuyan_root).as_posix()
            dirnames[:] = sorted(d for d in dirnames if not should_skip(f"{rel_dir}/{d}", True))
            for fname in sorted(filenames):
                rel_file = f"{rel_dir}/{fname}"
                if not should_skip(rel_file, False):
                    entries.append((cur / fname, rel_file))

    node_exe = runtime_dir / "node.exe"
    if not node_exe.is_file():
        raise FileNotFoundError(
            f"Portable Windows runtime not found: {node_exe}. "
            "Pass --runtime-dir pointing to a directory containing node.exe."
        )
    for fname in RUNTIME_FILES:
        src = runtime_dir / fname
        if src.is_file():
            entries.append((src, f"runtime/node/{fname}"))
    return entries


def verify_archive(zip_path: Path) -> None:
    """Verify required files, UTF-8 filename flags, and absence of user data."""
    with zipfile.ZipFile(zip_path, "r") as zf:
        names: set[str] = set()
        for info in zf.infolist():
            name = info.filename
            names.add(name)
            parts = name.strip("/").split("/")
            if parts[0] in {"data", "node_modules", ".git"} or parts[-1] in SENSITIVE_FILES:
                raise RuntimeError(f"Sensitive or excluded entry leaked into zip: {name}")
            if any(ord(ch) > 127 for ch in name) and not (info.flag_bits & 0x800):
                raise RuntimeError(f"Non-ASCII entry missing UTF-8 flag (0x800): {name!r}")

        missing = [req for req in REQUIRED_ARCHIVE_FILES if req not in names]
        if missing:
            raise RuntimeError(f"Missing required entries in zip: {', '.join(missing)}")


def build_zip(fuyan_root: Path, runtime_dir: Path, out_path: Path) -> Path:
    """Build and verify the Windows portable release ZIP at out_path."""
    entries = collect_entries(fuyan_root, runtime_dir)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_name(out_path.name + ".tmp")
    if tmp_path.exists():
        tmp_path.unlink()

    try:
        with zipfile.ZipFile(tmp_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            version = json.loads((fuyan_root / 'version.json').read_text(encoding='utf-8'))['version']
            if '-preview.' in version:
                zf.writestr('preview.local', version)
            for src, arcname in entries:
                zf.write(src, arcname=arcname)
        verify_archive(tmp_path)
        tmp_path.replace(out_path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink()
        raise
    return out_path


def main(argv: list[str] | None = None) -> int:
    fuyan_root = Path(__file__).resolve().parent.parent
    version_data = json.loads((fuyan_root / "version.json").read_text(encoding="utf-8"))
    version = version_data["version"]

    parser = argparse.ArgumentParser(description="Build cross-platform Windows release ZIP with UTF-8 flags.")
    parser.add_argument(
        "--out",
        type=Path,
        default=fuyan_root / "dist" / f"zailao-v{version}.zip",
        help="Output ZIP path (default: fuyan/dist/zailao-v<version>.zip)",
    )
    parser.add_argument(
        "--runtime-dir",
        type=Path,
        default=fuyan_root / "runtime" / "node",
        help="Directory containing Windows portable node.exe (default: fuyan/runtime/node)",
    )
    args = parser.parse_args(argv)

    out_path = build_zip(fuyan_root, args.runtime_dir.resolve(), args.out.resolve())
    size_kb = out_path.stat().st_size // 1024
    print(f"Built verified release ZIP: {out_path} ({size_kb} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
