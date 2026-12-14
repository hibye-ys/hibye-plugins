#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const USAGE = [
  '사용: node map-check.mjs [--repo <폴더>] [--json]',
  '',
  '지도와 코드·테스트를 맞춰 보는 대조 넷만 한다. 규칙을 더하지 않는다.',
  '  1. entrypoints 명령이 낸 이름이 모두 지도에 있다',
  '  2. 지도의 진입점 줄이 모두 entrypoints 에 있다 (등급 "계산" 과 흐름 줄은 뺀다)',
  '  3. 줄마다 그 줄 이름으로 시작하는 테스트 수가 budget[등급] 이하, minTests[등급] 이상이다',
  '  4. 모든 테스트 이름이 지도의 한 줄 이름 + " — " 로 시작한다',
  '',
  '읽는 칸 (저장소 루트의 .verification-setup.json): maps · entrypoints · tests · testNames · budget · minTests',
  '  maps         지도 폴더("/" 로 끝남) 또는 지도 파일 하나',
  '  entrypoints  표준 출력에 JSON 글 배열을 내는 명령. 없으면 1·2 를 건너뛴다',
  '  tests        시험 파일 글롭 배열. 파일에서 test(·it(·describe( 다음 첫 글자 인자를 이름으로 뽑는다',
  '  testNames    [{"name","file"}] JSON 을 내는 명령. 있으면 tests 대신 쓴다',
  '  budget       {"등급": 한 줄의 테스트 수 상한}. 없으면 상한 검사를 건너뛴다',
  '  minTests     {"등급": 하한}',
  '',
  '출력: 문제마다 "<번호>. <설명> (<파일>)" 한 줄, 끝 줄 "대조: 문제 N". --json 은 같은 내용을 JSON 으로 낸다.',
  '끝 코드: 0 문제 없음 · 1 문제 있음(지도를 읽지 못함 포함) · 2 프로젝트 파일 없음이나 인자 오류',
].join('\n')

function fail(message) {
  process.stderr.write(message + '\n')
  process.exit(2)
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), json: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(USAGE + '\n')
      process.exit(0)
    } else if (arg === '--repo') {
      if (i + 1 >= argv.length) fail('--repo 값이 없다\n' + USAGE)
      opts.repo = resolve(argv[++i])
    } else if (arg === '--json') opts.json = true
    else fail('알 수 없는 인자 ' + arg + '\n' + USAGE)
  }
  return opts
}

function shell(root, command) {
  const run = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (run.error || run.status !== 0) {
    const line = ((run.stderr || '').split('\n').find((l) => l.trim()) || '끝 코드 ' + run.status).trim()
    throw new Error(line)
  }
  return run.stdout
}

function loadProject(repo) {
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: repo, encoding: 'utf8' })
  if (top.error || top.status !== 0 || !top.stdout.trim()) fail('저장소를 찾지 못했다: ' + repo)
  const root = top.stdout.trim()
  const file = join(root, '.verification-setup.json')
  if (!existsSync(file)) fail('프로젝트 파일 없음')
  try {
    const config = JSON.parse(readFileSync(file, 'utf8'))
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('JSON 객체가 아니다')
    return { root, config }
  } catch (e) {
    fail('프로젝트 파일을 읽지 못했다: ' + e.message)
  }
}

function globToRegex(glob) {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          re += '(?:.*/)?'
          i += 2
        } else {
          re += '.*'
          i += 1
        }
      } else re += '[^/]*'
    } else if (c === '?') re += '[^/]'
    else re += c.replace(/[.+^(){}|[\]\\$]/g, '\\$&')
  }
  return new RegExp('^' + re + '$')
}

