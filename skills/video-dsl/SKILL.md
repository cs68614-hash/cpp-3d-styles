---
name: video-dsl
description: Write, check, preview and render .story, .director and .film scripts for this fork's VideoDSL v1. Use for multi-shot animation, camera edits, local GLB staging or C++ study plates.
---

# VideoDSL v1

Work at the repository root. For a script-only response return plain source in the requested language. Do not invent syntax or asset files. For a production request plan the beats in seconds, then write the script, check it, render proof frames around cuts, refine and export. Keep the editable script alongside the result. For new C++ study designs see the separate code-to-video-cpp workflow.

## Challenge edits

See examples/ring.json and run `node examples/ring.ts examples/ring.json > out/show.film` after creating out/. The same scene continues with explicit shot offsets. Inside a shot `score 2 of 12 remaining 96f` displays active teams and a countdown. The remaining time must cover the shot. Use `punch "FINAL" 0f 24f at 0.5 0.81 size 0.1 #ffec48` for animated display text. Match narration and camera positions to the chosen finalists. [Audio and export](../../docs/ring.zh-CN.md).

## Reverse a local clip

Run `node video/cli.ts reverse clip.mp4 -o output/new-name --verify --json`. Inspect keyframes.jpg and analysis.json before editing scene.film. Treat assumed fields and Vision labels as hypotheses. Compare the left source with the right render in compare.mp4, preserve observed shot boundaries and match the largest silhouette first. Check and re-render under a new name. Only the calibrated five-ball study has automatic camera refinement. See [import details](../../docs/reverse.zh-CN.md).

## Dialogue scripts

For a short two-character exchange, use .story and keep the names consistent. The first character is the orange left robot, the other is teal. The local planner sets up blocking, lenses, cuts, actions and captions. No model call is needed. For other characters, locations or exact timing use .director.

```text
story "借来的光" rooftop
小橘：还记得那年的灯会吗？
阿蓝（歪头） 30f
cut festival
阿蓝（亮灯）：给你留的。
```

- Use exactly two distinct names (1–16 letters, digits, underscores or hyphens). Each line is one shot. Use up to 64 shots. Text after the colon is spoken as written, up to 68 characters. Omit the gesture for a punctuation-based default. Write a duration instead of a colon and text for a silent gesture, 24–240 frames at 24 fps. English parentheses and colons also work.
- Gestures are 点头 nod, 摇头 shake, 挥手 wave, 指向 point, 亮灯 light, 歪头 tilt, 低头 bow, 惊讶 surprise, 眨眼 blink. Use either spelling in .story and English in .director.
- Start on rooftop (default), festival or studio. Put cut SET between shots to switch sets. Returning to a set resumes its scene clock. For a longer example see examples/echo.story.
- Run `node video/cli.ts plan examples/echo.story -o out/echo.director` to edit individual shots. Keep the original story. Check and render the version you actually edited.

## Director DSL

For staged stories prefer a .director script. For exact keys or hand-edited cameras use .film. The first command selects the grammar. Give the same source file to check, board, still, studio, render or compile. Run `node video/cli.ts lower story.director -o out/story.film` to inspect the expansion. Run `node video/cli.ts board story.director -o out/board.png` for up to 64 midpoints and beat notes. Check adjacent frames separately. Keep both sources when handing off a director project.

```text
director "归途" 960x540 24fps
scene dusk {
  mood twilight
  cast bird crane #fff1cf at (-3,0,0)
  cast light lantern #ff9933 at (0,-1,-2)
}
take establish dusk 3s {
  beat "纸鹤从左边进入画面"
  frame full (0,0,0)
  push 15%
  move bird (0,0,0) linear
  flap bird 2
}
take pass dusk 3s {
  beat "跟随纸鹤，灯笼从身后掠过"
  frame medium bird yaw -15 pitch 8
  orbit 30
  move bird (3,0.5,0) linear
  turn bird (-12,10,5) during 20% 80%
  flap bird 2
  fade 0s 10f
}
```

