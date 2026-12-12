"""Local video import. Read pixels through a bounded, explicit FFmpeg demuxer."""

import argparse
import json
import subprocess
import sys
from contextlib import closing
from fractions import Fraction
from pathlib import Path

import cradle
import cv2
import layout
import numpy as np


def probe(path):
    with path.open("rb") as fp:
        magic = fp.read(12)
    if magic[4:8] in (b"ftyp", b"wide", b"mdat", b"moov"):
        kind = "mov"
    elif magic[:4] == bytes.fromhex("1a45dfa3"):
        kind = "matroska"
    else:
        raise ValueError("Use a local MP4, MOV, MKV or WebM file")
    args = ["-v", "error", "-protocol_whitelist", "file", "-f", kind, "-i", str(path)]
    info = json.loads(
        subprocess.check_output(
            ["ffprobe", *args, "-select_streams", "v:0", "-show_streams", "-of", "json"]
        )
    )
    if not info.get("streams"):
        raise ValueError("No video stream")
    stream = info["streams"][0]
    w, h = stream["width"], stream["height"]
    if min(w, h) < 64 or max(w, h) > 4096 or max(w, h) / min(w, h) > 6:
        raise ValueError("Use 64–4096 px per side and aspect ratio at most 6:1")
    if any(abs(tag.get("rotation", 0)) == 90 for tag in stream.get("side_data_list", [])):
        w, h = h, w
    rate = float(
        Fraction(
            stream["avg_frame_rate"] if stream["avg_frame_rate"] != "0/0" else stream["r_frame_rate"]
        )
    )
    fps = min(60, max(1, round(rate)))
    scale = min(1280 / max(w, h), 1)
    dims = [2 * round(i * scale / 2) for i in (w, h)]
    return args, {"width": dims[0], "height": dims[1], "fps": fps, "sourceFps": rate}


def decode(args, meta, small=False):
    w, h = meta["width"], meta["height"]
    if small:
        w, h = [round(a * min(1, 320 / max(w, h))) for a in (w, h)]
    filters = f"fps={meta['fps']},scale={w}:{h}:flags=area"
    cmd = [
        "ffmpeg",
        "-nostdin",
        *args,
        "-map",
        "0:v:0",
        "-vf",
        filters,
        "-frames:v",
        "721",
        "-pix_fmt",
        "bgr24",
        "-f",
        "rawvideo",
        "pipe:1",
    ]
    size = w * h * 3
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        try:
            for i in range(721):
                buf = proc.stdout.read(size)
                if not buf:
                    break
                if i == 720:
                    raise ValueError("Use a shorter clip (720 output frames maximum)")
                yield np.frombuffer(buf, np.uint8).reshape(h, w, 3)
            if proc.wait():
                raise ValueError("FFmpeg decode failed")
        finally:
            if proc.poll() is None:
                proc.kill()


def sheet(frames, starts, path):
    selected = []
    for a, b in zip(starts, starts[1:] + [len(frames)]):
        selected.extend([a, (a + b) // 2, b - 1] if len(starts) <= 8 else [a])
    ids = list(dict.fromkeys(selected))
    cols = min(3, len(ids))
    result = np.full((220 * ((len(ids) + cols - 1) // cols), 332 * cols, 3), 22, np.uint8)
    for i, number in enumerate(ids):
        f = frames[number]
        scale = min(320 / f.shape[1], 180 / f.shape[0])
        f = cv2.resize(f, None, fx=scale, fy=scale)
        h, w = f.shape[:2]
        x, y = (i % cols) * 332 + 6, (i // cols) * 220 + 6
        result[y : y + h, x : x + w] = f
        cv2.putText(
            result,
            f"FRAME  {number:04}",
            (x, y + 202),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            (236, 236, 236),
            1,
            cv2.LINE_AA,
        )
    cv2.imwrite(str(path), result)


def write(folder, data):
    meta = data["video"]
    w, h, n = meta["width"], meta["height"], meta["frames"]
    body = cradle.script(data, n) if data["mode"] == "cradle" else layout.script(data, w / h)
    header = f"""film "Video import · {data["mode"]}" {w}x{h} {meta["fps"]}fps\n\n"""
    (folder / "scene.film").write_text(header + body, encoding="utf8")
    (folder / "analysis.json").write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def run(opts):
    folder = opts.folder
    args, meta = probe(opts.input.resolve())
    if opts.refine:
        data = json.loads((opts.refine / "analysis.json").read_text())
        other, _ = probe(opts.refine / "render.mp4")
        with closing(decode(args, meta)) as src, closing(decode(other, meta)) as dst:
            cradle.refine(data, zip(src, dst, strict=True))
        write(folder, data)
        return
    frames = list(decode(args, meta, True))
    if not frames:
        raise ValueError("Empty video")
    meta["frames"] = n = len(frames)
    starts = layout.cuts(frames)
    if len(starts) > 32:
        raise ValueError("Use a clip with at most 32 shots")
    data = None
    if (
        opts.mode != "layout"
        and n >= 24
        and len(starts) == 1
        and abs(meta["width"] / meta["height"] - 16 / 9) < 0.01
    ):
        with closing(decode(args, meta)) as stream:
            data = cradle.solve(stream, n)
    if not data:
        if opts.mode == "cradle":
            raise ValueError("Insufficient evidence for study 551. Try auto or layout.")
        samples = (
            [
                cv2.resize(f, (640, round(640 * f.shape[0] / f.shape[1])), interpolation=cv2.INTER_AREA)
                if f.shape[1] > 640
                else f
                for i, f in enumerate(decode(args, meta))
                if i in starts
            ]
            if not opts.no_vision
            else [frames[i] for i in starts]
        )
        data = layout.analyze(frames, starts, meta["fps"], not opts.no_vision, samples)
    data.update(video=meta, shotStarts=starts)
    write(folder, data)
    sheet(frames, starts, folder / "keyframes.jpg")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--mode", choices=["auto", "layout", "cradle"], default="auto")
    parser.add_argument("--refine", type=Path)
    parser.add_argument("--no-vision", action="store_true")
    try:
        run(parser.parse_args())
    except (ValueError, ZeroDivisionError, OSError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
