"""Exercise the settings window with a private GTK display and in-memory settings."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

sys.path.insert(0, str(Path(__file__).parent))
from compiled import ROOT, compiled_extension  # noqa: E402

GNOME_MODULE = 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js'


@unittest.skipUnless(shutil.which('gjs') and shutil.which('gtk4-broadwayd'), 'Native GTK test tools not installed')
class PreferencesTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='nc-preferences-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        shutil.copytree(compiled_extension(), self.root / 'extension')
        shutil.copytree(ROOT / 'schemas', self.root / 'schemas')
        shutil.copy(ROOT / 'tests/preferences.mjs', self.root)
        subprocess.run(['glib-compile-schemas', '--strict', str(self.root / 'schemas')], check=True, timeout=30)
        # GNOME's base class and gettext need a registered extension. This one marks every translated text.
        (self.root / 'gnome.js').write_text(
            'export class ExtensionPreferences {}\nexport const gettext = text => `«${text}»`;\n')
        for path in (self.root / 'extension').rglob('*.js'):
            path.write_text(path.read_text().replace(GNOME_MODULE, os.path.relpath(self.root / 'gnome.js', path.parent)))

        runtime = self.root / 'runtime'
        runtime.mkdir(mode=0o700)
        self.env = dict(os.environ, GSETTINGS_BACKEND='memory', GDK_BACKEND='broadway', BROADWAY_DISPLAY=':0',
                        DBUS_SESSION_BUS_ADDRESS='disabled:', GIO_USE_VFS='local', HOME=str(self.root),
                        XDG_DATA_HOME=str(self.root / 'data'), XDG_CACHE_HOME=str(self.root / 'cache'),
                        XDG_RUNTIME_DIR=str(runtime), XDG_CONFIG_HOME=str(self.root / 'config'))
        server = subprocess.Popen(
            ['gtk4-broadwayd', f'--unixsocket={self.root / "http.socket"}', ':0'],
            env=self.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        )
        self.addCleanup(server.communicate, timeout=5)
        self.addCleanup(server.terminate)
        deadline = time.monotonic() + 5
        while not (runtime / 'broadway1.socket').exists():
            if server.poll() is not None:
                self.fail(f'GTK display failed: {server.stdout.read()}')
            if time.monotonic() > deadline:
                self.fail('GTK display did not start')
            time.sleep(0.05)

    def test_window(self):
        result = subprocess.run(['gjs', '-m', str(self.root / 'preferences.mjs')], cwd=self.root,
                                env=self.env, text=True, capture_output=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        for problem in ('JS ERROR', 'CRITICAL', 'markup'):
            self.assertNotIn(problem, result.stderr)
        self.assertIn('Preferences checks passed', result.stdout)


if __name__ == '__main__':
    unittest.main()