- Declare scene blocks with the same commands as .film. Optionally use one mood (twilight, moonlight, daylight or studio) instead of declaring sky, horizon and ambient. It adds lights too.
- cast ID crane|lantern|robot COLOR [transform] expands to a named group of 3D meshes. Leave names starting with ID_ free. A crane faces +X. Use model for supplied GLB actors.
- scatter ID SHAPE MATERIAL COUNT in V V size MIN MAX seed N creates a group of 1–256 meshes between two corners. Use an integer seed 0–100000. Use a declared material. Exclude facet, which requires explicit vertices.
- take ID SCENE DURATION { ... } schedules a shot. Each scene automatically resumes its own clock. Do not add from. Use beat "story note" for the timeline and board. Write the actual actions separately.
- Exactly one frame SIZE TARGET [span WIDTH] [lens MM] [yaw DEGREES] [pitch DEGREES] per take. SIZE is wide, full, medium, close or detail. TARGET is a fixed V or the ID of a moving actor. The camera rides with that actor. Adjust span to fit the subject. Positive pitch raises the camera.
- At most one camera move per take. Use push 25%, pull 30% or orbit -45. Push accepts 1–95%, pull 1–500%, orbit up to 360 degrees either way.
- move ID V [during START END] [EASE], turn ID V ... and resize ID V ... target absolute local position, XYZ degrees and positive scale. Default interval is the whole take, easing smooth. Times can be seconds, frames or percentages of take length. Leave gaps to hold a pose. Order actions by time on each channel and avoid overlap. Do not mix these with scene keys for the same channel.
- flap ID CYCLES animates a crane across this take. Use positive integers with at least two frames per cycle. title, fade and plate use the .film syntax. See examples/paper-moon.director.

## Optical cradle

See examples/cradle.director for a compact scene, examples/cradle.film for the camera match to study 551 and docs/cradle.zh-CN.md for parameter limits. No plate or models are needed. Use one cradle per scene. Keep its props in the optical stage for reflections.

- cradle count 5 radius 0.644 length 3.096 height 0.984 creates 2–9 suspended spheres at the origin. Length is the pivot-to-centre distance and height is the resting centre above the floor.
- Optional lines after cradle include swing angle 55.87 contact 23f interval 33f decay 0.133 during 20f 143f, optics left #ff9931 middle #edf3ff glass #e10d26 ior 1.52 and checker #0c0a1c #f6f7f5 size 1.185 reflect 0.134. Each goes on its own line. Contact is a left-to-right handoff on the scene clock.
- Up to six pyramid #aa15c4 at (-11.65,0,-13.3) radius 3.6 height 5.43 yaw 9.74 statements. Use sky, horizon and a sun.
- The spline easing is available for camera.position and camera.aim keys in .film. It passes through each key with a velocity estimated from its neighbours.

## Stock 3D assets

Run `node video/cli.ts assets --json` before choosing models. Use the returned id, dimensions in metres (XYZ), triangle count and command. See examples/street.director and examples/props.director. Props are static GLBs with a ground-centre pivot, so aim at a raised point to frame the body. They use embedded materials. Keep model ID "custom.glb" for user-supplied assets.

- In either .film or .director use prop INSTANCE ASSET [transform], for example prop shop workshop at (0,0,-2). Give each instance a distinct name. Rotate and animate the instance as a whole. Do not invent wheel or character clips.
- In .director use scatter ID prop ASSET COUNT in V V size MIN MAX seed N to place 1–256 instances with seeded positions, uniform scales and randomized yaw. Use a level Y range for flat ground. There is no automatic collision avoidance. Prefer a few trees and dense small grass patches.
- Choose from workshop, rollershutter_door, street_lamp_02, covered_car, retro_car, tree_small_02, shrub_01, grass_bermuda_01. The retro car is an enlarged toy. For different vehicles use supplied GLBs.

## Materials and light

Use these scene lines in .film and .director. Run `node video/cli.ts materials --json` to get the local Poly Haven and ambientCG material catalog and exact command fragments. Use examples/library.director for a turntable and examples/tide.film for a coastal scene.

