#!/usr/bin/env python3
"""Over the Edge's card script stops before Chrome when the typeface is missing, so a good published PDF stays. Standard library only."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

GAME = Path(__file__).resolve().parents[1] / 'parts' / 'over-the-edge'


class MissingTypeface(unittest.TestCase):
    def test_stops_and_leaves_the_published_pdf(self):
        with tempfile.TemporaryDirectory() as folder:
            here = Path(folder) / 'parts' / 'over-the-edge'   # no node_modules two levels up
            (here / 'published').mkdir(parents=True)
            for name in ('cards.py', 'tasks.json'):
                shutil.copy(GAME / name, here / name)
            good = here / 'published' / 'over-the-edge-cards-et.pdf'
            good.write_bytes(b'%PDF good')
            run = subprocess.run([sys.executable, str(here / 'cards.py')], capture_output=True, text=True,
                                 env={**os.environ, 'CHROME': str(Path(folder) / 'no-chrome')})
            self.assertNotEqual(run.returncode, 0)
            self.assertIn('is missing', run.stderr)
            self.assertEqual(good.read_bytes(), b'%PDF good')
            self.assertEqual(sorted(p.name for p in (here / 'published').iterdir()), [good.name])


if __name__ == '__main__':
    unittest.main()
