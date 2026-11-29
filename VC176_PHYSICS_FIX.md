# VC176 – Physics closer to the original (Safe Patch)
Changed only in www/game.js (physics constants + release kick/spin). Unchanged: applicationId, signing, save keys, 300 levels.
- gravity.scale 0.001626 -> 0.00366 (~3600 px/s2 measured; original 4573 on 900px = ~3658 on 720px)
- fruit frictionAir 0.002 -> 4e-5 (~1%/s like the original)
- fruit friction .004 -> .22; slope/wall/floor friction -> .22; restitution .05 -> 0
- release: initial push 20 px/s, random spin +-120..200 deg/s after 0.09 s
Tests: tools/verify_vc175.js (deadlock) ALL OK; tools/verify_levels176.js pair-drop on levels 1-300 x3 pairs: new 298/900 matched, 0 lost, avg wait 2.18s; VC175 293/900, 0 lost, 2.48s.
Not tested: real device feel, level difficulty/online timing re-balance, LoseTimer rule.
