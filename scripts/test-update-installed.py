#!/usr/bin/env python3
"""update-installed.py regressions; only isolated temporary directories."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest


sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('update_installed', HERE / 'update-installed.py')
update_installed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(update_installed)


FAKE_SYNC = """import json, os, sys
from pathlib import Path
tmp = Path(__file__).resolve().parent
with open(tmp / 'calls.jsonl', 'a') as handle:
    handle.write(json.dumps(sys.argv[1:]) + '\\n')
if '--check' not in sys.argv and os.environ.get('FAKE_SYNC_INSTALL'):
    target = tmp / 'xdg/muse/plugins/installed.json'
    target.write_text(json.dumps({'version': 1, 'plugins': {'a': {'version': os.environ['FAKE_SYNC_INSTALL']}}}))
print('NOT SYNCHRONIZED: fake' if os.environ.get('FAKE_SYNC_RC') else 'OK fake')
raise SystemExit(int(os.environ.get('FAKE_SYNC_RC', '0')))
"""

FAKE_CLAUDE = """import json, os, sys
from pathlib import Path
tmp = Path(__file__).resolve().parent
with open(tmp / 'claude-calls.jsonl', 'a') as handle:
    handle.write(json.dumps(sys.argv[1:]) + '\\n')
if sys.argv[1:3] in (['plugin', 'update'], ['plugin', 'install']) and os.environ.get('FAKE_CLAUDE_INSTALL'):
    path = tmp / 'claude/plugins/installed_plugins.json'
    data = json.loads(path.read_text())
    data['plugins'][sys.argv[3]] = [{'scope': 'user', 'version': os.environ['FAKE_CLAUDE_INSTALL'], 'installPath': 'x'}]
    path.write_text(json.dumps(data))
