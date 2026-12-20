#!/usr/bin/env python3
"""설치한 플러그인을 원본 저장소와 같은 판으로 맞춘다."""
import argparse
import json
import os
import shlex
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MARKETPLACE = 'hibye-plugins'
HOSTS = ('claude', 'codex', 'muse')
LINE_LIMIT = 200


def claude_home():
    value = os.environ.get('CLAUDE_CONFIG_DIR')
    if value:
        return Path(value)
    return Path.home() / '.claude'


def codex_home():
    value = os.environ.get('CODEX_HOME')
    if value:
        return Path(value)
    return Path.home() / '.codex'


def muse_home():
    value = os.environ.get('XDG_DATA_HOME')
    if value:
        return Path(value) / 'muse'
    return Path.home() / '.local' / 'share' / 'muse'


def host_present(host):
    if host == 'claude':
        return (claude_home() / 'plugins').is_dir()
    if host == 'codex':
        return (codex_home() / 'plugins').is_dir()
    if host == 'muse':
        return (muse_home() / 'plugins').is_dir()
    return False


def load_matrix(root):
    data = json.loads((root / 'plugin-hosts.json').read_text())
    for name, hosts in data.items():
        if not (root / 'plugins' / name).is_dir():
            raise ValueError('없는 플러그인: ' + name)
        for host in hosts:
            if host not in HOSTS:
                raise ValueError('없는 호스트: ' + host)
    return data


def source_version(root, name, ref=None):
    if ref is not None:
        result = subprocess.run(
            ['git', '-C', str(root), 'show',
             ref + ':plugins/' + name + '/.claude-plugin/plugin.json'],
            capture_output=True, text=True)
        if result.returncode == 0:
            try:
                return json.loads(result.stdout).get('version')
            except (ValueError, AttributeError):
                pass
        return source_version(root, name)
    try:
        text = (root / 'plugins' / name / '.claude-plugin' / 'plugin.json').read_text()
    except OSError:
        return None
    return json.loads(text).get('version')


def installed_version(host, name):
    if host == 'claude':
        try:
            text = (claude_home() / 'plugins' / 'installed_plugins.json').read_text()
        except OSError:
            return None
        records = json.loads(text).get('plugins', {}).get(name + '@' + MARKETPLACE, [])
        for record in records:
            if record.get('scope') == 'user':
                return record.get('version')
        return None
    if host == 'codex':
        base = codex_home() / 'plugins' / 'cache' / MARKETPLACE / name
        try:
            entries = [entry for entry in base.iterdir()
                       if not entry.is_symlink() and entry.is_dir()
                       and entry.name != 'current' and entry.name != 'skills']
        except OSError:
            return None
        if not entries:
            return None
        return max(entries, key=lambda entry: entry.stat().st_mtime).name
    if host == 'muse':
        try:
            text = (muse_home() / 'plugins' / 'installed.json').read_text()
        except OSError:
            return None
        record = json.loads(text).get('plugins', {}).get(name)
        if record is None:
            return None
        return record.get('version')
    return None


def drift(root, matrix, ref):
    rows = []
    for name, hosts in matrix.items():
        for host in hosts:
            if not host_present(host):
                continue
            src = source_version(root, name, ref)
            inst = installed_version(host, name)
            if inst != src:
                rows.append((name, host, inst, src))
    return rows


def status(root, fetch):
    try:
        if fetch:
            try:
                subprocess.run(['git', '-C', str(root), 'fetch', '-q', 'origin', 'main'],
                               capture_output=True, text=True, timeout=5)
            except (subprocess.SubprocessError, OSError):
                pass
        rows = drift(root, load_matrix(root), 'origin/main')
        if not rows:
            return 0
        items = ' · '.join(name + '/' + host + ' '
                            + (inst if inst is not None else '없음') + '→' + str(src)
                            for name, host, inst, src in rows)
        print('PLUGIN_DRIFT: 설치본이 플러그인 원본(origin/main)과 다르다 — '
              + items + ' · 갱신: ' + sys.executable + ' ' + str(root)
              + '/scripts/update-installed.py')
        return 0
    except Exception as error:
        print('PLUGIN_DRIFT: 점검 실패 — ' + str(error))
        return 0


def cut(line):
    if len(line) <= LINE_LIMIT:
        return line
    return line[:LINE_LIMIT] + '…'


def run_sync(root, args):
    command = os.environ.get('PLUGIN_SYNC_CMD')
    if command:
        prefix = shlex.split(command)
    else:
        prefix = [sys.executable, str(root / 'scripts' / 'sync-plugins.py')]
    result = subprocess.run(prefix + args, cwd=root, text=True, capture_output=True)
    lines = (result.stdout + result.stderr).splitlines()
    for candidate in lines:
        if candidate.startswith('NOT SYNCHRONIZED'):
            return result.returncode, cut(candidate)
    for candidate in reversed(lines):
        if candidate:
            return result.returncode, cut(candidate)
    return result.returncode, ''


def claude_command():
    value = os.environ.get('PLUGIN_CLAUDE_CMD')
    return shlex.split(value) if value else ['claude']


def run_claude(args, cwd=None):
    try:
        result = subprocess.run(claude_command() + args, cwd=cwd, text=True, capture_output=True)
    except OSError as error:
        return 1, cut(str(error))
    lines = [line for line in (result.stdout + result.stderr).splitlines() if line]
    return result.returncode, cut(lines[-1] if lines else '')