function matchGlob(globs, file) {
  return globs.some((g) => {
    const re = globToRegex(g.replace(/^\.\//, ''))
    return re.test(file) || (!g.includes('/') && re.test(file.split('/').pop()))
  })
}

export function parseMapText(file, text) {
  const names = (cell) => [...(cell ?? '').matchAll(/\x60([^\x60]+)\x60/g)].map((m) => m[1])
  const split = (line) => {
    const t = line.trim()
    return t.slice(1, t.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim())
  }
  const isSeparator = (cells) => cells.every((c) => /^:?-+:?$/.test(c))
  const stem = file.replace(/^.*\//, '').replace(/\.[^.]*$/, '')
  const out = { file, tables: 0, malformed: 0, lines: [] }
  const rows = text.split('\n')
  let i = 0
  while (i < rows.length) {
    if (!rows[i].trimStart().startsWith('|')) {
      i++
      continue
    }
    const block = []
    while (i < rows.length && rows[i].trimStart().startsWith('|')) block.push(split(rows[i++]))
    if (block.length < 2 || !isSeparator(block[1])) {
      out.malformed++
      continue
    }
    const header = block[0]
    const kind = header[0] === '진입점' ? 'entry' : header[0] === '흐름' ? 'flow' : null
    if (!kind) continue
    out.tables++
    const col = (row, name) => {
      const at = header.indexOf(name)
      return at < 0 ? '' : row[at] ?? ''
    }
    const plain = new Set(['흐름', '지키는 동작', '테스트', '영역'])
    for (const row of block.slice(2)) {
      const name = names(row[0])[0]
      if (!name) continue
      const areaCell = col(row, '영역')
      out.lines.push({
        name,
        kind,
        tier: kind === 'flow' ? '연결' : col(row, '등급'),
        area: names(areaCell)[0] ?? (areaCell || stem),
        refs: kind === 'flow' ? header.flatMap((h, at) => (plain.has(h) || at === 0 ? [] : names(row[at]))) : [],
        tests: names(col(row, '테스트')),
        text: row.join('|'),
        file,
      })
    }
  }
  return out
}

function listMapFiles(root, maps) {
  const target = join(root, maps)
  if (!existsSync(target)) return []
  if (!maps.endsWith('/')) return [maps]
  const found = []
  const walk = (dir) => {
    for (const name of readdirSync(join(root, dir)).sort()) {
      const rel = dir + name
      if (statSync(join(root, rel)).isDirectory()) walk(rel + '/')
      else if (name.endsWith('.md')) found.push(rel)
    }
  }
  walk(maps)
  return found
}

function listTestFiles(root, globs) {
  const run = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (run.status !== 0) throw new Error('git ls-files 실패')
  return [...new Set(run.stdout.split('\0').filter(Boolean))].filter((f) => matchGlob(globs, f) && existsSync(join(root, f))).sort()
}

const TEST_CALL = /\b(?:test|it|describe)\s*\(\s*(['"\x60])((?:\\.|(?!\1)[^\\])*)\1/g

function extractTests(root, files) {
  const tests = []
  for (const file of files) {
    const src = readFileSync(join(root, file), 'utf8')
    for (const m of src.matchAll(TEST_CALL)) tests.push({ name: m[2], file })
  }
  return tests
}

function readTests(root, config) {
  if (typeof config.testNames === 'string' && config.testNames.trim()) {
    const data = JSON.parse(shell(root, config.testNames))
    if (!Array.isArray(data) || !data.every((t) => t && typeof t.name === 'string')) throw new Error('testNames 출력이 {"name","file"} 배열이 아니다')
    return data.map((t) => ({ name: t.name, file: typeof t.file === 'string' ? t.file : 'testNames' }))
  }
  if (Array.isArray(config.tests) && config.tests.length) return extractTests(root, listTestFiles(root, config.tests))
  return null
}

function readEntrypoints(root, config) {
  const data = JSON.parse(shell(root, config.entrypoints))
  if (!Array.isArray(data) || !data.every((n) => typeof n === 'string')) throw new Error('entrypoints 출력이 JSON 글 배열이 아니다')
  return data
}

export function check(root, config) {
  const problems = []
  const skipped = []
  const add = (num, message, file) => problems.push({ num, message, file })

  const maps = typeof config.maps === 'string' ? config.maps : ''
  if (!maps) {
    add('0', '지도를 읽지 못했다: maps 칸이 없다', '.verification-setup.json')
    return { problems, skipped }
  }
  const files = listMapFiles(root, maps)
  if (files.length === 0) {
    add('0', '지도를 읽지 못했다: 지도 파일이 없다', maps)
    return { problems, skipped }
  }
  const lines = []
  let unreadable = false
  for (const file of files) {
    const parsed = parseMapText(file, readFileSync(join(root, file), 'utf8'))
    if (parsed.malformed > 0) {
      add('0', '지도를 읽지 못했다: 머리 줄 없는 표 ' + parsed.malformed + '개', file)
      unreadable = true
    }
    lines.push(...parsed.lines)
  }
  if (!unreadable && lines.length === 0) {
    add('0', '지도를 읽지 못했다: 진입점·흐름 표가 없다', maps)
    unreadable = true
  }
  if (unreadable) return { problems, skipped }

  const lineNames = new Set(lines.map((l) => l.name))

  if (typeof config.entrypoints === 'string' && config.entrypoints.trim()) {
    try {
      const extracted = readEntrypoints(root, config)
      for (const name of extracted) if (!lineNames.has(name)) add('1', '코드의 진입점이 지도에 없다: ' + name, '진입점 명령')
      const have = new Set(extracted)
      for (const l of lines) {
        if (l.kind !== 'entry' || l.tier === '계산') continue
        if (!have.has(l.name)) add('2', '지도의 진입점이 코드에 없다: ' + l.name, l.file)
      }
    } catch (e) {
      add('0', '진입점 명령을 읽지 못했다: ' + e.message, '진입점 명령')
    }
  } else {
    skipped.push('1', '2')
  }

  let tests = null
  try {
    tests = readTests(root, config)
  } catch (e) {
    add('0', '시험 이름을 읽지 못했다: ' + e.message, 'tests')
  }
  if (tests === null) {
    if (!problems.some((p) => p.num === '0')) skipped.push('3', '4')
    return { problems, skipped }
  }

  const budget = config.budget && typeof config.budget === 'object' ? config.budget : null
  const minTests = config.minTests && typeof config.minTests === 'object' ? config.minTests : null
  if (!budget && !minTests) skipped.push('3')
  else {
    for (const l of lines) {
      const mine = tests.filter((t) => t.name.startsWith(l.name + ' — ')).length
      if (budget) {
        const max = budget[l.tier]
        if (typeof max !== 'number') add('3', '모르는 등급: ' + (l.tier || '(빈 칸)') + ' (' + l.name + ')', l.file)
        else if (mine > max) add('3', '예산 넘침: ' + l.name + ' 테스트 ' + mine + '개 > ' + max + '개', l.file)
      }
      const min = minTests ? minTests[l.tier] : undefined
      if (typeof min === 'number' && mine < min) add('3', '테스트가 모자란다: ' + l.name + ' (' + l.tier + ') ' + mine + '개 < ' + min + '개', l.file)
    }
  }

  for (const t of tests) {
    if (!lines.some((l) => t.name.startsWith(l.name + ' — '))) add('4', '지도에 없는 테스트: ' + t.name, t.file)
  }
  return { problems, skipped }
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const { root, config } = loadProject(opts.repo)
  const { problems, skipped } = check(root, config)
  const note = skipped.length ? skipped.join('·') + ' 건너뜀' : ''
  if (opts.json) {
    process.stdout.write(JSON.stringify({ count: problems.length, problems, skipped }, null, 2) + '\n')
  } else {
    const out = []
    if (skipped.includes('1')) out.push('진입점 명령 없음 — 1·2 건너뜀')
    if (skipped.includes('3') && skipped.includes('4')) out.push('시험 목록 없음(tests·testNames 칸 없음) — 3·4 건너뜀')
    else if (skipped.includes('3')) out.push('budget·minTests 칸 없음 — 3 건너뜀')
    for (const p of problems) out.push(p.num + '. ' + p.message + ' (' + p.file + ')')
    out.push('대조: 문제 ' + problems.length + (note ? ' · ' + note + ' — 통과로 치지 않는다' : ''))
    process.stdout.write(out.join('\n') + '\n')
  }
  process.exit(problems.length ? 1 : 0)
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main()
