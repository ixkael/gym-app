# The 3D body

`src/motion/body.bin` (shapes) and `src/motion/body.json` (names, joints) are made by `build.py` from two open models:

| Model | Used for | Licence |
|---|---|---|
| [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) 4.0, © The Database Center for Life Science | bones and most muscles | CC BY 4.0 |
| [Écorché](https://github.com/Charleeh/ecorche), commit `320805e`, with muscles from [Z-Anatomy](https://www.z-anatomy.com/) by Gauthier Kervyn | latissimus, rectus abdominis; cleaned-up external oblique and serratus | CC BY-SA 4.0 |

**Licence of `body.bin` and `body.json`: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).** Changes: selected, simplified, fingers bent, tendon sheet in front of the rectus removed, tied to moving joints. The app shows the credits under "About this 3D body".

## To rebuild
Not needed for a normal build. The sources (about 200 MB) are not kept here.
1. Download `isa_BP3D_4.0_obj_99.zip`, `partof_BP3D_4.0_obj_99.zip` and the two `*_element_parts.txt` tables into one folder and unpack; download `model/ecorche.glb`.
2. `python -I build.py <folder> <ecorche.glb> <output>` (numpy, scipy, trimesh, fast-simplification), then `python -I feet.py <output>` (gives the toes a hinge at the ball of the foot and keeps the Achilles tendon straight), then `python -I belly.py <output>` (keeps the rectus straight between pubic bone and ribs), then `python -I triceps.py <output>` (leads the long head of the triceps round the shoulder joint), then copy both files to `src/motion/`.

It stops if the two models do not line up within 1 mm, or if an added muscle ends more than 1 cm from its bone (now: 1.1 mm at most).

## What is estimated
- Muscles stretch between their bones and do not bulge. Tendons are coloured where a muscle narrows near its ends.
- The deltoid follows a path halfway between straight fibres and turning with the joint (`STRAIGHT` in `src/motion/scene.ts`), chosen by eye.
- The upper end of the rectus is moved about 5 mm forward, onto the front of the rib cartilages.
- The shoulder blade turns up less than in life, because the pose files do not move the shoulder joint inwards. Its inner edge glides on the ribs.
- One man's proportions, stretched along each bone to fit the pose files.
