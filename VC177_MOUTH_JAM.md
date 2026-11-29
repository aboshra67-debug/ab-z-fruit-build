# VC177 – Unjam fruits stuck over the channel mouth (Safe Patch)
Changed only www/game.js. Unchanged: applicationId, signing, save keys, 300 levels, fruit size.
Cause: the mouth is ~1.3 fruit diameters wide, so two fruits can bridge it and rest (also in the original).
Fix: a fruit resting (speed<.08) in the mouth zone for >0.45s makes the OUTER jammed fruit hop up/outward with a physical velocity so the inner one drops in; escalating hop, cooldown .35s. No teleporting.
Tests: tools/verify_vc177.js (78 two-fruit bridge cases, 8 s): VC175 25 stuck, VC176 17, VC177 1. verify_vc175.js ALL OK. Pair-drop levels 1-300 x3: 299/900 matched, 0 lost (VC176 298).
Fall time release->mouth (levels 1/27/100): 0.58/0.43/1.18 s (VC175 0.70/0.57/1.30).
Not tested: real device; one rare wedge case remains in the sample.
