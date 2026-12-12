"""Calibrated five-ball rig. All measurements in a 1024-wide working image."""

from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.distance import cdist

R, ARM, HEIGHT, TILE = 0.644, 3.096, 0.984, 1.1848341
PINS = np.array(
    [(x * R, HEIGHT + ARM, z * R) for z in (1.469, -1.469) for x in (-4.7214, -4, -2, 0, 2, 4, 4.7214)]
)
GRID = np.array([((x + 0.5) * TILE, 0, (z + 0.5) * TILE) for z in range(-6, 8) for x in range(-10, 10)])
CENTER = np.array([511.5, 287.5])


def basis(p):
    x, y, z, tx, ty, _lens = p
    forward = np.array([tx - x, ty - y, -z])
    forward /= np.linalg.norm(forward)
    right = np.array([-forward[2], 0, forward[0]])
    right /= np.linalg.norm(right)
    return np.stack((right, np.cross(forward, right), forward))


def project(p, points):
    q = (points - p[:3]) @ basis(p).T
    return CENTER + (1024 / 36 * p[5]) * q[:, :2] / q[:, 2:]


def brass(frame):
    b, g, r = cv2.split(frame[:145].astype(np.int16))
    mask = np.uint8((r > b + 30) & (r > g + 20) & (g > b + 2))
    _, _, stats, centers = cv2.connectedComponentsWithStats(mask)
    # The darker top of a pin has no gold chroma.
    return centers[(stats[:, -1] > 46) & (stats[:, -1] < 340) & (centers[:, 1] < 141)] - [0, 2.4]


def pose(frame):
    marks = brass(frame)
    if not 9 <= len(marks) <= 21:
        return None
    # Coarse yaw search. Use weak radius and height priors to disambiguate the two rails.
    guesses = []
    for x in np.linspace(-5, 5, 21):
        p = np.array([x, 3.0, np.sqrt(11.3**2 - x**2), 0.0, 2.0, 32.0])
        pred = project(p, PINS)
        delta = (marks.max(0) + marks.min(0) - pred.max(0) - pred.min(0)) / 2
        p[3:5] += delta * [-0.012, 0.012]
        guesses.append((np.minimum(cdist(project(p, PINS), marks).min(1), 25).sum(), p))
    p = min(guesses, key=lambda pair: pair[0])[1]
    limits = ([-6, 1.4, 8, -2, 1, 24], [6, 4, 15, 2, 3, 45])
    p = np.clip(p, *limits)
    for _ in range(3):
        indices = cdist(project(p, PINS), marks).argmin(1)

        def error(q, indices=indices):
            return np.r_[
                (project(q, PINS) - marks[indices]).ravel(),
                (np.linalg.norm(q[[0, 2]]) - 11.3) * 4,
                (q[1] - 3) * 2,
            ]

        p = least_squares(error, p, loss="soft_l1", f_scale=2, bounds=limits).x
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    corners = cv2.goodFeaturesToTrack(gray[414:], 160, 0.08, 10, blockSize=5)
    if corners is None or len(corners) < 12:
        return None
    corners[:, :, 1] += 414
    cv2.cornerSubPix(gray, corners, (5, 5), (-1, -1), (3, 20, 0.01))
    corners = corners[:, 0]
    # Gradually tighten the correspondence radius on unobstructed floor corners.
    for cutoff in (22, 12, 6, 3):
        dist = cdist(project(p, GRID), corners)
        idx = np.where(dist.min(1) < cutoff)[0]
        observed = corners[dist[idx].argmin(1)]
        if len(idx) < 8:
            return None

        def combined(q, idx=idx, observed=observed):
            return np.r_[error(q) * 0.45, (project(q, GRID[idx]) - observed).ravel()]

        p = least_squares(combined, p, loss="soft_l1", f_scale=cutoff / 6, bounds=limits).x
    residual = cdist(project(p, PINS), marks).min(1)
    return p, np.median(residual), len(idx)


def swing(frame, p):
    # Fit the projected silhouette, including perspective off the optical axis.
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    grad = cv2.magnitude(*[cv2.Sobel(gray, cv2.CV_32F, x, 1 - x) for x in (0, 1)])
    edges = cv2.GaussianBlur(np.minimum(grad, 260), (5, 5), 1)
    phi = np.linspace(0, 2 * np.pi, 128, endpoint=False)
    circle = np.stack((np.cos(phi), np.sin(phi)), axis=0)
    angles = np.arange(0, 83, 0.25)
    results = []
    for side in (-1, 1):
        a = np.radians(angles)
        centers = np.stack(
            [side * (4 * R + ARM * np.sin(a)), HEIGHT + ARM * (1 - np.cos(a)), a * 0], axis=1
        )
        q = (centers - p[:3]) @ basis(p).T
        distance = np.linalg.norm(q, axis=1, keepdims=True)
        v = q / distance
        u = np.cross(v, [0, 1, 0])
        u /= np.linalg.norm(u, axis=1, keepdims=True)
        ring = np.stack((u, np.cross(v, u)), axis=2) @ circle
        rays = v[:, :, None] + (R / np.sqrt(distance**2 - R**2))[:, :, None] * ring
        uv = CENTER[:, None] + (1024 / 36 * p[5]) * rays[:, :2] / rays[:, 2:]
        score = cv2.remap(edges, uv.transpose(0, 2, 1).astype("f"), None, cv2.INTER_LINEAR).mean(1)
        results.append((angles[score.argmax()] * side, score.max()))
    return max(results, key=lambda t: abs(t[0]) if t[1] > 75 else 0)


