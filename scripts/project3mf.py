#!/usr/bin/env python3
"""Write one of a part's 3MF projects from the Orca project its plate was sliced from (khe-meta's
`k2_slice.py --project`): the objects with their colour parts, a layer colour change if any, and the
K2 settings, without the printer's identity (ADR-001 point 3). Name the entry of `project_3mf` by its
`plate` when the part has several."""
from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import workshop as ws  # noqa: E402


def main() -> int:
    if len(sys.argv) not in (3, 4):
        print("usage: project3mf.py <part id> [<plate>] <orca project.3mf>", file=sys.stderr)
        return 2
    part = next((part for part in ws.load_parts() if part["id"] == sys.argv[1]), None)
    plate, source = (sys.argv[2], sys.argv[3]) if len(sys.argv) == 4 else (None, sys.argv[2])
    if part and not all(isinstance(entry, dict) for entry in part.get("project_3mf") or []):
        print(f"FAIL {part['id']}: project_3mf lists objects, each with its exports (AGENTS.md)", file=sys.stderr)
        return 1
    target = next((path for entry, path in ws.project_entries(part) if entry.get("plate") == plate), None) if part else None
    if target is None:
        print(f"FAIL {sys.argv[1]}: no part with a project_3mf entry " + (f"for plate {plate}" if plate else "without a plate"),
              file=sys.stderr)
        return 1
    try:
        with zipfile.ZipFile(source) as archive:
            members = {name: archive.read(name) for name in archive.namelist() if ws.project_member(name)}
        settings = json.loads(members[ws.SETTINGS])
    except (zipfile.BadZipFile, OSError, ValueError, KeyError) as error:
        print(f"FAIL {part['id']}: {source} is no Orca project with settings: {error}", file=sys.stderr)
        return 1
    if isinstance(settings, dict):
        settings = {key: value for key, value in settings.items() if not ws.IDENTITY_KEY.search(key)}
    problems = ws.settings_problems(settings)
    if problems:
        print(f"FAIL {part['id']}: {'; '.join(problems)}", file=sys.stderr)
        return 1
    members[ws.SETTINGS] = json.dumps(settings, indent=4).encode()
    target.parent.mkdir(exist_ok=True)
    # A fixed date keeps a rebuild byte for byte the same.
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in members.items():
            archive.writestr(zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0)), data, zipfile.ZIP_DEFLATED)
    print(f"wrote {target.relative_to(ws.ROOT)} ({target.stat().st_size // 1024} kB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
