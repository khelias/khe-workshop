# ADR-002: The real print and its use are the proof, a photo is optional

- **Status:** Accepted (2026-11-24); point 1 extended to a part printed on several plates on 2026-11-24; point 3, the draft, added on 2026-11-24 for the star egg; on 2026-12-11 point 1 extended to say where the date comes from and point 3 narrowed to a draft on the operator's word; on 2026-12-13 point 1 counts a print with other colours, or with a private mark in layers the replay leaves out, for the relief egg; on 2026-12-21 point 1 keeps the recorded use in `part.json` and off the page, which shows the print's date, and point 3 gives a sliced draft its plates and Print view; on 2026-12-23 point 3 says how a draft is labelled on the index's shelf; on 2026-12-24 point 3 keeps a draft's plates out while a trial print may still change its shape, for Windmill; from 2026-12-20 the replay's source is also decided by [ADR-005](005-the-replay-may-be-the-slice-of-the-published-version.md)
- **Supersedes:** point 1 of [ADR-001](001-published-parts-carry-their-proof.md)
- **Related:** [estate ADR-043](https://github.com/khelias/khe-architecture/blob/main/decisions/043-household-parts-are-public-source-built-into-khe-sites.md)

## Context

ADR-001 published a part only with a photo of the real print and a recorded use.
Taking and vetting a photo of each part in use is the one step nobody wants to
do, and it held back the first part. A photo also needs its own care before it
goes public: metadata removed and the room behind the part looked at.

Each published part already carries its replay, built from the G-code the
printer really ran. That shows the print layer by layer, which a photo does not.

## Decision

1. **A part is published with its replay, the date it was printed and a recorded
   use.** `proof.printed` is the date (`YYYY-MM-DD`) and `proof.use` one sentence
   in Estonian and English on where and how the part is used. The page shows the date
   beside the print's time and filament. The use and the check's results stay the
   record in `part.json` and `published/check.json`, not on the page: a visitor comes
   to look at the part and print it (amended 2026-12-21). A part printed on several plates has a replay of each
   plate, and the page plays them one after another as one print.
   The date is that of a job in the printer's history whose G-code was kept as
   proof, fetched while the printer's file was still unchanged since before the
   job started (decision 001 of the private khe-workshop-data), and the replay is made
   from that G-code. Only a print of the part's public shape counts, in any filament
   or colour, except in layers that held a private mark: the replay leaves those out,
   and the plate's `note` says so.
   Parts published before 2026-12-11 keep the date and replay they were published
   with.
2. **A photo is optional.** When `proof.photo` is set, the file must exist in
   `published/` and the page shows it; without one, the page is complete.
3. **A part may be published as a draft before it is printed, only on the
   operator's word.** Drafts are otherwise private: every project, printed or not,
   is in the private room built from khe-workshop-data. `"draft": true`
   beside `published: true` publishes a part without `proof`, so the
   family can see it in the public room before spending a print on it. Its page
   shows "Draft, not printed yet" beside its title, as it does in hand on the index, and its link there says "Draft"
   to a screen reader (amended 2026-12-23, when the index became a picture; its card says it in sight).
   Once it is sliced, its replay is made from that slice of its published exports, and
   the page has the Print view and its plates as a printed part's does, with their time
   and filament and no date; the label is what says that nothing has been printed (amended
   2026-12-21, when three drafts were sliced and nothing showed it). A draft whose first
   plates are a trial that may still change its shape has neither until the trial is over:
   the plates shown would be of a part nobody should print yet (amended 2026-12-24). It
   leaves draft when its proof is added and `draft` is removed; the check refuses a
   draft with a proof.

## Alternatives considered

- **Keep the photo required.** It would keep the room empty.
- **A frame from the printer's camera.** It shows the part on the bed, not in
  use, and only when taken before the part is removed.

## Consequences

- A part can go live as soon as it has been printed, used and replayed, or
  earlier as a labelled draft the operator asked for.
- The claim that a part is in use rests on the recorded sentence, not a picture, and
  that sentence is read in the repo, not on the page.
