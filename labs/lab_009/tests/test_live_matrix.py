"""The build check: one repetition of every cell, compared with cases.jsonl's predictions.

Opt-in, because it takes a few minutes:  LAB009_LIVE=1 python -m unittest labs.lab_009.tests.test_live_matrix

This is a test of the build, not a reported run. A mismatch is a build bug to fix, or a
design point to raise before the full run.
"""
from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path

from labs.lab_009 import runner, scorer


@unittest.skipUnless(os.environ.get("LAB009_LIVE") == "1", "set LAB009_LIVE=1 to run the build check")
class LiveMatrixTest(unittest.TestCase):
    def test_every_cell_matches_its_prediction(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d)
            runner.run_matrix(out, list(runner.PLACEMENTS), ["sdk", "plain"], None, 1, 2.0, 9, log=lambda m: None)
            got = scorer.write_outputs(out / "raw", out / "scored")
            rows = [json.loads(l) for l in (out / "scored" / "observations.jsonl").read_text().splitlines()]
            inconclusive = [r for r in rows if r["kind"] == "run" and r["outcome"] == "inconclusive"]
            self.assertEqual(inconclusive, [])
            self.assertEqual((got["runs"], got["cells"]), (136, 128))  # 16 rows x 4 x 2, plus B09's controls
            self.assertEqual(got["matrix_problems"], [])
            self.assertEqual(got["matching"], got["cells"], (out / "scored" / "RESULTS.md").read_text())


if __name__ == "__main__":
    unittest.main()
