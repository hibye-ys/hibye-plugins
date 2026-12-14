#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const USAGE = '사용: node overflow.mjs [--repo <폴더>] [--commits <N>] [--range <A>..<B>] [--top <K>] [--json]'

function fail(message) {
  process.stderr.write(message + '\n')
  process.exit(2)
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), commits: 50, top: 10, range: null, json: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      if (i + 1 >= argv.length) fail(arg + ' 값이 없다. ' + USAGE)
      return argv[++i]
    }
    if (arg === '--repo') opts.repo = resolve(value())
    else if (arg === '--commits') opts.commits = Number(value())
    else if (arg === '--top') opts.top = Number(value())
    else if (arg === '--range') opts.range = value()
    else if (arg === '--json') opts.json = true
    else fail('알 수 없는 인자 ' + arg + '. ' + USAGE)
  }
  if (!Number.isInteger(opts.commits) || opts.commits < 1) fail('--commits 는 1 이상의 정수여야 한다')
  if (!Number.isInteger(opts.top) || opts.top < 1) fail('--top 은 1 이상의 정수여야 한다')
  return opts
}

function git(root, args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (result.status !== 0) {
    const line = (result.stderr || '').split('\n').find((l) => l.trim()) || 'git ' + args[0] + ' 실패'
    throw new Error(line.trim())
  }
  return result.stdout
}

function firstLine(text) {
  return (text || '').split('\n').find((l) => l.trim())?.trim() || ''
}

function parsePick(stdout) {
  let data
  try {
    data = JSON.parse(stdout)
  } catch {
    throw new Error('고르기 출력이 JSON 이 아니다')
  }
  const units = Array.isArray(data) ? data : data && typeof data === 'object' ? data.units : undefined
  if (!Array.isArray(units) || !units.every((u) => typeof u === 'string')) throw new Error('고르기 출력에 단위 이름 배열이 없다')
  const reason = !Array.isArray(data) && typeof data.reason === 'string' ? data.reason : ''
  return { units, reason }
}

function median(sorted) {
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function round(n) {
  return Math.round(n * 100) / 100
}

function main() {
  const opts = parseArgs(process.argv.slice(2))

  let root
  try {
    root = git(opts.repo, ['rev-parse', '--show-toplevel']).trim()
  } catch (e) {
    fail('저장소를 찾지 못했다: ' + e.message)
  }

  let selectRange
  try {
    selectRange = JSON.parse(readFileSync(join(root, '.verification-setup.json'), 'utf8')).selectRange
  } catch (e) {
    fail('.verification-setup.json 을 읽지 못했다: ' + e.message)
  }
  if (typeof selectRange !== 'string' || !selectRange.trim()) fail('.verification-setup.json 에 selectRange 가 없다')

  let lines
  try {
    const args = opts.range
      ? ['rev-list', '--first-parent', '--parents', opts.range]
      : ['rev-list', '--first-parent', '--parents', '-n', String(opts.commits), 'HEAD']
    lines = git(root, args).split('\n').filter(Boolean)
  } catch (e) {
    fail('커밋 목록을 읽지 못했다: ' + e.message)
  }

  const rows = []
  const errors = []
  let skipped = 0
  for (const line of lines) {
    const [commit, base] = line.split(' ')
    if (!base) {
      skipped++
      continue
    }
    const short = commit.slice(0, 7)
    try {
      const command = selectRange.split('{base}').join(base).split('{head}').join(commit)
      const run = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
      if (run.status !== 0) throw new Error(firstLine(run.stderr) || '고르기 명령이 끝 ' + run.status + ' 로 끝났다')
      const { units, reason } = parsePick(run.stdout)
      const files = git(root, ['diff', '--name-only', '-z', base, commit]).split('\0').filter(Boolean)
      rows.push({ commit: short, count: units.length, units, reason, files })
    } catch (e) {
      errors.push({ commit: short, message: e.message })
    }
  }

  const counts = rows.map((r) => r.count).sort((a, b) => a - b)
  const names = new Set(rows.flatMap((r) => r.units))
  const byFile = new Map()
  for (const row of rows) {
    for (const file of row.files) {
      const entry = byFile.get(file) || { file, commits: 0, total: 0 }
      entry.commits++
      entry.total += row.count
      byFile.set(file, entry)
    }
  }

  const report = {
    counted: rows.length,
    errors: errors.length,
    skipped,
    picked: counts.length ? { min: counts[0], median: median(counts), max: counts[counts.length - 1] } : null,
    unitNames: names.size,
    widened: rows.filter((r) => r.reason.trim() !== '').length,
    topCommits: rows
      .map((r, i) => ({ r, i }))
      .sort((a, b) => b.r.count - a.r.count || a.i - b.i)
      .slice(0, opts.top)
      .map(({ r }) => ({ commit: r.commit, count: r.count, reason: r.reason, files: r.files.slice(0, 5) })),
    topFiles: [...byFile.values()]
      .map((e) => ({ file: e.file, commits: e.commits, mean: round(e.total / e.commits) }))
      .sort((a, b) => b.mean - a.mean || b.commits - a.commits || a.file.localeCompare(b.file))
      .slice(0, opts.top),
    errorLines: errors,
  }

  process.stdout.write(opts.json ? JSON.stringify(report, null, 2) + '\n' : render(report))
  process.exit(errors.length === 0 ? 0 : rows.length === 0 ? 2 : 1)
}

function render(r) {
  const out = []
  out.push('센 커밋 ' + r.counted + ' · 오류 ' + r.errors + (r.skipped ? ' · 건너뜀(부모 없음) ' + r.skipped : ''))
  if (r.picked) out.push('고른 단위 수 최소 ' + r.picked.min + ' · 중앙값 ' + r.picked.median + ' · 최대 ' + r.picked.max)
  out.push('본 단위 이름 ' + r.unitNames + ' · 넓힌 커밋 ' + r.widened)
  if (r.topCommits.length) {
    out.push('', '고른 수가 가장 많은 커밋')
    for (const c of r.topCommits) {
      out.push('  ' + c.commit + '  ' + c.count + '  ' + (c.reason || '-') + '  ' + (c.files.join(', ') || '-'))
    }
  }
  if (r.topFiles.length) {
    out.push('', '파일별 (커밋 수 · 평균 고른 수)')
    for (const f of r.topFiles) out.push('  ' + f.file + '  ' + f.commits + '  ' + f.mean)
  }
  if (r.errorLines.length) {
    out.push('', '오류')
    for (const e of r.errorLines) out.push('  ' + e.commit + '  ' + e.message)
  }
  return out.join('\n') + '\n'
}

main()
