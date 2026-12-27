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
- NEXT: owner looks at the 14 pictures and uses the app for a real Wednesday; then Thursday's movements.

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
- Decided by default: style accepted (the answer was left blank, but the next nine were asked for).
- The app's "left side" of the side bend is drawn lying on the left side, which works the right obliques; "right side" is the mirror image. Swap with `drawn_side` in `scripts/make-poses.ts`.
- L-sit drawn on rings, not parallettes. Lateral raise and rear-delt flye with two crossed cables. Pec deck with handles. Dead bug shows both sides in turn.
- The rear-delt flye has `views: [back]` in `exercises.yaml` (was front).
- The rope pushdown has its own picture although `exercises.yaml` lets it share the bar version's.
- Timings of the ring support, L-sit and punch are chosen here; the others use the tempo in `exercises.yaml`.
- Wrist marked "loaded" on the palm rock because the step has `loads_wrists`.
- To settle: the Ring Push card says "no dip belt" but also "add weight" to ring dips. The app logs added weight and leaves the method to the owner.
- Coaching text for the 32 added exercises (setup, cues, mistakes, tendons, movement) was written for the app and needs the owner's review.

## Where this fits
- Goal (`BUILD_BRIEF.md`; no GOALS.md, so my reading): a phone app that guides one person through their gym week: what to do, how to do it well, how long to rest, what they lifted last time.
- Working and published for the whole week. Every exercise of Wednesday and of the wrist-light session has a moving picture. Other days still show texts, except for shared exercises. One of the six push-day warm-up steps has a picture.
- Biggest open risk: nothing has been checked on the real phone or judged by eye by the owner.

## Work planned: Thursday's pictures (`BUILD_BRIEF.md`, step 4)
1. Corrections from the owner on the 14 pictures and from a real session.
2. Seven movements: `muscle-up-transition.2`, `weighted-pull-up`, `chest-supported-row`, `cross-body-hammer-curl`, `one-arm-cable-pulldown`, `wrist-curl-pair`, and `face-pull` (silks weeks). The flye is done. New equipment: pull-up bar, dumbbells, belt weight, incline bench.
- Same thresholds: bone length 1%, fixed hands and feet 1 cm, jumps 5 cm per 1/60 s, balance on the rings 4 cm. Then a fresh review of stills, then publish.

## Before you pick a level
| Way to run it | Covers | Stops for you | Subagents | Time and cost | Main risk |
|---|---|---|---|---|---|
| Step by step (A, normal) | corrections, then two or three pictures at a time | about 4: after each group | 1 reviewer | no paid compute | slow |
| **Standard (B, normal)** | corrections, then Thursday's seven | none expected, then the end | 1 reviewer | no paid compute | the muscle-up looks wrong although tests pass |
| Long run (C, long) | Thursday, then Friday, Saturday, Sunday and Monday | only if a movement cannot be made readable | up to 6 reviewers | several times the standard run | a style fault copied into some 30 pictures |
- Recommendation: standard, because the owner has not yet judged the first 14.
- I would decide on my own: grips and equipment variants; viewing angles.
- Likely problem: the muscle-up transition, where hands, rings and elbows move together; early sign: the hand or bone-length test fails; I would add key positions.
- Gates: the tests above and the fresh review. Stops at any level: none expected.
- Not forecast: a view from behind for the rear-delt flye; an own picture for the rope pushdown.

## Next session prompt
/resume
do:     apply my corrections, then draw Thursday's seven movements
why:    every exercise on Thursday shows how it is done, as Wednesday now does
level:  B        <- A checkpoint | B gated | C autonomous
run:    normal   <- normal | long
- the 14 pictures ............... a   <- a good | b corrections in notes
- "left side" of side bend ...... a   <- a lying on the left | b working the left
- rear-delt flye from behind .... a   <- a keep | b back to the front
- adding weight to ring dips .... c   <- a belt | b vest | c decide later
notes:
