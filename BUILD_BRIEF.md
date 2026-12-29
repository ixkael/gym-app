# Build brief: gym session companion

A phone web app that guides one person through their own gym programme: what to do, how to do it well, how long to rest, and what they lifted last time.

**This prototype covers Wednesday (Ring Push) only.** The structure must let the other days be added as data, without rewriting the app.

## Files supplied

| File | Role |
|---|---|
| `exercises.yaml` | Exercise library: cues, mistakes, muscles, tendons, pose descriptions |
| `programme.yaml` | Wednesday's session, its wrist-light replacement, the warm-up and the rules |
| `Hybrid_Gym_Programme_v2.pdf` | The original programme, for reference |

The YAML files are the master copy. The app never reads the PDF. If the two disagree, ask the owner. Since version 2.2 the PDF is printed from the YAML (`npm run make-pdf`).


## The user

- One person, iPhone 15, no injuries.
- Uses the phone between sets: one hand, sweaty fingers, short glances, poor signal.
- Speaks plain English. RIR means reps in reserve.

## What the app does

### 1. Start
- Asks for last night's sleeping heart rate, soreness from 0 to 10 in today's muscles, whether the wrists are sore, and whether yoga is today.
- Works out Green, Yellow or Red from `rules.daily_status` and says why in one line.
- Green: choose Core or Full. Yellow: offers the wrist-light session. Red: says no gym today.
- Sore wrists: suggests parallettes first, and offers the wrist-light session if they are still sore.
- The person can always override the suggestion. Record that they did.

### 2. Warm-up
- A short checklist, with timers on the timed steps.

### 3. Exercise screen (the main screen)
- **Without scrolling:** name, animation, set number, target reps or hold, RIR, the programme cue, last time's result, and one large button to finish the set.
- **One tap or swipe away:** setup, cues, common mistakes, muscles, tendons, and the substitute if there is one.
- After a set, log weight and reps with large steppers, pre-filled from last time. The rest timer starts by itself.
- **Pairs (5a, 5b):** go straight from a to b, then rest.
- **Per side:** left, then right, then rest.
- **Holds:** count up, and mark the bottom and top of the target range.
- **Practice time:** count down, with a "quality dropped, stop here" button that is treated as a normal finish.

### 4. Finish
- Short summary: what was done, what reached the top of its range, and what to change next time under `rules.progression`.
- For skills, ask whether the stage's standard was met. Suggest moving up or back under `rules.skill_stages`; the person decides.

### 5. Settings
- Block and start date, heart rate baseline, skill stages, backup and restore.

## Showing movement

Movements are stored as **pose data**, not video. One shared component draws them all.

- `poses/<exercise-id>.json` holds 2 to 5 key poses. Each gives 3D joint positions, contact points and timing. Skills with stages have one file per stage.
- Draw a clean, simplified human figure as SVG from the view listed in `exercises.yaml`. Offer a second view where one is listed.
- **Limbs must not change length.** Blending joint positions in straight lines shrinks them, so convert poses to bone directions and blend those. Use inverse kinematics where hands or feet are fixed.
- Hands and feet must stay on the floor, ring, bench or handle.
- Draw the equipment simply: rings and straps, bench, cable, band.
- Highlight primary muscles strongly and secondary ones lightly, on the figure and on a small front/back body map. Use a separate marker for tendons, labelled "loaded".
- Never tell the two apart by colour alone.
- Some details need the listed inset: ring turn-out seen from above. The finger band needs its own hand close-up.
- Provide pause and half speed. Respect the phone's reduced-motion setting by showing still key poses.
- Allow an optional `video` field per exercise for later. Do not build video now.

The text in `motion.poses` describes the movement; the numbers still have to be made. Passing automated tests does not prove that a pose is correct, so the owner must approve each animation by eye.

## Data rules

1. **Exercise IDs are permanent.** Never rename or reuse one.
2. **Logs are independent of the programme.** Each logged set stores its date, exercise ID, exercise name, target at the time, weight, reps or seconds, side, skill stage and programme version. Later edits never change old entries.
3. **Rules are data plus small tested functions.** Do not scatter day names or exercise IDs through the screens.
4. **Validate at build time.** Fail with a readable message when an exercise ID is unknown, a value is out of range, a pair is incomplete or a muscle is not in the vocabulary. A missing pose file is a warning, and the app shows a placeholder.
5. **Show the origin of advice.** `programme_cue` is from the programme. `setup`, `cues` and `mistakes` were added for the app and should be easy for the owner to edit.

## Suggested technology

- TypeScript, React and Vite, with a schema validator such as Zod.
- Home-screen web app with a service worker, so it works fully offline after the first visit.
- IndexedDB for logs. No accounts and no server.
- Unit tests for rules and data; browser tests at iPhone 15 size (393 × 852) using WebKit.

Use something else if there is a good reason, and say what it is.

### iPhone details to check
Confirm these against current documentation and on the real phone:

- Timers must be calculated from a saved start time, because iOS pauses background pages.
- Keep the screen awake with the Screen Wake Lock API. If it fails, tell the user how to change Auto-Lock.
- Web pages on iPhone cannot be relied on for vibration. Use sound plus a large visual change. Sound needs a first tap and may be muted by the silent switch.
- Ask for persistent storage, and offer a backup file through the share sheet. The home-screen app and Safari may keep separate storage, so install before logging.
- Save after every set. Closing the app mid-session must lose nothing.
- An update must never replace the app in the middle of a session.

### Hosting
It needs an HTTPS address. Propose one or two free static hosts and ask the owner before creating accounts or publishing. Programme content on a public address can be read by anyone with the link; logs stay on the phone.

## Build order

Stop for the owner's feedback at the end of each step.

1. **Working session, still pictures.** Data validation, rules, all screens, timers, logging, backup, offline. Placeholders for animations.
2. **Three test animations.** Ring push-up (side and front), 45° side bend (front) and handstand stage 1 (side). **Decision point:** is this style clear enough to learn from? If not, compare a 3D figure or video before making more.
3. **Finish Wednesday.** Remaining animations, wrist-light session, muscle map. Use it for a real session and fix what gets in the way.
4. **Thursday next,** then the other days. Thursday adds belt weight and the Silks-week version.

## Done when (Wednesday)

- [ ] A full session can be completed in aeroplane mode on the iPhone.
- [ ] Locking the phone during a rest and reopening it shows the correct time left.
- [ ] Force-closing mid-session resumes at the same set.
- [ ] Changing `sets: 3` to `sets: 4` in the YAML changes the app with no code edits and leaves old logs untouched.
- [ ] A misspelled exercise ID stops the build with a clear message.
- [ ] A backup can be exported, the data deleted, and everything restored.
- [ ] The main button and steppers are at least 56 px tall, and text is readable at arm's length.
- [ ] The owner has approved every animation.

### Rule tests

| Case | Expected |
|---|---|
| Block A, week 3, Green, Full | Side bend 4 sets; other exercises as listed |
| Block A, week 3, Green, Core | Ends after the side bend; no 5a, 5b or 6 |
| Block A, week 1, Green | Side bend 4 sets; every RIR target is 3 |
| Block A, week 7, Green, Full | Side bend 2, ring push-up 2, ring support 2, L-sit 1, pair 2, finger band 1; RIR 3–4 |
| Block B, week 3, Green, Full | Pushdown and lateral raise 4 sets each; side bend 3 |
| Block C, week 3, Green, Full | Ring support 1 set |
| Any block, week 3, Yellow | Wrist-light at 3 RIR, no side bend, no skills |
| Week 3, Green, wrists still sore | Wrist-light at 2–3 RIR, side bend 3 sets |
| Baseline 52, last night 55 / 56 / 58 / 59 | Green / Yellow / Yellow / Red |
| Baseline 66, last night 71 | Red, because it is over 70 |
| Green heart rate, soreness 5 | Yellow |
| Yellow heart rate two nights running | Next day Red |

## Open questions for the owner

The data uses the stated default until these are answered.

1. **Skill stages.** Handstand is set to stage 1 and ring support to stage 2. What are they really?
2. **Warm-up sets.** The programme asks for 2 lighter sets of exercise 1, but on Wednesday that is handstand practice. Default: 2 easy sets before the ring push-up.
3. **Deload rounding.** Half of 3 sets is 1.5. Default: round up to 2. Handstand time stays at 10 minutes.
4. **Ring push-up progression.** The programme gives no next step after 3 × 12. Options: lower rings, raised feet or a weighted vest. Default: report it and suggest nothing.
5. **Cuff lateral raise.** Both arms together or one at a time? The programme does not say. Default: together. One at a time needs `per_side: true` and takes longer.
6. **L-sit.** Page 7 asks for one 15 s hold after ring support, but the Wednesday card leaves it out. Default: included, in Core.
7. **Heart rate decimals.** Default: round the difference from baseline to the nearest whole beat.
8. **Wrist-light warm-up.** The programme does not give one. Default: the push-day warm-up, with the two palm-loading steps marked "skip if sore".

## Not in this prototype

Camera form checking, AI chat, Apple Health or Watch, accounts, video, and the other training days.

## First message for Claude Code

> Read BUILD_BRIEF.md, exercises.yaml and programme.yaml. Ask me the open questions, then propose a short plan for step 1 only. After I agree, build step 1 and show me how to open it on my iPhone.
