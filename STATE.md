# State

## Log
- 2026-12-27: step 1 built (data checks, rules, screens, timers, log, backup, offline). Animations are placeholders. Not published; real-phone checks still to do.

- 2026-12-27: published at https://ixkael.github.io/gym-app/ (branch `gh-pages` holds the built files, `main` the source). Real-phone checks still to do.
- 2026-12-27: owner confirmed the current PDF and its data export as the source. The whole week is now in the YAML (version 2.1), with free choice of workout, silks weeks, block pause and a too-close warning. 55 rule/log and 16 browser tests pass. Published 2026-12-27. The rule table in `BUILD_BRIEF.md` describes the older version; `tests/unit/rules.test.ts` has the current cases.
- 2026-12-27: added text logging of other workouts, scale explanations and Full on every day. 58 rule/log and 19 browser tests pass. Published 2026-12-27. Owner allows later updates to this app to be published without asking, as long as they contain nothing personal.
- 2026-12-27: owner chose ring dip, handstand stage 2, publish; adding weight to ring dips left open.
- 2026-12-27: four test animations made (`ring-dip`, `side-bend-45`, `handstand-practice.2`, `warmup-palm-rock`): numbers from `scripts/make-poses.ts` (`npm run make-poses`) into `poses/`, movement and drawing in `src/motion/`, screens in `src/ui/Motion.tsx`. 93 unit and 23 browser tests pass; broken poses shown to fail. The balance test caught the ring dip hanging 4 cm in front of the rings; pose corrected, threshold kept. Not checked: real iPhone, owner's eye.
- NEXT: owner judges the style. If clear, draw the 9 other Wednesday and wrist-light movements; if not, compare a 3D figure or video first.

## Decided by default (change in the file named)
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
- Figure: shaded mannequin in SVG (not a stick figure), side view turned 14° so both arms and legs show. Change in `CAMERAS`, `src/motion/draw.ts`.
- "Look at the movements" on the home screen opens every picture without starting a session.
- Ring turn-out drawn at 45°; dip depth stops with the upper arm just above horizontal. Dip timing 2.5 s down, 0.5 s pause, 1.3 s up, 0.8 s turning out; handstand and palm-rock timings also chosen here. Side bend uses the programme's tempo.
- The side bend is always drawn lying on the left side, also when the app asks for the right side.
- Wrist marked "loaded" on the palm rock because the step has `loads_wrists`.
- To settle: the Ring Push card says "no dip belt" but also "add weight" to ring dips. The app logs added weight and leaves the method to the owner.
- Coaching text for the 32 added exercises (setup, cues, mistakes, tendons, movement) was written for the app and needs the owner's review.

## Where this fits
Goal (`BUILD_BRIEF.md`; no GOALS.md): a phone app that guides one person through their gym week. Working and published; four movements drawn; the style awaits the owner's verdict.

## Work planned: rest of Wednesday (`BUILD_BRIEF.md`, step 3; starts only if the style is accepted)
1. Corrections the owner asks for on the four pictures.
2. Five Ring Push movements: `ring-support-hold.2`, `l-sit-hold`, `cable-punch`, `cuff-lateral-raise`, `finger-extensor-band` (hand close-up: needs a new hand drawing).
3. Four wrist-light movements: `pec-deck`, `rope-pushdown`, `rear-delt-cable-flye`, `dead-bug`. New equipment: cable, machine, band, dumbbell or cuff, parallettes if listed.
- Same tests and thresholds as now (`tests/unit/motion.test.ts`; its list of four must grow), then publish.

## Before you pick a level
Standard (B, normal) recommended: the verdict on the style decides everything after it.

## Next session prompt
/resume
do:     apply my corrections, then draw the other nine Wednesday movements
why:    every exercise on Wednesday shows how it is done
level:  B
run:    normal
- is the style clear enough ..... _   <- a yes | b yes, with changes in notes | c no, compare 3D or video
- side bend, right side ......... a   <- a mirror the picture | b leave as it is
- ring dip depth ................ a   <- a as drawn | b deeper | c shallower
- adding weight to ring dips .... c   <- a belt | b vest | c decide later
notes:
