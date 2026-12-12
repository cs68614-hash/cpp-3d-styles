"""Shot-level measurements and editable proxy staging for uncalibrated clips."""

import json
import platform
import shutil
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np


def classify(frames, enabled):
    empty = [[] for _ in frames]
    if not enabled or platform.system() != "Darwin" or not shutil.which("swift"):
        return empty, "off" if not enabled else "unavailable"
    with tempfile.TemporaryDirectory() as tmp:
        paths = []
        for i, frame in enumerate(frames):
            path = str(Path(tmp) / f"{i}.jpg")
            cv2.imwrite(path, frame)
            paths.append(path)
        try:
            output = subprocess.check_output(
                ["swift", str(Path(__file__).with_name("labels.swift")), *paths],
                timeout=60,
                stderr=subprocess.DEVNULL,
            )
            return json.loads(output), "Apple Vision"
        except (subprocess.SubprocessError, OSError, ValueError):
            return empty, "unavailable"


def cuts(frames):
    result = [0]
    prev = last = None
    for i, f in enumerate(frames):
        hist = cv2.calcHist([f], [0, 1, 2], None, [8] * 3, [0, 256] * 3) / (f.shape[0] * f.shape[1])
        if i:
            change = cv2.norm(hist, prev, cv2.NORM_L1) / 2
            difference = cv2.absdiff(f, last).mean() / 255
            if difference > 0.24 or (change > 0.14 and difference > 0.075):
                result.append(i)
        prev, last = hist, f
    return result


def rgb(pixels):
    b, g, r = np.median(pixels.reshape(-1, 3), axis=0).astype(int)
    return f"#{r:02x}{g:02x}{b:02x}"