- mat rock #ffffff pbr mossy_rock tile 2 coat 0.4 coatRough 0.2. White keeps the texture color. Use tile 0.01–100 with a map or finish. Coat and coatRough are 0–1. Only specify coatRough with positive coat. Avoid texture maps on facet, shade and glow. GLB retains its own materials.
- For supplied local textures use albedo "base.png" normal "n.jpg" orm "arm.webp" instead of pbr. All three are optional. Use sRGB base, OpenGL normals and linear red AO, green roughness and blue metalness. rough and metal default to multipliers of 1 with ORM. Use flat filenames in assets/ beside the script. Never supply URLs. pbr NAME expands to NAME_albedo.jpg, NAME_normal.jpg, NAME_orm.jpg.
- For procedural patterns use mat wood #bf874c finish oak. Choose oak, wet, stone, brushed, enamel or rubber. Explicit numeric options win.
- environment studio intensity 0.6 rotate -15. Use studio, sunset, overcast or "coastal_rocks.hdr" or "kiara_1_dawn.hdr". Intensity 0–10, rotation −360 to 360 degrees. Append visible for a panorama background. shadow key span 20 enables shadows on a previously declared sun named key, centered on the origin. Span 0.1–2000.
- post exposure -0.4 bloom 0.2 occlusion 0.6 vignette 0.2 grain 0.04 enables filmic tone mapping. Exposure −6 to 6 stops, bloom 0–3, others 0–1. Use any subset once per scene and override individual fields once per shot or take.
- mist #8199ac 0.009 height 2.6 drift -1.7 sets ground mist density 0–1, height 0.1–1000 and drift −20 to 20. snow 0.7 wind -1 takes amount 0–1, wind −15 to 15.

## Weather, water and signalling

Use these scene statements in .director and .film. See examples/fog.director and examples/reply.film. Use one unit per metre and keep the camera above the highest waves.

- clouds 0.84 drift 1.8 uses sky and horizon colors. Cover 0–1, drift −10 to 10. This opaque sky covers plates. rain 0.77 wind -3 sets amount 0–1 and X wind −15 to 15.
- ocean #0b2530 swell 0.96 speed 1 sets the sea at Y=0. Swell 0–3, speed 0–4. Use float ID length 11 on a declared root object after ocean. Length 0.2–200 along X. The first four floating objects have waterline foam.
- mesh ID lighthouse|shoal|trawler MAT uses a declared material for the paint or rocks. Keep repeat off. Trawler faces +X. Place a lamp group at (0.5,4.52,0) relative to a trawler or (0,15.8,0) relative to the lighthouse base. Use a parent group to move the model and lamp together.
- beam GROUP #ffd18a 3 range 80 angle 6 emits along local +Z. Use up to four groups with one beam each. Power 0–10, range 1–2000, half angle 1–40 degrees. Optional flash GROUP 1s 2s restricts emission to one or more ordered non-overlapping scene-time intervals. Animate the group with rotation keys or turn.
- Studio accepts --audio mix.wav. Toggle the external soundtrack for playback and export. Re-enable it after editing.

## Performance and optics

- In a take, use act ID nod, look ID left|right|up|down|front and say ID "text" for a robot. Each accepts optional during START END. Leave time for the movement. Avoid overlapping gestures on the same joint. Look holds its final pose. Say schedules subtitles, optional speech and a rhythmic mouth animation. Use speech ID "text" START END for other actors or in a .film shot, in seconds or frames, without overlapping dialogue.
- For a GLB with an initial clip, use play ID "Walk" at 25% blend 12f in a take. Use exact clip names. Use blend 0f for a hard cut. The .film form belongs in the scene and uses scene times.
- In a take or shot use focus ID blur 0.8 or focus A to B during 12% 58% blur 1.5. Use robot ID_eyes as the focus target. Blur range is 0–2. Replace percentages with seconds or frames in .film. Optional grade warm|cool|noir and shutter 150 samples 2 each have their own line. Shutter accepts 1–360 degrees with 2–8 samples. More samples increase render time.

## Minimal valid .film script

```text
film "First orbit" 960x540 24fps
scene space {
  sky #090d1c
  stars 9000
  sun keyLight #ffe0aa 3 at (-3,4,5)
  mat amber #ff9845
  mesh moon sphere amber at (-2,0,0)
  key moon.position 4s (2,0,0) smooth
}
shot wide space 2s {
  camera (0,0,9) aim (0,0,0) lens 40
}
shot close space 2s from 2s {
  camera (0,2,5) follow moon lens 45
  key camera.lens 2s 55 smooth
  fade 0s 8f
}
```

## Language card

