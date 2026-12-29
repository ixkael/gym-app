# Gym session companion

A phone web app for the whole training week, with a free choice of workout. See `BUILD_BRIEF.md` for the full brief and `STATE.md` for progress.

| To do this | Run |
|---|---|
| Check the programme files | `npm run check-data` |
| Try the app on this computer | `npm run dev` |
| Test the rules and the log | `npm test` |
| Test the screens at iPhone size | `npm run build && npm run test:browser` |
| Rebuild the moving pictures after changing body angles | `npm run make-poses` |
| Make the files to publish (`dist/`) | `npm run build` |
| Print the programme as a PDF (needs Google Chrome) | `npm run make-pdf` |

**To change the programme or coaching text**, edit `programme.yaml` or `exercises.yaml`, then build. No code changes are needed.
A mistake stops the build and says where it is. Sessions already logged keep their own copy of the targets.

`scripts/make-poses.ts` holds the body angles, `poses/` the resulting positions and `src/motion` the drawing. `src/rules` holds the training rules, `src/data` the file checks, `src/store` the log, `src/ui` the screens and `src/sw.js` offline use.

The 3D body: shapes in `src/motion/body.bin`, placed by `src/motion/rig.ts`, shown by `src/motion/scene.ts`; sources and licence in `scripts/anatomy/README.md`. The drawing (`src/motion/draw.ts`) is shown where a phone has no 3D, and for the finger band.
