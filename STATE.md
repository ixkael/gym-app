# State

## Log
- 2026-12-27: step 1 built (data checks, rules, screens, timers, log, backup, offline). Animations are placeholders. Not published; real-phone checks still to do.

- 2026-12-27: published at https://ixkael.github.io/gym-app/ (branch `gh-pages` holds the built files, `main` the source). Real-phone checks still to do.
- 2026-12-27: owner confirmed the current PDF and its data export as the source. The whole week is now in the YAML (version 2.1), with free choice of workout, silks weeks, block pause and a too-close warning. 55 rule/log and 16 browser tests pass. Published 2026-12-27. The rule table in `BUILD_BRIEF.md` describes the older version; `tests/unit/rules.test.ts` has the current cases.
- 2026-12-27: added text logging of other workouts, scale explanations and Full on every day. 58 rule/log and 19 browser tests pass. Published 2026-12-27. Owner allows later updates to this app to be published without asking, as long as they contain nothing personal.
- 2026-12-27: owner chose ring dip, handstand stage 2, publish; adding weight to ring dips left open.
- 2026-12-27: four test animations made (`ring-dip`, `side-bend-45`, `handstand-practice.2`, `warmup-palm-rock`): numbers from `scripts/make-poses.ts` (`npm run make-poses`) into `poses/`, movement and drawing in `src/motion/`, screens in `src/ui/Motion.tsx`. 93 unit and 23 browser tests pass; broken poses shown to fail. The balance test caught the ring dip hanging 4 cm in front of the rings; pose corrected, threshold kept. Not checked: real iPhone, owner's eye.
- 2026-12-27: Decided by Boris: mirror the side bend for the right side; ring dip depth as drawn; adding weight to ring dips decided later.
- 2026-12-27: the nine other Wednesday and wrist-light movements drawn, plus the bar version of the pushdown: 14 moving pictures in all. New: cables, cuffs, rope, machine arm, a hand close-up (`src/motion/hand.ts`), mirroring, a view from behind. 158 unit and 24 browser tests pass. A fresh reviewer compared stills with the texts: the rear-delt flye was misleading from the front (looked like a lateral raise, muscle hidden), now drawn from behind; the punch path was straightened. Small points left: the shoulder-blade reach of the punch is small (about 7 cm), and the closed finger-band position is crowded. Corrected flye not re-reviewed by the fresh reader. Not checked: real iPhone, owner's eye. Published 2026-12-27.
- 2026-12-27: owner finds the 14 pictures fine. Added a free order of exercises: Menu, "Do another exercise next" (`doNext` in `src/store/workout.ts`); what is left comes back afterwards, pairs stay together, easy sets move with their exercise. 161 unit and 25 browser tests pass. Published 2026-12-27.
- 2026-12-27: owner asked for a prototype with real anatomy (BodyParts3D, CC BY 4.0) on the ring dip and lateral raise, not published in the app.
- 2026-12-27: prototype finished: private page https://claude.ai/artifact/57mfraWrkyAMgq6tcB5Uhp (slug 21568bcb-4209-4631-a731-29ea090a7d6b), code on the LOCAL, unpushed branch `anatomy-prototype`, `explore/anatomy/` (README there: sources, how to rebuild, limits). 80,000 triangles, 2.3 MB of anatomy; about 30 pictures per second in Safari's engine and Chrome on the laptop; all buttons and turning tested. Joints coincide with the pose files. Not in the app. Not checked: the private page itself as served, a real iPhone.
- Gap that matters: the source has no latissimus and no rectus abdominis. The latissimus is a main muscle on Thursday (pull-ups, pulldown). Z-Anatomy has them, under CC BY-SA 4.0 (adapted meshes must be shared alike).
- 2026-12-27: owner found the helping muscles too pale and asked for a zoom option. The 3D page now has them in blue (violet and green as buttons) and one Zoom in / Zoom out button on the picture. Tested in Safari's engine and Chrome. The app's own drawings are unchanged (red stripes, no zoom).
- 2026-12-27: Decided by Boris: 3D anatomy as the style; close-up on the working muscles first; missing muscles from Z-Anatomy, share-alike; adding weight to ring dips still open.
- 2026-12-27: missing muscles added (local branch `anatomy-in-app`). Source: Écorché, which carries Z-Anatomy's muscles in the BodyParts3D frame; shared bones agree within 0.2 mm. Ends lie within 1.1 mm of their bones (limit 1 cm). Build: `scripts/anatomy/`.
- 2026-12-27: 3D body in the app for 13 of 14 pictures (`src/motion/rig.ts`, `scene.ts`, `mirror.ts`, `src/ui/Motion.tsx`); the finger band stays a drawing. 228 unit tests pass. Found and fixed: the "Position" button got stuck on some positions, in the published drawings too (rounding in `momentAt`).
- 2026-12-27: two fresh reviews. Code: five faults fixed (position lost on side change, camera fighting a drag, stretched picture after rotating, camera passing through the body, drawing behind the How-to sheet). Pictures: serious faults fixed (names on covered muscles, sagging deltoid, pec deck stopping with the hands 24 cm apart, bar on the knuckles, upper rectus behind the ribs); on a second look at front views the reviewer found none left. Small points left: cartilage tips poke through the upper rectus; overhead the front deltoid is a narrow ribbon; side-bend feet are side by side although the text says staggered; the ring inset covers part of the near hand.
- 2026-12-27: 228 unit and 29 browser tests pass on the published build. Published 2026-12-27.
- 2026-12-27: speed 30 pictures per second (the cap) in Safari's engine on the laptop, about 2 s to first load, both with the computer busy. Not checked: a real iPhone, battery, heat.
- 2026-12-27: Decided by Boris: the 3D body runs smoothly on the phone; the small picture keeps close-up and whole body; adding weight to ring dips decided later.
- 2026-12-27: Thursday's seven movements drawn on the 3D body: 21 moving pictures in all (`scripts/make-poses.ts`, section "Thursday"). New in the pose files: `palms` (which way each palm faces), `through` (a position passed without stopping; the buttons skip it), `false_grip`; new equipment in `src/motion/kit.ts`, `scene.ts`, `draw.ts`.
- 2026-12-27: two fresh reviews. Pictures: four serious faults (ring at the wrist instead of in the hand, rings cutting the ribs, bar through the throat, elbow folded to 10 degrees) corrected; the same reviewer found them gone and nothing new that is serious. Code: two serious faults that stills cannot show. The forearm's muscles jumped to the other side when the elbow passed 90 degrees, ALSO IN THE PUBLISHED ring dip, punch and pushdowns; the shoulder snapped in the pull-up. Both fixed in `src/motion/rig.ts`; now at most 14 degrees of turn between pictures (was 180), with a permanent check. The older pictures were looked at again by me, not by a fresh reader.
- 2026-12-27: 337 unit and 31 browser tests pass on the published build. Small points left: a ring grazes the side of the chest by 1-2 cm on the way into the dip (turned a little earlier since, not re-reviewed); shreds of latissimus show through the lower trapezius on the row; the curling elbow drifts forward up to 10 cm. Not checked: the new pictures on a real iPhone.
- 2026-12-27: Decided by Boris: Thursday's pictures are fine; the hip thrust is on a machine; adding weight to ring dips decided later.
- 2026-12-27: Friday's eight and Monday's four other movements drawn (`scripts/make-poses.ts`, section "Monday and Friday"). New in the body: toes with their own hinge, a straight Achilles tendon (`scripts/anatomy/feet.py` patches `body.bin`), a bent knee that shows which way the leg is turned; machine pads that travel with the body. New check of hip, knee and ankle range; it caught the leg press (ankle bent 49 degrees) and the tibialis raise, both corrected. 518 unit and 32 browser tests pass. The older pictures were looked at again by me. 
- 2026-12-27: two fresh reviews of the leg days. Pictures: five serious faults (bent knees at the wall, tendon marks beside the tendons, kneecap standing off, machine arms without a frame, one hand missing the chop handle); second look: three gone, two better, nothing new that is serious. Code: nothing serious; hands were 3 cm beside the handles, one machine arm changed length, a foot dipped 1 cm into the floor: corrected, with checks for the hands and arms. The tendon marks moved in the older pictures too. 526 unit and 32 browser tests pass on the build that is published.
- Small points left: the kneecap stands off a little in deep bends (leg press most); the hamstring tendon mark lies over the glute in the back extension; tendon scraps behind the far knee in the leg curl; the older pictures were not re-reviewed by a fresh reader. Not checked: a real iPhone.
- 2026-12-27: Decided by Boris: leg-day pictures not looked at yet; adding weight to ring dips decided later.
- 2026-12-27: Saturday's six and Sunday's three drawn (`scripts/make-poses.ts`, section "Saturday, the mixed day, and Sunday"): every exercise of the week now has a moving picture, 42 in all. Kneecap sinks into the groove (gap at most 5 mm, was 14.5 mm). The rectus runs straight from pubic bone to ribs (`scripts/anatomy/belly.py`); it kinked in the crunch. The front of a straight arm raised past about 45 degrees no longer jumps by 90 degrees (`armFront` in `rig.ts`). New checks: elbow and shoulder range, one per movement, kneecap, rectus. Reviews: next line.
- 2026-12-27: three fresh reviews. New pictures: one serious fault (crunch rope through the skull half way). Code: one serious fault that stills cannot show (hands through each other in the Y-raise). Both corrected, each with a check; the collision measurement repeated on the new path finds nothing; the pictures were looked at again by me, not by the reviewer. Older pictures (32, first fresh read after three changes to the body): nothing serious. The rule for the front of a raised arm is now shared by the 3D body and the drawing (`armFront` in `skeleton.ts`). 660 unit and 32 browser tests pass on the published build.
- Small points left: angular bend of the upper triceps at the armpit with the arm overhead (overhead extension, handstand, shoulder press); rings end at the upper rather than lower ribs in the ring row; belt plate slants with the body instead of hanging; blue sliver below the knee in the split squat; small holes in the oblique in the side bend; trapezius and latissimus cut through each other in the row; thigh pad of the leg curl floats. Not checked: rectus in the side bend and chop (hidden there), a real iPhone.
- 2026-12-27: Decided by Boris: Saturday, Sunday and leg-day pictures not looked at yet; full session on the phone not tried; adding weight to ring dips decided later; the skull is see-through in every 3D picture (`SKULL` in `scene.ts`).
- 2026-12-27: ring push-up, tuck front lever, pistol squat to a box, and stages 1 and 3 of the three skills drawn (`scripts/make-poses.ts`): 51 moving pictures, every exercise and stage. The long head of the triceps now passes round the head of the arm bone (`scripts/anatomy/triceps.py`, `sling1`/`sling2` in `rig.ts`). Toes flatten only near the floor (`toesDown`). Reviews: next line.
- 2026-12-27: four fresh reviews. Corrected: triceps surface up to 69 of 552 points inside the head of the arm bone, now about 10 at most (pull-up) when last scanned; free handstand kicked off both feet at once; ring push-up hands 13 cm ahead of the shoulders (now 5) and a strap through the arm; toes 2.6 cm inside the wall (now 0.2); foot flicked round in the front lever; toes jumped 1.7 cm; a low ring inside the ribs' muscle. Last reader: armpit kink gone, a pointed bend is left. 936 unit and 33 browser tests pass on the build.
- Left as they are (small): ring 3 cm into the outer hip in ring support stage 3 and 4 cm into the side in muscle-up stages 2-3; open-looking fingers on the rings; faint lower jaw; hamstring tendon hook and two small tears in the side muscle (leg curl, side bend).
- 2026-12-27: Decided by Boris: phone session not tried; the nine newer pictures and the leg-day, Saturday and Sunday ones not looked at; adding weight to ring dips decided later. So step 2 (corrections from a phone session) had no input.
- 2026-12-27: the eight warm-up steps without a picture drawn (`scripts/make-poses.ts`, section "Warm-ups"). New: even speed (`steady`), bike crank, elastic band, chosen close-up (`close_on`), captions for warm-up steps (`poses` in `programme.yaml`). The turn of a well-bent leg is now read from the knee also when the leg lies on its side (`rig.ts`); the 50 older 3D pictures did not change (largest difference below 1e-9). Reviews: next line.
- 2026-12-27: two fresh reviews. Pictures: one serious fault (reversed palm rock bent the loaded wrist to 113 degrees; now at most 93, with a check at 100). Code: arms spinning on the way down in the circles (now under 10 degrees per picture, the triceps piece 20), hand through the lifted thigh, toes 2.6 cm into the floor, captions staying on during the return, dumbbell hand drawn open without 3D; all corrected, the first four with checks. The corrected pictures were looked at again by me, not by the reviewers. 1068 unit and 34 browser tests pass. 59 moving pictures. Published 2026-12-27; every file of the live site is identical to the build.
- Small points left: the ankle circle is small in the whole-body picture; the armpit muscles look ragged in the chest sink; the Zoom button covers one foot in the hip rotation; thighs overlap the bike saddle by up to 5 cm.
- 2026-12-27: Boris asked for tips on every exercise, a moving picture for every exercise, and a flag when a set should be added. Tips (`tips` in `exercises.yaml`: form, feel, full_set, why; 63 blocks: 41 exercises, 9 skill stages, 13 replacements). One shows during each set in turn, three while resting, all four under "How to".
- 2026-12-27: the 13 replacements for taken equipment drawn (`poses/<exercise-id>.substitute.json`, `scripts/make-poses.ts`): 72 moving pictures; no exercise, stage, replacement or warm-up step is without one. The older pose files did not change. Looked at by me in the app, not by a fresh reviewer.
- 2026-12-27: sets the programme adds for the block's focus are flagged, with advice to do or leave out and a "Leave out" button (`extraAdvice` in `src/rules/progress.ts`, `leaveOutExtra` in `src/store/workout.ts`).
- 2026-12-27: two fresh reviews. Tips: about 40 corrected, mostly "stop when form fails" (that is failure; the programme keeps reps in reserve) and three that carried on through sharp pain or a tendon warning. Code: seven faults corrected (skipping the extra set held the weight back; halves of a pair advised differently; lost rest). The corrections were not re-reviewed. On a 759 px high screen the button slid off during a hold with the screen-lock warning; corrected. 1275 unit and 38 browser tests pass. Published 2026-12-27; every file of the live site is identical to the build.
- Small point left: "Leave out" cannot be undone.
- 2026-12-27: Boris asked why each exercise and not a similar one. `choice` in `exercises.yaml`: 44 exercises, 2-4 alternatives each, shown under "How to" and in "Look at the movements". A fresh reader checked all against the PDF: 13 faults, all corrected (corrections not re-read). Published 2026-12-27, live site identical to the build.
- 2026-12-27: Boris asked for a history with edit and delete. `src/ui/History.tsx`; `addSet`, `removeSet`, `moveTo` in `src/store/workout.ts`; `replaceWorkout` in `src/store/db.ts`. Not reviewed by a fresh reader. 1280 unit and 41 browser tests pass. Published 2026-12-27; every file of the live site is identical to the build.
- 2026-12-27: Boris asked about the blocks and missed the muscle-up and ring pull-ups. Muscle-up transitions are on Thursday and on Sunday without silks. Ring pull-ups are not in the PDF; whether to add them is open.

