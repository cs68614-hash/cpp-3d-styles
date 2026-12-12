import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import cradle
import cv2
import layout
import numpy as np


class InverseTest(unittest.TestCase):
    def test_motion_uses_pixels_not_reference_timing(self):
        frames = np.arange(94)
        phase = np.sin(np.pi * (frames - 9) / 21)
        angles = 41 * phase * (1 + 0.037 * phase**2) / 1.037
        fit = cradle.fit_motion(list(zip(frames, angles)), len(frames))
        self.assertEqual(fit["interval"], 21)
        self.assertEqual(fit["contact"], 9)
        self.assertAlmostEqual(fit["angle"], 41, places=2)

    def test_script_uses_fixed_decimal(self):
        data = {
            "swing": {"contact": 1, "interval": 17, "angle": 45, "decay": 0.00001, "start": 0},
            "camera": [{"frame": 0, "pose": [-0.000084, 3, 11, 0, 2, 32]}],
        }
        code = cradle.script(data, 72)
        self.assertIn("-0.000084", code)
        self.assertIn("decay 0.00001", code)

    def test_optical_flow_translation(self):
        frame = np.random.default_rng(42).integers(0, 255, (120, 160), dtype=np.uint8)
        frame = cv2.cvtColor(frame, cv2.COLOR_GRAY2BGR)
        keys = layout.movement([frame, np.roll(frame, 3, axis=1)], [], 24)
        self.assertAlmostEqual(keys[-1]["offsets"][0][0] * 160, 3, delta=0.2)

    def test_no_salient_region(self):
        scene = [[{"box": [0, 0, 1, 1], "labels": {"automobile": 0.8}}]]
        with patch.object(layout, "classify", return_value=(scene, "test")):
            frame = np.full((90, 160, 3), 128, dtype=np.uint8)
            data = layout.analyze([frame], [0], 24, True, [frame])
        self.assertIn("retro_car", layout.script(data, 16 / 9))

    def test_local_import(self):
        with tempfile.TemporaryDirectory() as tmp:
            video = Path(tmp) / "two shots.mp4"
            out = Path(tmp) / "draft"
            subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-f",
                    "lavfi",
                    "-i",
                    "color=red:s=128x96:r=24:d=0.5",
                    "-f",
                    "lavfi",
                    "-i",
                    "color=blue:s=128x96:r=24:d=0.5",
                    "-filter_complex",
                    "concat=n=2:v=1:a=0",
                    "-c:v",
                    "libx264",
                    str(video),
                ],
                check=True,
            )
            args = [
                "node",
                "video/cli.ts",
                "reverse",
                str(video),
                "--no-vision",
                "--json",
                "-o",
                str(out),
            ]
            result = json.loads(subprocess.check_output(args))
            self.assertEqual(result["shotStarts"], [0, 12])
            self.assertEqual(result["mode"], "layout")
            self.assertEqual(result["frames"], 24)
            self.assertTrue((out / "keyframes.jpg").exists())
            script = out / "scene.film"
            source = script.read_text()
            self.assertNotIn(str(video), source)
            subprocess.run(["node", "video/cli.ts", "check", str(script), "--json"], check=True)
            self.assertNotEqual(subprocess.run(args, capture_output=True, check=False).returncode, 0)
            self.assertEqual(script.read_text(), source)
            args[-1] = str(Path(tmp) / "forced")
            forced = subprocess.run([*args, "--mode", "cradle"], capture_output=True, check=False)
            self.assertNotEqual(forced.returncode, 0)
            self.assertFalse(Path(args[-1]).exists())
