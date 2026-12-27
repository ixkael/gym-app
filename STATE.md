# State

## Log
- 2026-12-27: step 1 built (data checks, rules, screens, timers, log, backup, offline). Animations are placeholders. Not published; real-phone checks still to do.

- 2026-12-27: published at https://ixkael.github.io/gym-app/ (branch `gh-pages` holds the built files, `main` the source). Real-phone checks still to do.
- 2026-12-27: owner confirmed the current PDF and its data export as the source. The whole week is now in the YAML (version 2.1), with free choice of workout, silks weeks, block pause and a too-close warning. 55 rule/log and 16 browser tests pass. Published 2026-12-27. The rule table in `BUILD_BRIEF.md` describes the older version; `tests/unit/rules.test.ts` has the current cases.
- 2026-12-27: added text logging of other workouts, scale explanations and Full on every day. 58 rule/log and 19 browser tests pass. Published 2026-12-27. Owner allows later updates to this app to be published without asking, as long as they contain nothing personal.
- NEXT: three test animations as in the brief, plus one warm-up movement (owner wants warm-up illustrations). Each warm-up step has a permanent `id` for its pose file. Owner judges the style before the rest are made.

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
- To settle: the Ring Push card says "no dip belt" but also "add weight" to ring dips. The app logs added weight and leaves the method to the owner.
- Coaching text for the 32 added exercises (setup, cues, mistakes, tendons, movement) was written for the app and needs the owner's review.

## Work planned: four test animations (decision point in `BUILD_BRIEF.md`, step 2)
- Movements: `ring-dip` (side, front, ring inset; replaces the ring push-up, which left the programme), `side-bend-45` (front), `handstand-practice.2` (side), `warmup-palm-rock` (side; a warm-up step has no `views` field yet).
- Now: `Picture` in `src/ui/Workout.tsx` is the placeholder; the warm-up list has no picture slot; `poses/` is empty; missing pose files are only warnings in `src/data/validate.ts`.
- Rules: brief, "Showing movement". Blend bone directions, not joint positions; fixed hands and feet by inverse kinematics; pause, half speed, still poses with reduced motion; muscles and tendons never told apart by colour alone.
- Tests: bone lengths constant to 1% and contacts within 1 cm over a whole loop (thresholds chosen here, not in the brief); each test shown to fail on a broken pose first; the exercise screen still fits 393 x 852.
- Then stop: the owner judges the style by eye. If it is not clear enough, compare a 3D figure or video before making more.

## Next session prompt
/resume
do:     make four test animations and publish them for me to judge
why:    decide whether this drawing style is clear enough to learn from
level:  B
run:    normal
- main exercise to draw ......... a   <- a ring dip | b ring push-up (old programme)
- handstand stage to draw ....... a   <- a stage 2 | b stage 1
- publish the test animations ... a   <- a yes, to try on phone | b laptop only
- adding weight to ring dips .... c   <- a belt | b vest | c decide later
notes:
