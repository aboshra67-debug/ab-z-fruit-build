# VC178 – match motion, mouth jam, easy first levels (Safe Patch)
Changed only www/game.js. Unchanged: applicationId, signing, save keys, 300 levels, fruit size.
1. Mouth jam: trigger 0.25s (was 0.45), cooldown 0.25s. Realistic crowding test (24 runs): VC177 2 jams >1s, VC178 0. Two-fruit bridge test: 1/78 stuck after 8s (VC175 25, VC176 17).
2. Easy first levels: channel mouth width 1.44x fruit at level 1 easing linearly to the original 1.2x at level 15; later levels unchanged.
3. Match motion (values measured from the original): pop x1.25 for ~0.19s, hold, hop arc (apex ~4r) ~0.42s with spin ~540deg/s, lid opens on descent, basket pulse (x1.10, 0.18s; original measured x1.125). Pair is counted at the end of the hop (0.73s total, was 0.55s).
Tests: verify_vc178.js ALL OK, verify_vc175.js ALL OK, verify_vc177.js 1/78 stuck, pair-drop levels 1-300 x3: 297/900 matched, 0 lost (VC177 299). Headless-Chrome frames of the animation checked visually.
Not tested: real device smoothness; hop timing vs original frame by frame; full-level solves.
