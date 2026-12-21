# ADR-005: A printed part's replay may be the slice of its published version

- **Status:** Accepted (2026-12-20); on 2026-12-21 point 1 also covers a draft that is sliced but not printed ([ADR-002](002-the-print-and-its-use-are-the-proof.md) point 3)
- **Supersedes:** the replay-source sentences of point 1 of [ADR-002](002-the-print-and-its-use-are-the-proof.md) (the replay is made from the kept G-code of the real print)
- **Related:** [ADR-001](001-published-parts-carry-their-proof.md), [estate ADR-043](https://github.com/khelias/khe-architecture/blob/main/decisions/043-household-parts-are-public-source-built-into-khe-sites.md)

## Context

The Estonia relief map was printed for the family with a private label in its upper
half. ADR-002 let the replay leave out layers that held a private mark, which for a
mark that runs through half the height would leave a replay that stops halfway and
shows nothing of the heart or the label the public model has. The print's own
G-code cannot be published; the public model, with its own heart and place name,
can be sliced the same way.

## Decision

1. **A part that has been printed may have a replay made from a slice of its
   published exports**, with the printer's settings (khe-meta's `k2_slice.py`),
   instead of from the G-code of the real print. The replay's `note` says so when
   the printed copy differed from the published model. A draft's replay is made the
   same way, before any print, and its label says that it is not printed.
2. **The proof stays as ADR-002 says it:** `proof.printed` is the date of a real
   print of the part's shape in the printer's record, in any filament, colour or
   with any label, and `proof.use` is required. Only the source of the replay
   changes.
3. The slice's G-code stays out of git, as every replay's does.

## Alternatives considered

- **A layer cut of the real replay**, leaving out the layers with the label: the
  replay would stop below the part's top and not match the model.
- **A masked rectangle over the private label**: it leaves a visible hole, and the
  G-code of the real print still has to be handled.
- **Splicing the slice above the cut**: two sources in one replay, with a seam.

## Consequences

- A part with a private mark in the printed copy can show a full-height replay.
- The replay is of the settings, not strictly of the run: the page's note says
  when they differ. Parts published before keep their replays.