def regions(frame):
    """Distinct foreground colour islands, normalized to the image rectangle."""
    h, w = frame.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    cv2.rectangle(mask, (0, 0), (w - 1, h - 1), 255, max(2, h // 10))
    lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
    bg = np.median(lab[mask > 0], axis=0)
    delta = np.linalg.norm(lab - bg, axis=2)
    foreground = np.uint8(delta > max(np.percentile(delta, 75), 18))
    _, _, stats, _ = cv2.connectedComponentsWithStats(
        cv2.morphologyEx(foreground, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    )
    boxes = []
    for x, y, a, b, size in sorted(stats[1:], key=lambda row: -int(row[4])):
        if size > 0.007 * h * w and a < 0.94 * w and b < 0.94 * h:
            boxes.append([float(x / w), float(y / h), float(a / w), float(b / h)])
    return boxes[:4]


def movement(frames, boxes, fps):
    h, w = frames[0].shape[:2]
    total = np.zeros((len(boxes) + 1, 2))
    keys = []
    last = None
    for i, frame in enumerate(frames):
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        if i:
            features = cv2.goodFeaturesToTrack(last, 240, 0.01, 4)
            if features is not None:
                nxt, valid, err = cv2.calcOpticalFlowPyrLK(
                    last, gray, features, None, winSize=(13, 13), maxLevel=2
                )
                good = (valid[:, 0] == 1) & (err[:, 0] < 18)
                xy = features[good, 0]
                flow = nxt[good, 0] - xy
                if len(flow) >= 4:
                    motion = np.median(flow, axis=0)
                    total[0] += motion
                    for j, box in enumerate(boxes):
                        x, y, a, b = box
                        offset = xy - total[j + 1] - total[0] + motion - [x * w, y * h]
                        inside = ((offset >= 0) & (offset < [a * w, b * h])).all(axis=1)
                        if inside.sum() >= 3:
                            total[j + 1] += np.median(flow[inside], axis=0) - motion
        last = gray
        if i % max(1, fps // 4) == 0 or i == len(frames) - 1:
            keys.append({"frame": i, "offsets": (total / w).round(5).tolist()})
    return keys


def analyze(frames, starts, fps, vision, samples):
    labels, backend = classify(samples, vision)
    shots = []
    for start, end, objects in zip(starts, starts[1:] + [len(frames)], labels):
        f = frames[start]
        h, w = f.shape[:2]
        boxes = [r["box"] for r in objects[1:]] or regions(f)
        boxes = [
            [max(0, min(x, 1 - 1 / w)), max(0, min(y, 1 - 1 / h)), max(a, 1 / w), max(b, 1 / h)]
            for x, y, a, b in boxes
        ]
        if not boxes:
            boxes = [[0.35, 0.35, 0.3, 0.3]]
        colors = []
        for x, y, a, b in boxes:
            left, top = int(w * x), int(h * y)
            colors.append(rgb(f[top : top + max(1, int(b * h)), left : left + max(1, int(a * w))]))
        light = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        bright = light >= np.percentile(light, 97)
        key = np.median(f[bright], axis=0)
        key = (key + 255) / 2
        shots.append(
            {
                "start": start,
                "frames": end - start,
                "regions": objects,
                "boxes": boxes,
                "colors": colors,
                "sky": rgb(f[: h // 6]),
                "horizon": rgb(f[h // 3 : 2 * h // 3]),
                "ground": rgb(f[-h // 6 :]),
                "light": rgb(key),
                "side": -1 if np.where(bright)[1].mean() < w / 2 else 1,
                "motion": movement(frames[start:end], boxes, fps),
            }
        )
    return {
        "mode": "layout",
        "recognizer": backend,
        "shots": shots,
        "assumed": [
            "proxy assets",
            "depth and scale",
            "35mm lens",
            "surface response",
            "light direction",
        ],
    }


def script(data, aspect):
    lines = ["// Approximate staging. Check subject identity, depth, lighting and motion."]
    span = 10.0

    def vec(x, y, z):
        return f"({x:.4f},{y:.4f},{z:.4f})"

    for i, s in enumerate(data["shots"]):
        objects = s["regions"]
        labels = objects[0]["labels"] if objects else {}
        wall = labels.get("brick", 0) > 0.35
        building = (
            wall and max(labels.get(k, 0) for k in ["window", "door", "storefront", "garage"]) > 0.3
        )
        car = max(labels.get(k, 0) for k in ["automobile", "car", "tire", "wheel"]) > 0.35
        lamp = labels.get("lamppost", 0) > 0.35
        lines += [
            "",
            f"scene space{i} {{",
            "  sky " + s["sky"],
            "  horizon " + s["horizon"],
            "  ambient 0.45",
            f"  sun key {s['light']} 2 at ({5 * s['side']},7,5)",
            "  shadow key span 24",
            "  mat ground " + s["ground"] + (" pbr paving_stones tile 8" if wall or car else ""),
            "  mesh floor plane ground at (0,-1.6,0) rotate (-90,0,0) scale (60,60,1)",
        ]
        if wall or car:
            lines += [
                '  environment "kiara_1_dawn.hdr" intensity 0.22 rotate 60',
                "  mat facade #98766a pbr red_brick tile 5",
                "  mesh wall box facade at (0,0,-8) scale (40,5,0.3)",
            ]
        if building:
            wide = labels.get("outdoor", 0) > 0.3
            size = 0.68 if wide else 1.18
            lines += ["  prop building workshop at (0,-1.6,-5) scale " + vec(size, size, size)]
            if labels.get("plant", 0) > 0.25:
                lines += ["  prop leaves tree_small_02 at (-4.8,-1.6,-1.7)"]
                if wide:
                    lines += ["  prop canopy tree_small_02 at (4,-1.6,-1.6)"]
        wheels = [o["labels"].get("wheel", 0) for o in objects[1:]]
        primary = int(np.argmax(wheels)) if wheels else 0
        if car or max(wheels, default=0) > 0.18:
            lines += ["  mat shadeMat #0b0b12"]
        if lamp:
            lines += ["  prop lamp street_lamp_02 at (-3,0,-1)", "  point bulb #ffb462 6 at (-3,1,-0.4)"]
        for j, ((x, y, a, b), color) in enumerate(zip(s["boxes"], s["colors"])):
            scores = objects[j + 1]["labels"] if len(objects) > j + 1 else {}
            x, y = (x + a / 2 - 0.5) * span, (0.5 - y - b / 2) * span / aspect
            w, h = a * span, b * span / aspect
            z = 0.25 * j
            covered = (
                (scores.get("wheel", 0) > 0.18 or scores.get("conveyance", 0) > 0.4)
                and h < w / 2
                and max(bytes.fromhex(color[1:])) < 48
            )
            if (car and j == primary) or scores.get("wheel", 0) > 0.3 or covered:
                # Full-frame class evidence gives identity but no reliable box.
                scale = np.clip(w / 4.6, 0.35, 1.4) if scores.get("wheel", 0) > 0.15 or covered else 0.62
                y, z = -1.6, 1
                body = f"prop subject{j} " + ("covered_car" if covered else "retro_car")
                rotation = 67 if covered else (32 if x > 1 else -32)
                shape = f" rotate (0,{rotation},0) scale " + vec(scale, scale, scale)
            elif scores.get("tree", 0) > 0.35:
                y = -1.6
                body = f"prop subject{j} tree_small_02"
                shape = " scale " + vec(h / 4.56, h / 4.56, h / 4.56)
            elif building and len(objects) > 1:
                continue
            else:
                lines.append(f"  mat tone{j} {color} rough 0.65")
                body = f"mesh subject{j} roundbox tone{j}"
                shape = " scale " + vec(w, h, min(w, h) * 0.45)
            if (
                "_car" in body
                and (car or max(wheels, default=0) > 0.18)
                and max(abs(k["offsets"][j + 1][0]) for k in s["motion"]) < 0.02
            ):
                lines.append(
                    f"  mesh contact{j} shade shadeMat at "
                    + vec(x, -1.59, z)
                    + f" rotate (0,{rotation},0) scale "
                    + vec(scale * 2.5, 1, scale * 5.1)
                )
            lines.append("  " + body + " at " + vec(x, y, z) + shape)
            for k in s["motion"][1:]:
                dx, dy = k["offsets"][j + 1]
                if body.startswith("prop"):
                    dy = 0
                lines.append(
                    f"  key subject{j}.position {k['frame']}f " + vec(x + span * dx, y - span * dy, z)
                )
        lines += [
            "}",
            "",
            f"shot view{i} space{i} {s['frames']}f {{",
            "  camera (0,0,9.7222) aim (0,0,0) lens 35",
        ]
        for k in s["motion"][1:]:
            dx, dy = k["offsets"][0]
            for name, depth in [("position", 9.7222), ("aim", 0)]:
                lines.append(
                    f"  key camera.{name} {k['frame']}f " + vec(-span * dx, span * dy, depth) + " spline"
                )
        lines.append("}")
    return "\n".join(lines) + "\n"
