# khe-workshop

[![CI](https://github.com/khelias/khe-workshop/actions/workflows/ci.yml/badge.svg)](https://github.com/khelias/khe-workshop/actions/workflows/ci.yml)

The things we 3D print, designed here or adapted from openly licensed models, as
source code, and
**Töökoda**, the room at [khe.ee/workshop](https://khe.ee/workshop/) that lets
a visitor take a part off the shelf, turn each published part, cut it open, scrub through its
print layer by layer and download it. Four of them, the puzzle Over the Edge, the games Blind Scale and Windmill and the KHE calendar, are also played there.

[![Töökoda at khe.ee/workshop, the printed parts on the shelves of a red box](docs/screenshot.png)](https://khe.ee/workshop/)

## How it works

Each part is a parametric OpenSCAD file with a check that proves it: the mesh
is closed, it fits the printer, and where a part has to fit something else, the
fit is tested in the model. A part is published once it has been printed and
used, with its real print recorded; a draft stays in our private copy of the
room, or is shown here with a label that says it has not been printed. khe-sites builds the room into khe.ee from a checkout of
this repo
([estate ADR-043](https://github.com/khelias/khe-architecture/blob/main/decisions/043-household-parts-are-public-source-built-into-khe-sites.md)).

Relief maps are generated: a map of a country, a region or a city is a short spec,
and `parts/relief-map/map.py` builds it from open data into colour parts, checks them
and pictures them in candidate colours
([ADR-004](docs/decisions/004-relief-maps-are-generated-from-a-spec.md)).

## Run it

You need [OpenSCAD](https://openscad.org/downloads.html) (a recent snapshot),
Python 3 and Node.js.

```bash
python3 scripts/check.py
```

The check renders every part and runs its probes. It exits 0 on a pass, 1 on a
failure that names the part and 2 when OpenSCAD is missing.

## More

- [AGENTS.md](AGENTS.md) - commands, layout, and adding or publishing a part
- [docs/decisions/](docs/decisions/) - the repo's decisions

## Licence

The tools are under the [MIT licence](LICENSE). Each model has its own licence,
listed in [LICENSE-MODELS](LICENSE-MODELS). The U6-LR holder is non-commercial,
because its twist-lock is measured from another maker's model, and so are the star
egg and the relief egg, whose prints we sell, and the KHE calendar, the Estonia
puzzle, Over the Edge, Blind Scale and Windmill, which others may print but not sell. The poker chip is CC BY-SA, as the model it adapts is.