## Decided by default (change in the file named)
- 2026-12-27: Decided by default: corrections to a past workout are kept only when "Save changes" is pressed; removing a set takes both sides; moving a workout to another date moves its times too, so that "last time" follows the new order; deleting asks once and is final. Correcting a skill answer does not change the stage in Settings.
- 2026-12-27: Decided by default: tips give no rep numbers (they change by week; `exercises.yaml`). On an extra set the flag replaces the tip. Extra set advised against on a Yellow or Red day, after a set marked harder, after a set below the range, or if no usual set was done (not left to the person alone, because the programme wants all well). Leaving out drops both halves of a pair. An extra set never counts against adding weight. With the screen-lock warning on, no tip during a timed hold. Other exercises are never flagged, because the programme adds sets only to the focus. Leg-press replacement drawn as one leg on the press, split-squat replacement as a step-up.
- 2026-12-27, warm-ups: captions written for the app, for the owner to review. Circles in one sequence (neck, arms, right hip, right ankle; about 22 s; button for the other leg). Band tied in front, one arm at a time, elbow 62 degrees out from straight ahead. Wrist curl and tilt kneeling at a bench, one dumbbell. In the hip rotation the leg that turns in drops less (55 degrees) than the other (75). Bike about 55 turns a minute. No muscles marked. All in `scripts/make-poses.ts` and `programme.yaml`.
- 2026-12-27: Decided by default: a fifth text, "Lower under control.", for muscle-up stage 3 (not a jump back to the hang, because the loop has to come down; `exercises.yaml`). Box about 43 cm high; lean 14 degrees in ring support stage 3; push-up rings 13 cm up and 64 cm apart; kick-up with the front foot down until the back leg is high; the two short upper pieces of the triceps may turn 35 degrees per 1/60 s in the test (not 20, because they take up the arm's turn in 4-7 cm). All reversible in `scripts/make-poses.ts`, `rig.ts`, `body.test.ts`.
- Owner agreed: lateral raise both arms, L-sit in Core, GitHub Pages. Stages 2/2/2 (handstand, ring support, muscle-up) come from the current programme.
- If last night is Yellow, the app asks for the night before; two Yellow nights make today Red.
- Owner's rule: Full is always offered, also on Yellow and Red days, and is then the whole session unreduced. Core keeps the Yellow limits. Both are recorded as an override where not suggested.
- The soreness scale and reps-in-reserve texts (`explanations` in `programme.yaml`) were written for the app; owner to review.
- Workouts outside the programme are logged as text (`activities`), with an optional push/pull/legs type that feeds the too-close warning.
- "Harder than planned" on a set stops the advice to add weight, because the rule needs the listed RIR.
- No add-weight advice in the deload week.
- With a rest range (60-90 s) the timer runs to 90 s and signals at 60 s.
- Holds have a 5 s lead-in. A stage move back needs two misses at least 7 days apart.
- `standard_sets: 3` was added to the ring support stages in `exercises.yaml`.
- Offline support is a small script of our own, so an update can never replace the app mid-session.
- Silks weeks are assumed unless the owner answers No (the programme says most weeks have silks).
- Friday's warm-up includes the palm-loading steps, because the programme lists them for handstands.
- Block B's "2 easy reps" of transitions on Thursday is 2 sets of 1.
- Block changes do not apply to the wrist-light session.
- When extra sets push a session past 70 minutes, the last bonus exercise outside the focus is dropped and the warm-up screen says so (Floor Legs in Block A).
- Drawing (shown without 3D): shaded mannequin in SVG (not a stick figure), side view turned 14° so both arms and legs show. Change in `CAMERAS`, `src/motion/draw.ts`.
- "Look at the movements" on the home screen opens every picture without starting a session.
- Ring turn-out drawn at 45°; dip depth stops with the upper arm just above horizontal. Dip timing 2.5 s down, 0.5 s pause, 1.3 s up, 0.8 s turning out; handstand and palm-rock timings also chosen here. Side bend uses the programme's tempo.
- Decided by default: style accepted (the answer was left blank, but the next nine were asked for).
- The app's "left side" of the side bend is drawn lying on the left side, which works the right obliques; "right side" is the mirror image. Swap with `drawn_side` in `scripts/make-poses.ts`.
- L-sit drawn on rings, not parallettes. Lateral raise and rear-delt flye with two crossed cables. Pec deck with handles. Dead bug shows both sides in turn.
- The rear-delt flye has `views: [back]` in `exercises.yaml` (was front).
- The rope pushdown has its own picture although `exercises.yaml` lets it share the bar version's.
- Timings of the ring support, L-sit and punch are chosen here; the others use the tempo in `exercises.yaml`.
- Wrist marked "loaded" on the palm rock because the step has `loads_wrists`.
- To settle: the Ring Push card says "no dip belt" but also "add weight" to ring dips. The app logs added weight and leaves the method to the owner.
- Coaching text for the 32 added exercises (setup, cues, mistakes, tendons, movement) was written for the app and needs the owner's review.

- 3D body: the small picture shows a close-up and the whole body side by side; names only in the close-up; "Turn around" and "Rotator cuff" change the view. Close-up directions: `SEEN` in `src/motion/scene.ts`.
- Side bend: the close-up is from behind, because the plate hides the muscle from the front.
- Helping muscles are blue in the drawings and body map too (were red stripes), to match.
- The external oblique's tendon sheet over the rectus is cut away, and the internal oblique left out (fully covered).
- Shoulder blade turns up 0.15 of the raising beyond 30 degrees (about a third in life), because the pose files keep the joint out.
- Row: a seated machine with an upright chest pad and swinging arms (the text fits several machines). Muscle-up: band from ring to ring under the thighs. Pulldown: pulley high and in front. Wrist curl: kneeling at a bench, both arms, one repetition palm up and one palm down in turn, same dumbbell drawn for both.
- Pull-up: the body leans back about 20 degrees at the top, so that the bar passes in front of the throat. Grip 30 cm either side of the middle.
- Timings where the texts give none: pull-up 1.1 s up; muscle-up 1.5 s up, 1.3 s over, 2.7 s down; face pull 1.1 s, 0.9 s, 2 s back.

- Leg press: seat 18 degrees from flat, feet high on the plate, knees to about 85 degrees. Hip thrust: pad on two arms pivoting behind the bench. Calf raises: 2 s in the stretch. Other timings chosen here where the texts give none.
- Chop: cable on the right counts as the app's "right side" and marks the right external oblique. Split squat and knee drive: the "right side" is the working leg.
- Saturday and Sunday: dip on two parallel bars 50 cm apart; bench 14 degrees from upright (shoulder press), 30 degrees from flat (incline press), 58 degrees from flat (Zottman curl). Overhead extension from a pulley at head height. Crunch: thighs stay upright, trunk curls. Y-raise facing the pulleys, right hand in front. Ring row: heels on a bench at about half a metre. Timings chosen here where the texts give none.

## Where this fits
- Goal (`BUILD_BRIEF.md`; no GOALS.md, so my reading, not agreed): a phone app that guides one person through their gym week: what to do, how to do it well, how long to rest, what they lifted last time.
- Every exercise, skill stage, replacement and warm-up step has a moving picture; every exercise, stage and replacement has tips; extra sets are flagged; each exercise is compared with similar ones; past workouts can be corrected or deleted.
- Biggest open risk: battery and heat over a full hour on the phone; a whole session has not been recorded. Boris has not yet looked at the leg-day, Saturday, Sunday, nine newer, eight warm-up and thirteen replacement pictures, nor read the tips.

## Work planned (plan not written yet)
1. **Corrections from a real phone session** (1-2 h, my estimate; M5). Do: change what Boris notes on tips, pictures, extra-set flag, timers, battery, heat. Data: one full session, notes with the exercise name. Passes if: each note is answered by a change or a reason, all tests pass; else the note stays open here.
2. **Small picture faults** listed in the log (about 1 h, my estimate; M5): pointed triceps bend, rings against hip and side, open fingers on the rings; undo for "Leave out". Passes if: a fresh reader finds nothing serious, ring arc inside the body 0 cm.
3. **Fresh review, publish** (about 15 min; M5). Include the history screen, which had no fresh review. Unit and browser tests on the build, also at 759 px height (not in the test suite yet); live site identical to the build.

## Before you pick a level
| Way to run it | Covers | Stops for you | Subagents | Main risk |
|---|---|---|---|---|
| Step by step (A, normal) | your corrections, a few at a time | after each group | none | slow |
| **Standard (B, normal)** | your corrections, review, publish | none expected | 2 reviewers | a movement looks wrong although tests pass |
| Long run (C, long) | steps 1-3 | none expected | 3 reviewers | work on small faults that a phone session would rank differently |
- Recommendation: standard, after one real session with the phone. Without one there is nothing in step 1 to do.
- Not forecast: whether to add ring pull-ups; how a workout moved to another date counts for "last time".

## Next session prompt
/resume
do:     step 1: corrections from a real phone session
why:    tests the app where it will be used
level:  B        <- A checkpoint | B gated | C autonomous
run:    normal   <- normal | long
- full session on the phone ..... b   <- a went well | b problems in notes | c not tried
- tips and comparisons .......... a   <- a fine | b corrections in notes | c not read
- ring pull-ups ................. a   <- a leave out | b instead of the pulldown
- extra-set advice .............. a   <- a fine | b too strict | c too loose
- pictures not yet seen ......... a   <- a fine | b corrections in notes | c not looked
- adding weight to ring dips .... c   <- a belt | b vest | c decide later
notes:
Files: STATE.md (record and this prompt); exercises.yaml (tips); scripts/make-poses.ts (body angles)
