---
name: video-dsl
description: Write, check, preview and render .film scripts for this fork's VideoDSL v1. Use for multi-shot animation, camera edits, local GLB staging or C++ study plates.
---

# VideoDSL v1

Work at the repository root. For a script-only response return plain .film text. Do not invent syntax or asset files. For a production request plan the beats in seconds, then write the script, check it, render proof frames around cuts, refine and export. Keep the editable script alongside the result. For new C++ study designs see the separate code-to-video-cpp workflow.

## Minimal valid script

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
- mesh ID SHAPE MATERIAL [transform] [repeat COUNT step V]. SHAPE is box, sphere, cylinder, cone, torus, plane, planet, rings or dish. COUNT includes the original. Step is measured along local axes before rotation, independent of scale.
- model ID "filename.glb" [clip "Name"] [transform]. Use only supplied, self-contained files in assets/ beside the script. Clip loops on scene time.
- Transform options are at V, rotate V (XYZ degrees), scale V (positive) and parent GROUP. Groups may nest. Move a parent to animate the whole assembly.
- sun ID COLOR POWER at V points from V toward the origin. point ID COLOR POWER at V [parent GROUP] is positional. Max 12 lights per scene.
- key ID.position T V [EASE]. Also rotation and scale on groups, meshes and models. EASE is linear, smooth, in, out or hold. Each key controls the interval leading into it. Start from the declaration at frame 0. Times strictly increase per channel. All tracks run in parallel.
- shot ID SCENE DURATION [from T] { ... } schedules a cut. Scene time begins at T (default 0). For uninterrupted motion, reuse the scene and advance from by the preceding shot duration. Camera, title and fade times always start at zero inside a shot.
- camera V aim V lens MM or camera V follow ID lens MM. MM is a plain number 5–300. Default camera (0,0,8) aim (0,0,0) lens 40.
- key camera.position T V [EASE], key camera.aim T V [EASE], key camera.lens T MM [EASE]. No aim keys with follow.
- title "Text" START END at X Y size HEIGHT COLOR. X,Y are normalized center coordinates from top left, HEIGHT a fraction of image height, e.g. 0.04. Use multiple lines for several titles.
- fade IN_DURATION OUT_DURATION fades through black. Use 0s for a hard cut.
- plate NUMBER from T uses part of a six-second 24fps C++ study behind the scene. The plate has its own source time. The camera affects 3D geometry only. Source offset plus shot length must fit in six seconds. IDs 113 and 503 include clips. For other numbers first prepare the selected study using node video/cli.ts plate NUMBER --cpp.

## Feedback loop

1. Run `node video/cli.ts check story.film --json`. On failure repair the reported line and recheck. On success compare shot start frames and total duration with the brief.
2. Inspect with `node video/cli.ts still story.film --frame 12 -o out/proof.png`. Frame numbers start at zero. Check both sides of cuts and the fastest movement. Choose fresh output names on retries.
3. Use `node video/cli.ts render story.film -o out/story.mp4`. Optionally add `--audio mix.wav` for a single local soundtrack starting at zero. Otherwise the file is silent.
4. Review the encoded result. Report unverified aspects and missing assets. Do not claim that a background plate can relight or restage a different subject. See examples/orbit.film for groups and camera cuts, examples/rain.film for plates.