def fit_motion(samples, n):
    t, angles = np.array(samples).T

    # A sinusoidal fit gives the phase for each integer half period.
    def harmonic(period):
        phase = t * np.pi / period
        matrix = np.stack([np.sin(phase), np.cos(phase)], axis=1)
        a, b = np.linalg.lstsq(matrix, angles, rcond=None)[0]
        loss = np.mean((matrix @ [a, b] - angles) ** 2)
        return loss, period, round(np.arctan2(-b, a) * period / np.pi) % (period * 2)

    _, interval, contact = min(harmonic(i) for i in range(4, n // 2 + 1))
    wave = np.sin(np.pi * (t - contact) / interval)
    arc = wave * (1 + 0.037 * wave**2) / 1.037

    def residual(params):
        peak, decay, start = params
        u = np.clip((t - start) / (n - 1 - start), 0, 1)
        return peak * arc * (1 - decay * u * u * (3 - 2 * u)) - angles

    fit = least_squares(
        residual,
        [min(abs(angles).max(), 85), 0.1, 0],
        bounds=([0, 0, 0], [85, 1, n - 2]),
        loss="soft_l1",
    )
    peak, decay, start = fit.x
    return {
        "contact": contact,
        "interval": interval,
        "angle": round(float(peak), 4),
        "decay": round(float(decay), 5),
        "start": round(start),
        "rmseDegrees": round(float(np.mean(fit.fun**2) ** 0.5), 4),
    }


def solve(stream, n):
    from scipy.interpolate import CubicSpline

    times, poses, errors, angles = [], [], [], []
    step = max(3, n // 80)
    for i, frame in enumerate(stream):
        if i % step and i != n - 1:
            continue
        frame = cv2.resize(frame, (1024, 576))
        result = pose(frame)
        if result is None or result[1] > 3 or result[2] < 14:
            if i >= 2 * step and not times:
                return None
            continue
        p, error, _ = result
        times.append(i)
        poses.append(p)
        errors.append(error)
        a, score = swing(frame, p)
        if score > 75:
            angles.append((i, float(a)))
    if len(angles) < max(8, 0.7 * n / step) or max(np.diff([0, *times, n - 1])) > 3 * step:
        return None
    motion = fit_motion(angles, n)
    if motion["angle"] < 5 or motion["rmseDegrees"] > 1.5:
        return None
    curve = CubicSpline(times, poses)
    keys = [*range(0, n - 1, 2 * step), n - 1]
    return {
        "mode": "cradle",
        "preset": "551",
        "assumed": ["rig dimensions", "optics and lighting", "set", "shutter"],
        "medianPinErrorPxAt1024": round(float(np.median(errors)), 3),
        "measurements": angles,
        "swing": motion,
        "camera": [{"frame": f, "pose": curve(f).round(6).tolist()} for f in keys],
    }


def script(data, n):
    s = data["swing"]
    motion = (
        "  swing angle {angle:.4f} contact {contact}f interval {interval}f "
        "decay {decay:.5f} during {start}f "
    ).format(**s) + f"{n - 1}f"
    stage = (
        Path(__file__).with_name("studio551.txt").read_text().replace("  optics", motion + "\n  optics")
    )
    lines = [
        "// Set & materials from study 551. Camera and pendulum fitted from pixels.",
        stage,
        f"shot relay studio {n}f {{",
        "  shutter 114 samples 2",
    ]
    for key in data["camera"]:
        f = key["frame"]
        x, y, z, tx, ty, lens = (f"{v:.6f}" for v in key["pose"])
        pos, aim = f"({x},{y},{z})", f"({tx},{ty},0)"
        if f == 0:
            lines.append(f"  camera {pos} aim {aim} lens {lens}")
        else:
            lines.extend(
                [
                    f"  key camera.position {f}f {pos} spline",
                    f"  key camera.aim {f}f {aim} spline",
                    f"  key camera.lens {f}f {lens} linear",
                ]
            )
    return "\n".join([*lines, "}", ""])


def refine(data, pairs):
    """Correct camera poses from optical flow between render and footage."""
    keys = {k["frame"]: k for k in data["camera"]}
    anchors = np.vstack([PINS, GRID])
    for i, (original, rendered) in enumerate(pairs):
        if i not in keys:
            continue
        images = [
            cv2.cvtColor(cv2.resize(f, (1024, 576)), cv2.COLOR_BGR2GRAY) for f in (rendered, original)
        ]
        p = np.array(keys[i]["pose"])
        uv = project(p, anchors)
        pixels, valid, _ = cv2.calcOpticalFlowPyrLK(
            *images, uv.astype("f"), None, winSize=(15, 15), maxLevel=1
        )
        mask = (valid[:, 0] == 1) & (np.linalg.norm(pixels - uv, axis=1) < 4)
        mask &= ((uv[:, 1] < 150) | (uv[:, 1] > 412)) & (uv[:, 1] < 570)
        if mask.sum() < 20:
            continue

        def error(q, mask=mask, pixels=pixels):
            return (project(q, anchors[mask]) - pixels[mask]).ravel()

        fit = least_squares(error, p, loss="soft_l1", f_scale=0.25)
        if np.max(abs(fit.x - p)) < 0.5:
            keys[i]["pose"] = fit.x.round(6).tolist()
