"""Run the Node tests under tests/js on the compiled modules without GNOME imports."""
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).parent))
from compiled import ROOT, compiled_extension  # noqa: E402

TIMEOUT_SECONDS = 120
# Per process. Node's own heap limit does not cover all of its memory.
MEMORY_BYTES = 1024 ** 3


def limit_memory():
    resource.setrlimit(resource.RLIMIT_DATA, (MEMORY_BYTES, MEMORY_BYTES))


class NodeTests(unittest.TestCase):
    def test_node_suites(self):
        suites = sorted(str(p.relative_to(ROOT)) for p in (ROOT / 'tests' / 'js').glob('*.test.mjs'))
        self.assertTrue(suites, 'no Node test suites found')
        # Node runs every suite in its own process. They share a process group,
        # so that none of them keeps running after a timeout.
        process = subprocess.Popen(
            ['node', '--test', '--test-concurrency=4', *suites],
            cwd=ROOT, env=dict(os.environ, EXTENSION_DIRECTORY=str(compiled_extension())), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
            start_new_session=True, preexec_fn=limit_memory,
        )
        try:
            output, _ = process.communicate(timeout=TIMEOUT_SECONDS)
        finally:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
        self.assertEqual(process.returncode, 0, output)


if __name__ == '__main__':
    unittest.main()
