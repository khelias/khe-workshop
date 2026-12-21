"""A relief map spec: its schema's validator and the tier defaults, standard library only (ADR-004).

  python3 parts/relief-map/spec.py validate <spec.json>...

The check imports this module (scripts/test_relief_spec.py), so it must never import a
third-party package.
"""
from __future__ import annotations

import copy
import json
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCHEMA = json.loads((HERE / "spec.schema.json").read_text(encoding="utf-8"))
FRAMES = {"country": {"outline", "rect"}, "admin1": {"outline", "rect"}, "city": {"rect"}}


class SpecError(ValueError):
    pass


def _types(value) -> set[str]:
    if isinstance(value, bool):
        return {"boolean"}
    if isinstance(value, int):
        return {"integer", "number"}
    if isinstance(value, float):
        return {"number"}
    return {{dict: "object", list: "array", str: "string"}.get(type(value), "null")}


def _resolve_ref(schema: dict) -> dict:
    ref = schema.get("$ref")
    if not ref:
        return schema
    node = SCHEMA
    for key in ref.removeprefix("#/").split("/"):
        node = node[key]
    return node


def _check(value, schema: dict, path: str) -> None:
    schema = _resolve_ref(schema)
    if "oneOf" in schema:
        kind = value.get("kind") if isinstance(value, dict) else None
        matches = [s for s in schema["oneOf"] if s["properties"]["kind"]["const"] == kind]
        if not matches:
            kinds = ", ".join(s["properties"]["kind"]["const"] for s in schema["oneOf"])
            raise SpecError(f"{path}.kind is {kind!r}, not one of {kinds}")
        return _check(value, matches[0], path)
    if "const" in schema and value != schema["const"]:
        raise SpecError(f"{path} is {value!r}, not {schema['const']!r}")
    if "enum" in schema and value not in schema["enum"]:
        raise SpecError(f"{path} is {value!r}, not one of {schema['enum']}")
    if "type" in schema and schema["type"] not in _types(value):
        raise SpecError(f"{path} must be {'an' if schema['type'][0] in 'aeio' else 'a'} {schema['type']}")
    if isinstance(value, str):
        if "pattern" in schema and not re.search(schema["pattern"], value):
            raise SpecError(f"{path} is {value!r}, which does not match {schema['pattern']}")
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            raise SpecError(f"{path} is longer than {schema['maxLength']} characters")
    if "number" in _types(value):
        if "minimum" in schema and value < schema["minimum"]:
            raise SpecError(f"{path} is {value}, under {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            raise SpecError(f"{path} is {value}, over {schema['maximum']}")
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            raise SpecError(f"{path} needs at least {schema['minItems']} items")
        if len(value) > schema.get("maxItems", len(value)):
            raise SpecError(f"{path} takes at most {schema['maxItems']} items")
        for i, item in enumerate(value):
            if "items" in schema:
                _check(item, schema["items"], f"{path}[{i}]")
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                raise SpecError(f"{path}.{key} is missing")
        props = schema.get("properties", {})
        for key, item in value.items():
            if key in props:
                _check(item, props[key], f"{path}.{key}")
            elif schema.get("additionalProperties") is False:
                raise SpecError(f"{path}.{key} is not a spec field")


# Each area kind's defaults; a spec overrides any of them. The country values are the Poland
# map's, so its spec needs to set only what is its own.
COMMON = {
    "grid": {"cell_mm": 0.5, "coarse": 2, "pad_mm": 3.0, "base_mm": 3.0, "coast_mm": 0.6},
    "keyholes": True, "keyhole_top": 0.7,
}
TIERS = {
    "country": {
        "land": "largest", "min_piece_mm2": 20.0, "size_mm": 248.0,
        "frame": {"kind": "outline", "width_mm": 5.0, "height_mm": 1.2, "grow_mm": 0.4, "join_mm": 2.0},
        "relief": {"curve": "sqrt", "top_mm": 12.0, "smooth_cells": 1.2},
        "layers": {"borders": "admin1", "border_mm": 0.8, "water": False, "rivers": False, "streets": False,
                   "buildings": False, "exaggeration": 1.0, "back_text": False},
    },
    "city": {
        "land": "all", "min_piece_mm2": 4.0, "size_mm": 240.0,
        "frame": {"kind": "rect", "width_mm": 5.0, "height_mm": 1.2, "grow_mm": 0.0, "join_mm": 0.0},
        "relief": {"curve": "linear", "top_mm": 2.0, "smooth_cells": 2.0},
        "layers": {"borders": "none", "border_mm": 0.8, "water": True, "rivers": True, "streets": True,
                   "buildings": True, "exaggeration": 2.0, "back_text": True},
    },
}
TIERS["admin1"] = copy.deepcopy(TIERS["country"])
TIERS["admin1"]["land"] = "all"
TIERS["admin1"]["layers"]["borders"] = "none"
for tier in TIERS.values():
    tier.update(copy.deepcopy(COMMON))
TIERS["city"]["grid"]["coarse"] = 4  # every street cuts the land, on a slope too: the room's model needs a coarser grid


def resolve(spec: dict) -> dict:
    """The spec checked against the schema, with every default of its tier filled in."""
    _check(spec, SCHEMA, "spec")
    area = spec["area"]
    if area["kind"] == "city" and ("size_km" in area) == ("radius_km" in area):
        raise SpecError("spec.area needs one of size_km and radius_km")
    if "scale" in spec and "size_mm" in spec:
        raise SpecError("spec has both scale and size_mm: give one")
    s = copy.deepcopy(TIERS[area["kind"]])
    if "scale" in spec:
        s.pop("size_mm")
    for key, value in spec.items():
        if isinstance(value, dict) and isinstance(s.get(key), dict):
            s[key].update(value)
        else:
            s[key] = copy.deepcopy(value)
    if area["kind"] != "city":
        for layer in ("streets", "buildings"):
            if s["layers"][layer]:
                raise SpecError(f"spec.layers.{layer} is for a city, not a {area['kind']}")
    if s["frame"]["kind"] not in FRAMES[area["kind"]]:
        raise SpecError(f"spec.frame.kind {s['frame']['kind']} is not for a {area['kind']}: "
                        f"use {' or '.join(sorted(FRAMES[area['kind']]))}")
    s.setdefault("marks", [])
    for mark in s["marks"]:
        mark.setdefault("shape", "heart")
        mark.setdefault("label", "")
        mark.setdefault("label_side", "right")
    s.setdefault("projection", {})
    s.setdefault("cache", s["id"])

    named = [p["name"] for p in s["parts"]]
    if len(set(named)) != len(named):
        raise SpecError("spec.parts names a part twice")
    used = [layer for p in s["parts"] for layer in p["layers"]]
    for layer, count in Counter(used).items():
        if count > 1:
            raise SpecError(f"spec.parts puts the layer {layer} in two parts")
    wanted = {"base", "land", "marks"} | {name for name in ("water", "rivers", "streets", "buildings") if s["layers"][name]}
    if s["layers"]["borders"] != "none":
        wanted.add("borders")
    missing = sorted(wanted - set(used))
    if missing:
        raise SpecError(f"spec.parts leaves out the layers {', '.join(missing)}")
    extra = sorted(set(used) - wanted)
    if extra:
        raise SpecError(f"spec.parts names {', '.join(extra)}, which spec.layers turns off")
    for slot in {p["slot"] for p in s["parts"]}:
        if str(slot) not in s["colours"]:
            raise SpecError(f"spec.colours has no colour for slot {slot}")
    return s


def main(argv: list[str]) -> int:
    if len(argv) < 2 or argv[0] != "validate":
        print(__doc__)
        return 2
    failed = 0
    for name in argv[1:]:
        try:
            resolve(json.loads(Path(name).read_text(encoding="utf-8")))
            print(f"ok   {name}")
        except (SpecError, json.JSONDecodeError, OSError) as error:
            print(f"FAIL {name}: {error}")
            failed = 1
    return failed


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
