# VC181 – wooden divider from level 8 + challenge menu (Safe Patch)
Changed: www/levels.js (divider levels), www/game.js (divider bar length: about 40% of the field instead of 48%), www/index.html (time/speed/action buttons and the records line hidden in the challenges menu; the online-challenge room types still use speed/action), app/build.gradle (181 / 1.8.8).
Unchanged: applicationId, signing, save keys, fruit counts, fruit size/physics, lose rule, helper buttons, online server.
Divider levels: 8,12,15,19,23,26,30,34,37,41,45,50,55,60, then every 5 (65..300) = 62 levels (was 50). The area under the bar stays clear above the mouth (VC179 rule).
Menu: «تحديات اللعب» now shows classic + online challenge. Time/speed/action are kept in the code (online rooms use them) but hidden as solo buttons. «تحدي الوقت» as a 4th online room type was NOT added (not confirmed).
Tests run: tools/verify_vc181.js 5/5 (divider list; 44 cross-half pairs: 31 matched, 0 lost; 0 fruit within a radius of the bar on levels <=100); pair-drop levels 1-300 x3: 473/900, 0 lost (VC179: 478); verify_vc172/179/180 pass; e2e online two-browser test passes.
Not tested: real-device feel; full-level solves; whether fruit near the bar looks right on every one of the 62 levels (screenshots of 8 and 12 checked).