print('fake claude failed' if os.environ.get('FAKE_CLAUDE_RC') else 'ok')
raise SystemExit(int(os.environ.get('FAKE_CLAUDE_RC', '0')))
"""


class UpdateInstalledTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.old_env = dict(os.environ)
        os.environ.pop('FAKE_SYNC_RC', None)
        os.environ.pop('FAKE_SYNC_INSTALL', None)
        self.root = self.tmp / 'root'
        (self.root / 'plugins' / 'a' / '.claude-plugin').mkdir(parents=True)
        (self.root / 'plugins' / 'a' / '.codex-plugin').mkdir(parents=True)
        (self.root / 'plugins' / 'b' / '.claude-plugin').mkdir(parents=True)
        manifest_a = json.dumps({'name': 'a', 'version': '0.2.0'})
        (self.root / 'plugins' / 'a' / '.claude-plugin' / 'plugin.json').write_text(manifest_a)
        (self.root / 'plugins' / 'a' / '.codex-plugin' / 'plugin.json').write_text(manifest_a)
        (self.root / 'plugins' / 'b' / '.claude-plugin' / 'plugin.json').write_text(
            json.dumps({'name': 'b', 'version': '1.0.0'}))
        (self.root / 'plugin-hosts.json').write_text(
            json.dumps({'a': ['claude', 'codex', 'muse'], 'b': ['claude']}))
        self.git('init', '-q', '-b', 'main')
        self.git('config', 'user.name', 'test')
        self.git('config', 'user.email', 'test@example.com')
        self.git('add', '-A')
        self.git('commit', '-qm', 'fixture')
        os.environ['CLAUDE_CONFIG_DIR'] = str(self.tmp / 'claude')
        os.environ['CODEX_HOME'] = str(self.tmp / 'codex')
        os.environ['XDG_DATA_HOME'] = str(self.tmp / 'xdg')
        self.set_claude({'a': '0.2.0', 'b': '1.0.0'})
        self.set_codex('a', '0.2.0')
        self.set_muse({'a': '0.2.0'})
        (self.tmp / 'fake-sync.py').write_text(FAKE_SYNC)
        os.environ['PLUGIN_SYNC_CMD'] = sys.executable + ' ' + str(self.tmp / 'fake-sync.py')
        (self.tmp / 'fake-claude.py').write_text(FAKE_CLAUDE)
        os.environ['PLUGIN_CLAUDE_CMD'] = sys.executable + ' ' + str(self.tmp / 'fake-claude.py')

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.old_env)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def git(self, *args):
        subprocess.run(['git', '-C', str(self.root), *args],
                       check=True, capture_output=True, text=True)

    def set_claude(self, versions):
        path = self.tmp / 'claude' / 'plugins' / 'installed_plugins.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({'version': 2, 'plugins': {
            name + '@hibye-plugins': [{'scope': 'user', 'version': version, 'installPath': 'x'}]
            for name, version in versions.items()}}))

    def set_codex(self, name, version):
        path = self.tmp / 'codex' / 'plugins' / 'cache' / 'hibye-plugins' / name / version
        path.mkdir(parents=True, exist_ok=True)

    def set_muse(self, versions):
        path = self.tmp / 'xdg' / 'muse' / 'plugins' / 'installed.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({'version': 1, 'plugins': {
            name: {'version': version} for name, version in versions.items()}}))

    def calls(self):
        path = self.tmp / 'calls.jsonl'
        if not path.exists():
            return []
        return [json.loads(line) for line in path.read_text().splitlines() if line]

    def claude_calls(self):
        path = self.tmp / 'claude-calls.jsonl'
        if not path.exists():
            return []
        return [json.loads(line) for line in path.read_text().splitlines() if line]

    def run_main(self, *argv):
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            value = update_installed.main(['--root', str(self.root), *argv])
        return value, stream.getvalue()

    def test_status_all_same_prints_nothing(self):
        value, out = self.run_main('--status', '--no-fetch')
        self.assertEqual(value, 0)
        self.assertEqual(out, '')

    def test_status_reports_older_muse(self):
        self.set_muse({'a': '0.1.0'})
        value, out = self.run_main('--status', '--no-fetch')
        self.assertEqual(value, 0)
        self.assertEqual(len(out.splitlines()), 1)
        self.assertTrue(out.startswith('PLUGIN_DRIFT:'))
        self.assertIn('a/muse 0.1.0→0.2.0', out)
        self.assertNotIn('a/claude', out)

    def test_status_skips_absent_host(self):
        shutil.rmtree(self.tmp / 'xdg')
        value, out = self.run_main('--status', '--no-fetch')
        self.assertEqual(value, 0)
        self.assertEqual(out, '')

    def test_status_reports_not_installed(self):
        self.set_claude({'a': '0.2.0'})
        value, out = self.run_main('--status', '--no-fetch')
        self.assertIn('b/claude 없음→1.0.0', out)

    def test_status_uses_origin_main(self):
        manifest = json.dumps({'name': 'a', 'version': '0.3.0'})
        (self.root / 'plugins' / 'a' / '.claude-plugin' / 'plugin.json').write_text(manifest)
        (self.root / 'plugins' / 'a' / '.codex-plugin' / 'plugin.json').write_text(manifest)
        self.git('add', '-A')
        self.git('commit', '-qm', 'bump a')
        self.git('update-ref', 'refs/remotes/origin/main', 'HEAD')
        self.git('reset', '-q', '--hard', 'HEAD~1')
        value, out = self.run_main('--status', '--no-fetch')
        self.assertIn('a/claude 0.2.0→0.3.0', out)

    def test_status_never_fails(self):
        (self.root / 'plugin-hosts.json').write_text('{')
        value, out = self.run_main('--status', '--no-fetch')
        self.assertEqual(value, 0)
        self.assertTrue(out.startswith('PLUGIN_DRIFT: 점검 실패'))

    def test_update_checks_when_same(self):
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 0)
        self.assertEqual(self.calls(), [
            ['--plugin', 'a', '--host', 'claude', '--check'],
            ['--plugin', 'a', '--host', 'codex', '--check'],
            ['--plugin', 'a', '--host', 'muse', '--check'],
        ])
        self.assertIn('b/claude: 같음(판만 비교)', out)

    def test_update_installs_when_version_differs(self):
        self.set_muse({'a': '0.1.0'})
        os.environ['FAKE_SYNC_INSTALL'] = '0.2.0'
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 0)
        self.assertEqual(self.calls().count(['--plugin', 'a', '--host', 'muse']), 1)
        self.assertIn('a/muse: 올림 0.1.0→0.2.0', out)
        self.assertIn('muse plugins approve', out)

    def test_update_reports_failed_install(self):
        self.set_muse({'a': '0.1.0'})
        os.environ['FAKE_SYNC_RC'] = '1'
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 1)
        self.assertIn('a/muse: 실패 — NOT SYNCHRONIZED: fake', out)

    def test_update_fails_when_version_unchanged_after_install(self):
        self.set_muse({'a': '0.1.0'})
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 1)
        self.assertIn('a/muse: 실패', out)
        self.assertNotIn('a/muse: 올림', out)

    def test_update_same_version_drift_is_not_installed(self):
        os.environ['FAKE_SYNC_RC'] = '1'
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 0)
        self.assertIn('a/claude: 판은 같고 내용이 다름', out)
        self.assertTrue(all('--check' in call for call in self.calls()))

    def test_update_claude_only_plugin_uses_claude_cli(self):
        self.set_claude({'a': '0.2.0', 'b': '0.9.0'})
        os.environ['FAKE_CLAUDE_INSTALL'] = '1.0.0'
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 0)
        self.assertIn('b/claude: 올림 0.9.0→1.0.0', out)
        self.assertEqual(self.claude_calls(), [
            ['plugin', 'marketplace', 'update', 'hibye-plugins'],
            ['plugin', 'update', 'b@hibye-plugins', '--scope', 'user'],
        ])
        self.assertTrue(all('b' not in call for call in self.calls()))

    def test_update_claude_only_plugin_installs_when_missing(self):
        self.set_claude({'a': '0.2.0'})
        os.environ['FAKE_CLAUDE_INSTALL'] = '1.0.0'
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 0)
        self.assertIn('b/claude: 올림 없음→1.0.0', out)
        self.assertIn(['plugin', 'install', 'b@hibye-plugins', '--scope', 'user'], self.claude_calls())

    def test_update_claude_only_plugin_fails_when_version_unchanged(self):
        self.set_claude({'a': '0.2.0', 'b': '0.9.0'})
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 1)
        self.assertIn('b/claude: 실패', out)
        self.assertNotIn('b/claude: 올림', out)

    def test_update_claude_only_plugin_reports_cli_failure(self):
        self.set_claude({'a': '0.2.0', 'b': '0.9.0'})
        os.environ['FAKE_CLAUDE_RC'] = '1'
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 1)
        self.assertIn('b/claude: 실패 — marketplace update — fake claude failed', out)
        self.assertEqual(len(self.claude_calls()), 1)

    def test_update_claude_only_plugin_other_host_is_not_installed(self):
        (self.root / 'plugin-hosts.json').write_text(
            json.dumps({'a': ['claude', 'codex', 'muse'], 'b': ['claude', 'muse']}))
        self.set_muse({'a': '0.2.0', 'b': '0.9.0'})
        value, out = self.run_main('--no-pull')
        self.assertEqual(value, 1)
        self.assertIn('b/muse: 못 올림 0.9.0→1.0.0', out)
        self.assertEqual(self.claude_calls(), [])

    def test_update_stops_on_dirty_checkout(self):
        (self.root / 'x.txt').write_text('x')
        value, out = self.run_main()
        self.assertEqual(value, 2)
        self.assertIn('중단', out)
        self.assertIn('고친 파일 1개', out)
        self.assertEqual(self.calls(), [])

    def test_update_ignores_only_untracked_feedback(self):
        origin = self.tmp / 'origin.git'
        subprocess.run(['git', 'clone', '-q', '--bare', str(self.root), str(origin)],
                       check=True, capture_output=True, text=True)
        self.git('remote', 'add', 'origin', str(origin))
        (self.root / 'feedback').mkdir()
        (self.root / 'feedback' / 'x.md').write_text('기록')
        value, out = self.run_main()
        self.assertEqual(value, 0, out)
        self.assertNotIn('중단', out)
        checks = self.calls()
        self.assertEqual(len(checks), 3)
        # 그 밖의 추적 안 하는 파일은 여전히 멈춘다.
        (self.root / 'x.txt').write_text('x')
        value, out = self.run_main()
        self.assertEqual(value, 2)
        self.assertIn('고친 파일 1개', out)
        (self.root / 'x.txt').unlink()
        # 추적하는 feedback 파일의 변경도 여전히 멈춘다.
        (self.root / 'feedback' / 'kept.md').write_text('a')
        self.git('add', 'feedback/kept.md')
        self.git('commit', '-qm', 'kept')
        (self.root / 'feedback' / 'kept.md').write_text('b')
        value, out = self.run_main()
        self.assertEqual(value, 2)
        self.assertIn('고친 파일 1개', out)
        self.assertEqual(self.calls(), checks)

    def test_codex_version_is_latest_directory(self):
        self.set_codex('a', '0.1.0')
        base = self.tmp / 'codex' / 'plugins' / 'cache' / 'hibye-plugins' / 'a'
        os.utime(base / '0.1.0', (1000, 1000))
        os.utime(base / '0.2.0', (2000, 2000))
        (base / 'current').symlink_to('0.1.0', target_is_directory=True)
        self.assertEqual(update_installed.installed_version('codex', 'a'), '0.2.0')

    def test_run_sync_cuts_long_line(self):
        os.environ['PLUGIN_SYNC_CMD'] = shlex.join(
            [sys.executable, '-c', "print('NOT SYNCHRONIZED: ' + 'x' * 500)"])
        code, line = update_installed.run_sync(self.root, [])
        self.assertEqual(code, 0)
        self.assertEqual(len(line), 201)
        self.assertTrue(line.startswith('NOT SYNCHRONIZED: xxx'))
        self.assertTrue(line.endswith('…'))


if __name__ == '__main__':
    unittest.main()
