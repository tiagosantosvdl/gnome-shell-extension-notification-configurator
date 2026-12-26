"""The extension compiled from src/, once for all tests of a run."""
import atexit
import functools
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


@functools.cache
def compiled_extension():
    directory = tempfile.mkdtemp(prefix='notification-configurator-')
    atexit.register(shutil.rmtree, directory, ignore_errors=True)
    # Newer versions of Node reserve 512 MB for compiled code, which counts for the memory limit
    # of the tests although it is not used. The compiler does not fit beside it.
    version = subprocess.check_output(['node', '--version'], text=True, timeout=30)
    options = ['--jitless'] if int(version.strip().lstrip('v').split('.')[0]) > 22 else []
    subprocess.run(['node', *options, 'node_modules/typescript/bin/tsc', '--outDir', directory],
                   cwd=ROOT, check=True, timeout=120)
    return Path(directory)