One statement per line. Braces open at the end of a scene/shot header and close on their own line. No commas between statements. // starts a comment. Use ASCII identifiers (letter or underscore, then letters, numbers, hyphens or underscores). Text uses double quotes with JSON escaping. Color is #RRGGBB. V is (x,y,z). T is seconds like 2s or frames like 48f, exactly on a frame boundary. Use frame counts for fractional beats. Square brackets below mean optional. Write only the contents.

- Start with film "Title" WIDTHxHEIGHT FPSfps, even dimensions 64–4096, integer fps 1–60. Length is the sum of shots.
- scene ID { ... } declares a reusable 3D world. Use +Y up, camera looking toward -Z by default. Declare resources before use.
- In a scene, each of sky COLOR, ambient 0..10, fog 0..1 and stars 0..30000 can occur once. Use a small fog density like 0.025.
- mat ID COLOR [rough 0..1] [metal 0..1] [glow 0..10]
- group ID [transform]
- mesh ID SHAPE MATERIAL [transform] [repeat COUNT step V]. SHAPE is box, roundbox, oval, shade, sphere, cylinder, cone, torus, plane, planet, rings, dish, ridge or glow. A facet needs three vertices after its material, e.g. mesh tri facet paper (0,0,0) (1,0,0) (0,1,0). Optional horizon COLOR sets a sky gradient. COUNT includes the original. Step is measured along local axes before rotation, independent of scale.
- model ID "filename.glb" [clip "Name"] [transform]. Use only supplied, self-contained files in assets/ beside the script. Clip loops on scene time.
- Transform options are at V, rotate V (XYZ degrees), scale V (positive) and parent GROUP. Groups may nest. Move a parent to animate the whole assembly.
- sun ID COLOR POWER at V points from V toward the origin. point ID COLOR POWER at V [parent GROUP] is positional. Max 12 lights per scene.
- key ID.position T V [EASE]. Also rotation and scale on groups, meshes and models. EASE is linear, smooth, in, out or hold. Each key controls the interval leading into it. Start from the declaration at frame 0. Times strictly increase per channel. All tracks run in parallel.
- shot ID SCENE DURATION [from T] { ... } schedules a cut. Scene time begins at T (default 0). For uninterrupted motion, reuse the scene and advance from by the preceding shot duration. Camera, title and fade times always start at zero inside a shot.
- camera V aim V lens MM or camera V follow ID lens MM. MM is a plain number 5–300. Default camera (0,0,8) aim (0,0,0) lens 40.
- key camera.position T V [EASE], key camera.aim T V [EASE], key camera.lens T MM [EASE]. No aim keys with follow. camera V ride ID lens MM uses a moving camera offset V relative to the actor. beat "text" annotates a shot without drawing text.
- title "Text" START END at X Y size HEIGHT COLOR. X,Y are normalized center coordinates from top left, HEIGHT a fraction of image height, e.g. 0.04. Use multiple lines for several titles.
- fade IN_DURATION OUT_DURATION fades through black. Use 0s for a hard cut.
- plate NUMBER from T uses part of a six-second 24fps C++ study behind the scene. The plate has its own source time. The camera affects 3D geometry only. Source offset plus shot length must fit in six seconds. IDs 113 and 503 include clips. For other numbers first prepare the selected study using node video/cli.ts plate NUMBER --cpp.

## Feedback loop

1. Run `node video/cli.ts check story.film --json`. On failure repair the reported line and recheck. On success compare shot start frames and total duration with the brief. Inspect framing.warnings for sampled offscreen, behind-camera and near-edge anchors. Adjust frame target, span or yaw and check again. Verify faces, occlusion and action by eye.
2. Inspect with `node video/cli.ts still story.film --frame 12 -o out/proof.png`. Frame numbers start at zero. Check both sides of cuts and the fastest movement. Choose fresh output names on retries.
3. Use `node video/cli.ts render story.film -o out/story.mp4`. Optionally add `--audio mix.wav` for a single local soundtrack starting at zero. Alternatively add --voices for local macOS Mandarin speech. Default output is silent.
4. Review the encoded result. Report unverified aspects and missing assets. Do not claim that a background plate can relight or restage a different subject. See examples/orbit.film for groups and camera cuts, examples/rain.film for plates.
