# VC175 — fix: fruit resting on a hanging fruit deadlocks the level

Seen in the user's video (level 6, 30/34): a released lemon came to rest on a hanging blueberry. The blueberry's spawn
check (`clash`, 1.9 fruit radii) saw the lemon and kept the blueberry pending forever, while the lemon could not fall
because the blueberry's static hang body held it. Both were the last two fruits of the level.

Fix (www/game.js, `releaseFruit` + pendingDrop loop only):
- When a hanging fruit becomes pending and a falling fruit above it is inside its spawn zone, its static hang body is removed
  (`hbOff`) so the fruit above can fall; it is removed again every retry while pending.
- If the pending release is cancelled (caged/stung/ice/hidden) the hang body is restored with `syncHangBody`.
Not changed: levels, save keys, applicationId, signing, online module.

Test: `node tools/verify_vc175.js` (level 6 lemon on blueberry). Mutation check: with the fix reverted the blueberry stays
pending after 41 taps and the test fails.
Limit: a fruit resting on a hang fruit that is itself blocked by another resting fruit is a chain; it resolves when the
lowest hanging fruit is tapped (not changed).
