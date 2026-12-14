#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const USAGE = [
  '사용: node commit-check.mjs <커밋 메시지 파일>',
  'git commit-msg 훅이 부른다. 예: .git/hooks/commit-msg 에 node scripts/commit-check.mjs "$1" 를 적는다.',
  '스테이징된 변경을 보고 두 가지를 막는다(끝 1).',
  '  1. 검사 장치(guarded)를 시험·지도와 같은 커밋에서 바꾸면서 메시지에 "Guarded-Change: <까닭>" 줄이 없을 때',
  '  2. 제목이 refactorSubject(기본 ^refactor(\\(.+\\))?!?:)에 맞는데 시험을 더하거나 지우거나 import 줄 밖을 고쳤을 때',
  '프로젝트 파일(.verification-setup.json)이 없으면 아무것도 하지 않고 끝 0. 쓰는 칸: guarded·tests·maps·refactorSubject·importLine.',
].join('\n')

const DEFAULT_REFACTOR = '^refactor(\\(.+\\))?!?:'
const DEFAULT_IMPORT = '^\\s*(import\\b|export\\s.*\\sfrom\\b|from\\s+\\S+\\s+import\\b|.*\\brequire\\(|\\}\\s*from\\s)'

function git(root, args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (result.error || result.status !== 0) {
    const line = ((result.stderr || '').split('\n').find((l) => l.trim()) || 'git ' + args[0] + ' 실패').trim()
    throw new Error(line)
  }
  return result.stdout
}

function stringList(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item !== '') : []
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

function underEntry(rel, entry) {
  const clean = entry.replace(/^\.\//, '')
  return clean.endsWith('/') ? rel.startsWith(clean) : rel === clean
}

function parseNameStatus(text) {
  const parts = text.split('\0')
  const entries = []
  for (let i = 0; i < parts.length && parts[i] !== ''; ) {
    const status = parts[i++]
    if (status[0] === 'R' || status[0] === 'C') {
      entries.push({ status: status[0], score: Number(status.slice(1)) || 0, from: parts[i], path: parts[i + 1] })
      i += 2
    } else {
      entries.push({ status: status[0], score: 100, from: parts[i], path: parts[i] })
      i += 1
    }
  }
  return entries
}

function parseChangedLines(text) {
  const files = new Map()
  let oldPath = null
  let newPath = null
  let current = null
  let oldLine = 0
  let newLine = 0
  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) {
      current = null
      oldPath = null
      newPath = null
    } else if (current === null && line.startsWith('--- ')) {
      oldPath = line === '--- /dev/null' ? null : line.slice(6)
    } else if (current === null && line.startsWith('+++ ')) {
      newPath = line === '+++ /dev/null' ? null : line.slice(6)
      current = newPath !== null ? newPath : oldPath
      if (current !== null && !files.has(current)) files.set(current, [])
    } else if (current !== null && line.startsWith('@@')) {
      const found = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
      if (found) {
        oldLine = Number(found[1])
        newLine = Number(found[2])
      }
    } else if (current !== null && line.startsWith('+')) {
      files.get(current).push({ line: newLine++, text: line.slice(1) })
    } else if (current !== null && line.startsWith('-')) {
      files.get(current).push({ line: oldLine++, text: line.slice(1) })
    }
  }
  return files
}

function compile(source, fallback) {
  if (typeof source === 'string' && source !== '') {
    try {
      return new RegExp(source)
    } catch {}
  }
  return new RegExp(fallback)
}

function main() {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE + '\n')
    return 0
  }
  if (argv.length !== 1) {
    process.stderr.write(USAGE + '\n')
    return 2
  }
  let root
  try {
    root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim()
  } catch {
    return 0
  }
  const file = join(root, '.verification-setup.json')
  if (!existsSync(file)) return 0
  let config
  try {
    config = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    process.stderr.write('verification-setup: .verification-setup.json 을 읽지 못해 커밋 검사를 건너뛴다 (' + error.message + ')\n')
    return 0
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) return 0
  const message = readFileSync(resolve(argv[0]), 'utf8')
  const messageLines = message.split('\n').filter((l) => !l.startsWith('#'))
  const subject = (messageLines.find((l) => l.trim() !== '') || '').trim()
  const entries = parseNameStatus(git(root, ['-c', 'core.quotepath=false', 'diff', '--cached', '-M', '--name-status', '-z']))
  if (entries.length === 0) return 0

  const maps = typeof config.maps === 'string' && config.maps !== '' ? config.maps : null
  const inMaps = (rel) => maps !== null && underEntry(rel, maps)
  const guarded = stringList(config.guarded)
  const isGuarded = (rel) => !inMaps(rel) && guarded.some((entry) => underEntry(rel, entry))
  const isTest = globMatcher(stringList(config.tests))
  const problems = []

  const touched = (entry) => [entry.path, entry.from]
  const guardedHits = []
  for (const entry of entries) {
    for (const rel of touched(entry)) if (isGuarded(rel) && !guardedHits.includes(rel)) guardedHits.push(rel)
  }
  const verifiedTouched = entries.some((entry) => touched(entry).some((rel) => inMaps(rel) || isTest(rel)))
  if (guardedHits.length > 0 && verifiedTouched && !messageLines.some((l) => /^Guarded-Change:\s*\S/.test(l))) {
    problems.push(
      '검사 장치(' + guardedHits.join(', ') + ')를 시험·지도와 같은 커밋에서 바꿨다. 수를 맞추려는 변경이면 되돌리고, 검사 장치 자체를 고치는 일이면 커밋 메시지에 Guarded-Change: <까닭> 줄을 단다.',
    )
  }

  if (compile(config.refactorSubject, DEFAULT_REFACTOR).test(subject)) {
    const importLine = compile(config.importLine, DEFAULT_IMPORT)
    const found = []
    const editedTests = []
    for (const entry of entries) {
      const testEntry = isTest(entry.path) || (entry.status === 'D' && isTest(entry.from))
      if (!testEntry) continue
      if (entry.status === 'A' || entry.status === 'C') found.push(entry.path + ' (더함)')
      else if (entry.status === 'D') found.push(entry.path + ' (지움)')
      else if (entry.status === 'M' || (entry.status === 'R' && entry.score < 100)) editedTests.push(entry.path)
      else if (entry.status !== 'R') found.push(entry.path + ' (' + entry.status + ')')
    }
    if (editedTests.length > 0) {
      const changed = parseChangedLines(git(root, ['-c', 'core.quotepath=false', 'diff', '--cached', '-M', '-U0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/']))
      for (const rel of editedTests) {
        for (const item of changed.get(rel) || []) {
          if (item.text.trim() !== '' && !importLine.test(item.text)) found.push(rel + ':' + item.line)
        }
      }
    }
    if (found.length > 0) {
      problems.push(found.join('\n') + '\n리팩토링은 테스트를 고치지 않고 그대로 통과해야 한다. 동작이 바뀌었으면 refactor 가 아니다.')
    }
  }

  if (problems.length === 0) return 0
  process.stderr.write(problems.join('\n\n') + '\n')
  return 1
}

process.exitCode = main()