def update_claude_only(name, installed):
    """.codex-plugin 이 없는 Claude 전용 플러그인을 Claude CLI 로 올린다.

    sync-plugins.py 는 Codex manifest 가 있어야 다룬다. Claude 전용 플러그인의 카탈로그 항목은
    원본 폴더를 가리키는 상대경로이고, Claude CLI 는 카탈로그가 아니라 그 폴더의 plugin.json 판을 따른다.
    """
    plugin_id = name + '@' + MARKETPLACE
    code, line = run_claude(['plugin', 'marketplace', 'update', MARKETPLACE])
    if code != 0:
        return code, 'marketplace update — ' + line
    targets = [('user', None)]
    try:
        records = json.loads((claude_home() / 'plugins' / 'installed_plugins.json').read_text()
                             ).get('plugins', {}).get(plugin_id, [])
    except (OSError, ValueError):
        records = []
    for record in records:
        scope, project = record.get('scope'), record.get('projectPath')
        if scope in ('project', 'local') and project and Path(project).is_dir():
            targets.append((scope, project))
    for scope, project in targets:
        action = 'install' if scope == 'user' and not installed else 'update'
        code, line = run_claude(['plugin', action, plugin_id, '--scope', scope], cwd=project)
        if code != 0:
            return code, scope + (' ' + project if project else '') + ' — ' + line
    return 0, line


def blocks_pull(line):
    """git status --porcelain 한 줄이 갱신을 막는 고친 파일인가."""
    if not line:
        return False
    if line.startswith('?? '):
        path = line[3:]
        if path.startswith('"'):
            path = path[1:]
        # 추적하지 않는 feedback/** 는 스킬 개선 기록이라 갱신을 막지 않는다.
        return not path.startswith('feedback/')
    return True


def update(root, pull):
    if pull:
        branch = subprocess.run(
            ['git', '-C', str(root), 'rev-parse', '--abbrev-ref', 'HEAD'],
            capture_output=True, text=True).stdout.strip()
        dirty = len([line for line in subprocess.run(
            ['git', '-C', str(root), 'status', '--porcelain'],
            capture_output=True, text=True).stdout.splitlines() if blocks_pull(line)])
        if branch != 'main' or dirty > 0:
            print('중단: 원본 checkout 이 main 이 아니거나 고친 파일이 있다('
                  + branch + ', 고친 파일 ' + str(dirty) + '개). 아무것도 바꾸지 않았다.')
            return 2
        result = subprocess.run(['git', '-C', str(root), 'pull', '--ff-only', 'origin', 'main'],
                                capture_output=True, text=True)
        if result.returncode != 0:
            output = (result.stdout + result.stderr).splitlines()
            last = output[-1] if output else ''
            print('중단: git pull 실패 — ' + last)
            return 2
    matrix = load_matrix(root)
    failed = False
    upgraded = set()
    for name, hosts in matrix.items():
        for host in hosts:
            if not host_present(host):
                print(name + '/' + host + ': 호스트 없음')
                continue
            src = source_version(root, name)
            inst = installed_version(host, name)
            shown = inst if inst is not None else '없음'
            if not (root / 'plugins' / name / '.codex-plugin' / 'plugin.json').exists():
                if inst == src:
                    print(name + '/' + host + ': 같음(판만 비교)')
                elif host != 'claude':
                    print(name + '/' + host + ': 못 올림 ' + shown + '→' + str(src)
                          + ' — .codex-plugin/plugin.json 이 없어 Claude 밖의 호스트에는 올리지 못한다')
                    failed = True
                else:
                    code, line = update_claude_only(name, inst is not None)
                    after = installed_version(host, name)
                    if code == 0 and after == src:
                        print(name + '/' + host + ': 올림 ' + shown + '→' + str(src))
                    else:
                        print(name + '/' + host + ': 실패 — ' + line)
                        failed = True
                continue
            if inst == src:
                code, line = run_sync(root, ['--plugin', name, '--host', host, '--check'])
                if code == 0:
                    print(name + '/' + host + ': 같음')
                else:
                    print(name + '/' + host + ': 판은 같고 내용이 다름 — ' + line)
            else:
                code, line = run_sync(root, ['--plugin', name, '--host', host])
                after = installed_version(host, name)
                if code == 0 and after == src:
                    print(name + '/' + host + ': 올림 ' + shown + '→' + str(src))
                    upgraded.add(host)
                else:
                    print(name + '/' + host + ': 실패 — ' + line)
                    failed = True
    if 'codex' in upgraded:
        print('Codex: 훅이 바뀐 판이면 Codex 에서 훅을 다시 신뢰해야 주입된다.')
    if 'muse' in upgraded:
        print('muse: muse plugins inspect <이름> 의 status 가 trusted_enabled 가 아니면 '
              + 'muse plugins approve <이름> 을 돌린다.')
    if failed:
        return 1
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('--status', action='store_true')
    parser.add_argument('--no-fetch', action='store_true')
    parser.add_argument('--no-pull', action='store_true')
    parser.add_argument('--root', default=str(ROOT))
    args = parser.parse_args(argv)
    root = Path(args.root).resolve()
    if args.status:
        return status(root, fetch=not args.no_fetch)
    return update(root, pull=not args.no_pull)


if __name__ == '__main__':
    raise SystemExit(main())
