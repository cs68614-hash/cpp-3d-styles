# VideoDSL Studio

Write multi-shot 3D films as editable `.film` scripts. Place actors once, animate them on a shared clock, then cut between cameras. Render a still or an MP4 with the same Three.js scene used in the browser. This fork builds on [petergpt/cpp-3d-styles](https://github.com/petergpt/cpp-3d-styles) and preserves its original library below.

**[中文使用指南](docs/video-dsl.zh-CN.md)** · [AI authoring guide and syntax](skills/video-dsl/SKILL.md) · [Two shots](examples/first.film) · [Orbital flyby](examples/orbit.film) · [C++ plate](examples/rain.film)

![VideoDSL Studio with a three-shot flyby](docs/video-dsl-studio.png)

## Last Ring · a programmable challenge

Run `npm run ring` after [setup](#quick-start). Edit the [rounds and shots](examples/ring.json), or open [the expanded .film](examples/ring.film). The [production guide](docs/ring.zh-CN.md) covers the countdown, animated captions, Chinese commentary and stereo mix.

![Last Ring storyboard](docs/last-ring.jpg)

## Local video to DSL · v0.7

After [setup](#quick-start), install uv and run `npm run setup:reverse`, then `npm run reverse`. Open a short clip in Studio or run `node video/cli.ts reverse clip.mp4 -o output/attempt --verify`. See the [import guide](docs/reverse.zh-CN.md) and [fitted example](examples/solve-551.film). Study 551 uses a calibrated rig. Other clips produce approximate blocking with shot cuts, motion and optional on-device Apple Vision labels.

## Study 551 in editable DSL

Run `npm run cradle` after [setup](#quick-start) and step from [frame 23](http://127.0.0.1:4181/#frame=23) to 24. The WebGL version computes the moving spheres, reflections, refraction and checkerboard without a background clip. Try the [camera match](examples/cradle.film), [short director script](examples/cradle.director) or [seven-ball variation](examples/cradle-jade.director). See the [中文复刻说明](docs/cradle.zh-CN.md) for controls, limitations and comparison commands.

![Study 551 comparison at frame 40](docs/cradle.jpg)

## Street scene and 3D asset library · v0.6

Run `npm run street` after [setup](#quick-start). Open the [street scene](http://127.0.0.1:4179/#frame=181) and click **资产库** to place a model or swap one in the script. Try `npm run props` for the [eight-model turntable](http://127.0.0.1:4180/). The [Chinese guide](docs/props.zh-CN.md) covers dimensions, sources and placement.

![Four cameras around the workshop](docs/street.jpg)

The [director example](examples/street.director) combines models from the catalog with two 2K surfaces and dawn lighting. Run `node video/cli.ts assets --json` for IDs, sizes, triangle counts and ready-to-use commands. Both .film and .director support prop. Seeded scattering is a director command.

```text
prop shop workshop at (0,0,-2)
prop car covered_car at (-2,0,4) rotate (0,48,0)
scatter verge prop grass_bermuda_01 10 in (4.9,0,1.5) (6,0,2.6) size 1 2 seed 31
```

## PBR materials and HDR lighting · v0.5

After [setup](#quick-start), use `npm run materials` to open the [ten-material demo](http://127.0.0.1:4178/#frame=216). Click **资产库 → PBR 材质** to replace a material in the script. The library includes 1K and 2K albedo, OpenGL normal and packed ORM textures and two HDR environments from [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://docs.ambientcg.com/license/) under CC0. [Source files and checksums](video/assets/sources.json) are available for offline verification.

![Ten materials under the same studio lights](docs/materials.jpg)

Run `node video/cli.ts materials --json` for the machine-readable list. Try [the gallery](examples/library.director), [procedural materials](examples/materials.director), [snow](examples/snow.director) or [The Answer in sea mist](examples/tide.film). The [中文指南](docs/materials.zh-CN.md) covers custom maps, lighting, shadows and shot-level grading.

```sh
node examples/reply-sound.ts out/reply.wav
npm run look -- --audio out/reply.wav
```

## Ocean and volumetric light · v0.4

[The Answer](examples/reply.film) stages a lighthouse and a trawler in a rain squall. Set the sea state, steer spotlights with animated groups, time blue flashes and render live reflections. The example has five shots and a [procedural stereo soundtrack](examples/reply-sound.ts). See the [中文特效指南](docs/coast.zh-CN.md) or try the shorter [Director example](examples/fog.director).

![Two lights meeting at sea](docs/coast.jpg)

After [setup](#quick-start), generate the audio once and launch [Studio](http://127.0.0.1:4176/).

```sh
node examples/reply-sound.ts out/reply.wav
npm run coast -- --audio out/reply.wav
```

To render from the terminal run `node video/cli.ts render examples/reply.film --audio out/reply.wav -o out/reply.mp4`.

## Dialogue to shots · v0.3

After [setup](#quick-start), run `npm run story` and open [Story Studio](http://127.0.0.1:4175/). Edit [Last Light](examples/last-light.story) or load [Echo](examples/echo.story) for a flashback with silent reactions. Click a line to inspect its shot. Use Apply to preview changes, Board for a contact sheet and Export MP4 for a local render.

```text
story "借来的光" rooftop
小橘：还记得那年的灯会吗？
阿蓝（歪头） 30f
cut festival
阿蓝（亮灯）：给你留的。
```

The local planner stages two articulated robots, assigns shots, moves the camera and times subtitles. It uses fixed rules and three sets. Download the expanded `.director` file for individual edits or `.film` for exact keyframes. The [Chinese guide](docs/story.zh-CN.md) covers gestures, focus pulls, motion blur, GLB clip blending and optional macOS Mandarin voices.

![Last Light storyboard with five shots](docs/last-light.png)

```sh
node video/cli.ts check examples/echo.story --json
node video/cli.ts plan examples/echo.story -o out/echo.director
node video/cli.ts lower out/echo.director -o out/echo.film
node video/cli.ts board examples/echo.story -o out/echo.png
node video/cli.ts render examples/echo.story -o out/echo.mp4
```

Add `--voices` on macOS with an installed Mandarin system voice, or use `--audio mix.wav` for an existing soundtrack. Both are optional and mutually exclusive.

## Director DSL · v0.2

Write shots in terms of framing, camera moves and timed actions. Each scene resumes its own clock after a cutaway. The compiler expands the director script into editable VideoDSL, including camera paths and actor poses. Script errors point back to the original line. See the [中文导演稿指南](docs/director.zh-CN.md) and [Paper Moon source](examples/paper-moon.director).

![Paper Moon shot board](docs/paper-moon.png)

After installation, run `npm run director` and open [the director example](http://127.0.0.1:4174/). Use Board for a contact sheet or Export MP4 for a local silent movie. Open reads .story, .director and .film files. The server exposes only the models declared at startup.

```sh
node video/cli.ts check examples/paper-moon.director --json
node video/cli.ts lower examples/paper-moon.director -o out/paper-moon.film
node video/cli.ts board examples/paper-moon.director -o out/paper-moon.png
node video/cli.ts render examples/paper-moon.director -o out/paper-moon.mp4
```

## Quick start

Use Node 22.18+ (24 or 26 recommended), npm, FFmpeg with libx264 and ffprobe. Headless exports use Playwright Chromium or a local Chrome installation.

```sh
npm ci
npx playwright install chromium
npm run studio
```

Open [Studio](http://127.0.0.1:4173/), edit the source, press Apply and scrub the timeline. The .film button downloads your edits. The original file stays intact. Run these commands in a second terminal from the checkout root.

```sh
node video/cli.ts guide
node video/cli.ts check examples/orbit.film --json
node video/cli.ts compile examples/orbit.film -o out/orbit.json
node video/cli.ts still examples/orbit.film --frame 96 -o out/cut.png
node video/cli.ts render examples/orbit.film -o out/orbit.mp4
```

The CLI writes to new paths only. Add `--audio mix.wav` to render with one soundtrack. Use `studio path/to/story.film --port 4174` to open another project. A local GLB with embedded resources can live in `assets/` next to your script.

A shot can use a 6-second study as a background plate. Shots reference the original public numbers. #113 and #503 have bundled clips. For others, run `node video/cli.ts plate NUMBER --cpp` first in a trusted checkout with Python 3.9+, Bash, clang++ and FFmpeg. This runs the selected study's C++ build and caches frames locally. Its camera and materials remain baked into the plate. The live 3D layer supports independent camera moves, groups, materials, lights, model clips and keyframes.

Run `npm run check`, `npm test` and `npm run test:render` for types, compiler tests and a generated GLB + audio integration test.

---

# C++ 3D Styles

**[Browse all 630 styles on ChatGPT Sites](https://cpp-3d-styles.petergostev.chatgpt.site/)** · [Watch the 20-second demo](https://github.com/petergpt/cpp-3d-styles/releases/download/v1.0.0/demo.mp4)

Coding agents are surprisingly good at making 3D films with C++. They can model a scene, light it, animate it and render every frame. Because the scene is code, you can change the timing of one movement and keep everything else in the shot.

Each style comes with a six-second film, a short recipe for the look and the C++ that made it.

[![The style viewer zooms in on a rainy street. A tram passes and its headlamp ripples across the road.](docs/viewer.webp)](https://github.com/petergpt/cpp-3d-styles/releases/download/v1.0.0/demo.mp4)

## Make a film with your agent

Give your agent the link and a story. Try this prompt or swap in your own idea.

```text
Open https://github.com/petergpt/cpp-3d-styles
Read AGENTS.md and follow the Code to Video (C++) skill.

Make a 12-second film. The last ferry has just left. We see its
lights receding in a puddle on the pier. A bicycle wheel rolls
up and stops. Hold for a beat. The lights come back.

Suggest up to three styles and recommend one. Once I choose,
adapt its C++ to this story. Test the reflection in motion,
render and review the film, then give me the MP4 and editable C++.
```

## What the agent does

1. **Finds a look.** It suggests a few styles and explains how each would change the feel of the film.
2. **Builds your scene.** Say you pick **#503 · Wet streets at night**. The agent studies the code behind the tram’s reflection in the demo above and adapts it to the ferry lights on the pier.
3. **Tests the shot in motion.** It renders a short preview. Can you tell the ferry is coming back without ever seeing the boat?
4. **Finishes the film.** It renders the frames, assembles the MP4, reviews the result and gives you the code so you can direct another take.

Already have a look in mind? Pick a clip in the [viewer](https://cpp-3d-styles.petergostev.chatgpt.site/), click **Copy recipe** and paste it into your prompt instead of asking for suggestions.

## The skill and the library

- **[Code to Video (C++) skill](skills/code-to-video-cpp/SKILL.md)** guides the agent through choosing a style, adapting the code and reviewing the film. [Download the skill (33 MB)](https://github.com/petergpt/cpp-3d-styles/releases/download/v1.0.0/code-to-video-cpp.zip) to attach it to a chat.
- **[Style library](https://cpp-3d-styles.petergostev.chatgpt.site/)** lets you watch all 630 films and copy their recipes. [Download the offline library (1.1 GB)](https://github.com/petergpt/cpp-3d-styles/releases/download/v1.0.0/cpp-3d-styles.zip) to keep the films, skill and source code together.

[Agent instructions](AGENTS.md) · [Render a frame yourself](docs/maintainers.md#render-a-frame-yourself)
