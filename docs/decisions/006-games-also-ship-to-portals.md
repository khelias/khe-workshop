# ADR-006: A game also ships to game portals from the same source

- **Status:** Accepted (2026-12-26)
- **Related:** [ADR-001](001-published-parts-carry-their-proof.md), [estate ADR-056](https://github.com/khelias/khe-architecture/blob/main/decisions/056-the-workshop-publishes-its-own-rooms.md)

## Context

A game on a part's page is found only by someone who already visits the room. Game
portals (CrazyGames, itch.io) have the players, take a game as a zip played in a
frame from their own address, and forbid links out and a full-screen button of the
game's own.

## Decision

1. **`scripts/portal_build.py <id> <out>` builds a game alone, in English, from the
   same markup, scripts and pictures as its page.** No copy of the game is kept.
2. **The portal build has relative paths only and nothing of the site:** no header,
   statistics question, step files, links or full-window button.
3. **Over the Edge is the first.** Another game joins by name in the script.
4. The licences stay: the code MIT, the game CC BY-NC.

## Alternatives considered

- **A separate copy of the game for portals:** two games that drift apart.
- **A frame of khe.ee's page on the portal:** forbidden links and the full-window
  button come with it, and the game then stops when the home server does.

## Consequences

- A change to the game reaches the portals only when a new zip is uploaded, by hand.
- The portals count their own players; khe.ee's count does not see them.
