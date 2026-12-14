'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { readInput, loadProject, stringList } = require('./project-config.cjs')

const STATE_DIR = 'verification-setup'
const VERIFY_SCRIPT = path.resolve(__dirname, '../scripts/verify.mjs')

function git(root, args, env) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: env || process.env, maxBuffer: 256 * 1024 * 1024 })
  if (result.error || result.status !== 0) {
    const line = ((result.stderr || '').split('\n').find((l) => l.trim()) || 'git ' + args[0] + ' 실패').trim()
    throw new Error(line)
  }
  return result.stdout
}

function gitDirOf(root) {
  return git(root, ['rev-parse', '--absolute-git-dir']).trim()
}

function workTree(root) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-index-'))
  try {
    const index = path.join(tmp, 'index')
    const real = path.resolve(root, git(root, ['rev-parse', '--git-path', 'index']).trim())
    if (fs.existsSync(real)) {
      fs.copyFileSync(real, index)
      const stat = fs.statSync(real)
      fs.utimesSync(index, stat.atime, stat.mtime)
    }
    const env = { ...process.env, GIT_INDEX_FILE: index }
    git(root, ['add', '-A'], env)
    return git(root, ['write-tree'], env).trim()
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

function headTree(root) {
  try {
    return git(root, ['rev-parse', 'HEAD^{tree}']).trim()
  } catch {
    return git(root, ['hash-object', '-t', 'tree', '/dev/null']).trim()
  }
}

function safeId(value) {
  return typeof value === 'string' && value !== '' ? value.replace(/[^A-Za-z0-9_-]/g, '_') : 'unknown'
}

function readState(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    return value && typeof value.tree === 'string' ? { tree: value.tree, at: Number(value.at) || 0 } : null
  } catch {
    return null
  }
}

function writeState(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + '.' + process.pid + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(value) + '\n')
  fs.renameSync(tmp, file)
}

function expandBraces(glob) {
  const found = /\{([^{}]*)\}/.exec(glob)
  if (!found) return [glob]
  return found[1].split(',').flatMap((alt) => expandBraces(glob.slice(0, found.index) + alt + glob.slice(found.index + found[0].length)))
}

function globToRegex(glob) {
  let out = ''
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i]
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        i++
        if (glob[i + 1] === '/') {
          i++
          out += '(?:.*/)?'
        } else out += '.*'
      } else out += '[^/]*'
    } else if (ch === '?') out += '[^/]'
    else out += ch.replace(/[.+^$()|[\]\\{}]/g, '\\$&')
  }
  return new RegExp('^' + out + '$')
}

function globMatcher(globs) {
  const patterns = globs.flatMap((glob) => expandBraces(glob.replace(/^\.\//, ''))).map(globToRegex)
  return (rel) => patterns.some((pattern) => pattern.test(rel))
}

function underMaps(rel, maps) {
  if (typeof maps !== 'string' || maps === '') return false
  const clean = maps.replace(/^\.\//, '')
  return clean.endsWith('/') ? rel.startsWith(clean) : rel === clean
}

function changedPaths(root, from, to) {
  return git(root, ['diff', '--name-only', '--no-renames', '-z', from, to]).split('\0').filter((p) => p !== '')
}

function main() {
  const input = readInput()
  if (!input) return 0
  const project = loadProject(input.cwd)
  if (project === null) return 0
  const verify = typeof project.config.verify === 'string' ? project.config.verify.trim() : ''
  if (verify === '') return 0
  const root = project.root
  let now
  let gitDir
  let baseline
  let paths
  const id = safeId(input.session_id)
  try {
    gitDir = gitDirOf(root)
    now = workTree(root)
    const stateDir = path.join(gitDir, STATE_DIR)
    const session = readState(path.join(stateDir, 'session-' + id + '.json'))
    const verified = readState(path.join(stateDir, 'verified.json'))
    if (verified !== null && verified.tree === now) return 0
    if (session !== null) baseline = verified !== null && verified.at >= session.at ? verified.tree : session.tree
    else baseline = headTree(root)
    if (baseline === now) return 0
    paths = changedPaths(root, baseline, now)
  } catch (error) {
    process.stderr.write('verification-setup: 검증 여부를 재지 못해 Stop 검사를 건너뛴다 (' + error.message + ')\n')
    return 0
  }
  const isDoc = globMatcher(stringList(project.config.docs))
  const maps = project.config.maps
  const unverified = paths.filter((rel) => underMaps(rel, maps) || !isDoc(rel))
  if (unverified.length === 0) return 0
  const blockedFile = path.join(gitDir, STATE_DIR, 'blocked-' + id + '.json')
  const blocked = readState(blockedFile)
  if (input.stop_hook_active === true && blocked !== null && blocked.tree === now) {
    process.stderr.write('verification-setup: 같은 트리로 이미 한 번 막았으므로 이번에는 막지 않는다 (미검증: ' + unverified.length + '개 파일)\n')
    return 0
  }
  try {
    writeState(blockedFile, { tree: now, at: Date.now() })
  } catch {}
  const shown = unverified.slice(0, 5).join(', ') + (unverified.length > 5 ? ' 외 ' + (unverified.length - 5) : '')
  const reason =
    '이 세션에서 바꾼 파일이 아직 검증되지 않았다: ' + shown + '. ' +
    '`node ' + VERIFY_SCRIPT + '` 로 대조와 고른 시험을 돌린다(프로젝트 verify: `' + verify + '`). ' +
    '돌릴 수 없으면 그 까닭을 사용자에게 보고하고 끝낸다.'
  process.stdout.write(JSON.stringify({ decision: 'block', reason }) + '\n')
  return 0
}

module.exports = { workTree, gitDirOf, headTree, safeId, readState, writeState, STATE_DIR }

if (require.main === module) process.exitCode = main()
