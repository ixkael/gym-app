# State

## Log
- 2026-12-27: step 1 built (data checks, rules, screens, timers, log, backup, offline). Animations are placeholders. Not published; real-phone checks still to do.

- 2026-12-27: published at https://ixkael.github.io/gym-app/ (branch `gh-pages` holds the built files, `main` the source). Real-phone checks still to do.
- 2026-12-27: OPEN: a newer programme export differs from `programme.yaml` for Wednesday (ring dip replaces ring push-up, cable punch replaces pushdown, handstand stage 2, block sets by week). Owner to say which is current. The app still follows the YAML.

## Decided by default (change in the file named)
- Owner agreed: handstand stage 1, ring support stage 2, lateral raise both arms, L-sit in Core, ring push-up report only, GitHub Pages.
- If last night is Yellow, the app asks for the night before; two Yellow nights make today Red.
- Training on a Red day is possible but keeps the Yellow limits (`src/rules/plan.ts`).
- "Harder than planned" on a set stops the advice to add weight, because the rule needs the listed RIR.
- No add-weight advice in the deload week.
- With a rest range (60-90 s) the timer runs to 90 s and signals at 60 s.
- Holds have a 5 s lead-in. A stage move back needs two misses at least 7 days apart.
- `standard_sets: 3` was added to the ring support stages in `exercises.yaml`.
- Offline support is a small script of our own, so an update can never replace the app mid-session.
