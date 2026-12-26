"""Run the extension with the message tray and notification services of the installed GNOME Shell.

The code comes from the Shell's own library; tests/shell/stand-ins replaces what draws. See tests/shell/bench.js.
"""
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

sys.path.insert(0, str(Path(__file__).parent))
from compiled import ROOT, compiled_extension  # noqa: E402

LIBRARIES = sorted(Path('/usr/lib/gnome-shell').glob('libshell-*.so'))
SHELL_FILES = ('ui/messageTray.js', 'ui/notificationDaemon.js', 'ui/windowAttentionHandler.js', 'misc/signalTracker.js')
TIMEOUT_SECONDS = 90


def shell_source(name):
    return subprocess.run(['gresource', 'extract', str(LIBRARIES[-1]), f'/org/gnome/shell/{name}'],
                          check=True, capture_output=True, text=True, timeout=30).stdout


def definition(text, start):
    """The top-level definition that starts with this text."""
    match = re.search(rf'^{re.escape(start)}.*?^\}}(?:\);)?$', text, re.MULTILINE | re.DOTALL)
    if not match:
        raise AssertionError(f'GNOME Shell has no "{start}"')
    return match.group()


def redirect_imports(root):
    for path in root.rglob('*.js'):
        up = os.path.relpath(root, path.parent)
        text = path.read_text()
        text = re.sub(r'''(['"])gi://(Clutter|Meta|Shell|St)(\?[^'"]*)?\1''', rf"'{up}/gi/\2.js'", text)
        text = re.sub(r'''(['"])resource:///org/gnome/shell/([^'"]*)\1''', rf"'{up}/shell/\2'", text)
        path.write_text(text)


@unittest.skipUnless(LIBRARIES and shutil.which('gjs') and shutil.which('gresource'), 'GNOME Shell not installed')
class ShellTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='notification-configurator-shell-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        tests = ROOT / 'tests/shell'
        shutil.copytree(tests / 'stand-ins', self.root, dirs_exist_ok=True)
        shutil.copytree(compiled_extension(), self.root / 'extension')
        shutil.copytree(ROOT / 'schemas', self.root / 'schemas')
        subprocess.run(['glib-compile-schemas', '--strict', str(self.root / 'schemas')], check=True, timeout=30)
        for path in tests.glob('*.js'):
            shutil.copy(path, self.root)

        for name in SHELL_FILES:
            (self.root / 'shell' / name).write_text(
                shell_source(name).replace('Gio.DBus.session', 'globalThis.sessionBus'))
        message_list = self.root / 'shell/ui/messageList.js'
        message_list.write_text(message_list.read_text() + '\n' +
                                definition(shell_source('ui/messageList.js'), 'export const Source = '))
        (self.root / 'shell/extensions').mkdir()
        (self.root / 'shell/extensions/extension.js').write_text(
            definition(shell_source('extensions/extension.js'), 'export class InjectionManager '))
        redirect_imports(self.root)

    def test_suites(self):
        suites = sorted(self.root.glob('*.test.js'))
        self.assertTrue(suites, 'no test suites found')
        environment = dict(os.environ, DBUS_SESSION_BUS_ADDRESS='disabled:', GIO_USE_VFS='local',
                           GSETTINGS_BACKEND='memory')
        # Each in its own process group, so that nothing keeps running after a timeout
        runs = []
        for suite in suites:
            output = (self.root / f'{suite.name}.log').open('w+')
            self.addCleanup(output.close)
            runs.append((suite, output, subprocess.Popen(
                ['gjs', '-m', str(suite)], env=environment, stdout=output, stderr=subprocess.STDOUT,
                start_new_session=True)))
        deadline = time.monotonic() + TIMEOUT_SECONDS
        for suite, output, process in runs:
            with self.subTest(suite.name):
                try:
                    status = process.wait(max(deadline - time.monotonic(), 0.1))
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid, signal.SIGKILL)
                    process.wait()
                    status = f'stopped after {TIMEOUT_SECONDS} seconds'
                output.seek(0)
                text = output.read()
                self.assertEqual(status, 0, text)
                self.assertNotRegex(text, 'CRITICAL|WARNING|JS ERROR')


if __name__ == '__main__':
    unittest.main()
