# VideoDSL Studio

For .story, .director and .film scripts, multi-shot 3D work and the local Studio, use [the VideoDSL guide](skills/video-dsl/SKILL.md). Validate with `node video/cli.ts check path/to/script.film --json`. For dialogue and director projects inspect a storyboard using `node video/cli.ts board path/to/script.director -o out/board.png`. Use the original library workflow below for C++ study lookups and source adaptations. Keep all three project formats working.

# C++ 3D Styles

For a film, start with the [Code to Video (C++) skill](skills/code-to-video-cpp/SKILL.md). For a lookup, run the commands below from the repository root. Python 3.9 or later is enough.

1. **Choose a look.** Use a pasted recipe directly. For a style number, name or viewer link, run `python3 styles.py show 503` with that key. Otherwise use `python3 styles.py find "rain soaked neon reflections"` with a few visual clues. Return up to three options and explain your choice. If the user wants to choose, wait for their pick.
2. **Open only the chosen example.** Substitute its number for 503. Run `python3 styles.py code 503` to locate the relevant functions and `python3 styles.py extract 503 ./study-503` to get an editable copy. Follow its README. Preserve the original.
3. **Make the film.** Adapt the technique to the user's story. Test the hardest moment in motion, then render and review the finished film using the skill. Deliver the MP4 and editable source. Flag any review you could not complete.

Stop at the requested step. Keep the catalogue, viewer and unrelated media out of context. With file access alone, read `skills/code-to-video-cpp/library/recipes/503.json` for the chosen number.

[Repository maintenance](docs/maintainers.md)
