# VC179 – clear area above the funnel mouth (Safe Patch)
Changed only www/game.js (one constant CLEAR_MOUTH179 = 8.5 radii in scrollCells). Unchanged: applicationId, signing, save keys, fruit counts/pairs per level, fruit size, lose rule.
Like the original (levels 12/13/40 videos): hanging fruit stays in the upper part of the field; the lower part above the funnel is empty so fallen fruit slides to the mouth without piling up.
Measured: lowest visible hanging fruit above the mouth: VC178 min 3.2 radii -> VC179 min 8.5 radii on all 300 levels. Visible fruit count per level about the same (min 13 vs 14).
Tests: verify_vc179.js ALL OK (generic deadlock scenario on levels 6/21/33/60/100 + clearance on 300 levels); verify_vc178.js ALL OK; verify_vc177.js 0/78 stuck; dwell test 0/30 jams; pair-drop levels 1-300 x3: 478/900 matched, 0 lost (VC178 297).
Not tested: real device feel; full-level solves; the old verify_vc175.js is tied to a specific level-6 layout and is replaced by verify_vc179.js.
Original-game measurement: level 1 has only 4 fruits (tutorial); levels 12/13/40 show 40/46/48 (from videos). Level jump in the analysis copy of the original did not work, so no per-level table yet.
