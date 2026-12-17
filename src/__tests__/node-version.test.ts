// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const root = path.resolve(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

/**
 * The Node major of every stage in a Dockerfile. Reads `FROM [--flag] <image>
 * [AS <name>]` with the image as `node:N…`, `<registry path>/node:N…`, an
 * earlier stage's name, or `$VAR`/`${VAR}` from an ARG default. Throws when it
 * cannot tell a stage's Node version, so a form it does not read fails.
 */
function dockerNodeMajors(dockerfile: string): string[] {
  const args = new Map<string, string>()
  const stages = new Map<string, string>()
  const majors: string[] = []
  const lines = dockerfile.replace(/\\\r?\n/g, ' ').split(/\r?\n/)
  for (const raw of lines) {
    const line = raw.trim()
    const arg = /^ARG\s+([A-Za-z_][A-Za-z0-9_]*)(?:=(.*))?$/i.exec(line)
    if (arg) {
      const value = (arg[2] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2')
      if (value) args.set(arg[1], value)
      continue
    }
    const from = /^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?\s*$/i.exec(line)
    if (!from) {
      if (/^FROM\b/i.test(line)) throw new Error(`cannot read FROM line: ${line}`)
      continue
    }
    const image = from[1].replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_m, a, b) => {
      const value = args.get(a ?? b)
      if (value === undefined) throw new Error(`FROM uses ${a ?? b} with no ARG default: ${line}`)
      return value
    })
    const major = stages.get(image.toLowerCase()) ?? /(?:^|\/)node:(\d+)(?:[-.@]|$)/.exec(image)?.[1]
    if (!major) throw new Error(`cannot tell the Node version of stage: ${line}`)
    majors.push(major)
    if (from[2]) stages.set(from[2].toLowerCase(), major)
  }
  if (majors.length === 0) throw new Error('no FROM line')
  return majors
}

/** Every node-version in a workflow; throws when there is none. */
function ciNodeMajors(workflow: string): string[] {
  const majors = [...workflow.matchAll(/node-version:\s*\[?([^\n\]]*)/g)]
    .flatMap(m => m[1].split(','))
    .map(v => /^\s*['"]?(\d+)/.exec(v)?.[1] ?? 'unreadable')
  if (majors.length === 0) throw new Error('no node-version')
  return majors
}

function sameNode(dockerfile: string, workflow: string): boolean {
  return new Set([...dockerNodeMajors(dockerfile), ...ciNodeMajors(workflow)]).size === 1
}

const CI24 = "      - uses: actions/setup-node@x\n        with:\n          node-version: '24'\n"

describe('CI tests on the Node the image ships', () => {
  it('ci.yml node-version is the Dockerfile node major, for every stage', () => {
    expect(sameNode(read('Dockerfile'), read('.github/workflows/ci.yml'))).toBe(true)
  })

  // A stage on 22 with CI on 24, in each FROM form: each must be seen.
  it.each([
    ['registry path', 'FROM public.ecr.aws/docker/library/node:24-alpine AS builder\nFROM public.ecr.aws/docker/library/node:22-alpine AS runner\n'],
    ['plain node:N', 'FROM node:24-alpine AS builder\nFROM node:22-alpine AS runner\n'],
    ['plain, no tag suffix', 'FROM node:24 AS builder\nFROM node:22\n'],
    ['with --platform', 'FROM node:24-alpine AS builder\nFROM --platform=$BUILDPLATFORM node:22-alpine AS runner\n'.replace('$BUILDPLATFORM', 'linux/amd64')],
    ['ARG default, ${VAR}', 'ARG RUNNER=node:22-alpine\nFROM node:24-alpine AS builder\nFROM ${RUNNER} AS runner\n'],
    ['ARG default, $VAR', 'ARG RUNNER=public.ecr.aws/docker/library/node:22-alpine\nFROM node:24-alpine AS builder\nFROM $RUNNER AS runner\n'],
    ['ARG with only the version', 'ARG NODE=22\nFROM node:24-alpine AS builder\nFROM node:${NODE}-alpine AS runner\n'],
    ['ARG in quotes', 'ARG RUNNER="node:22-alpine"\nFROM node:24-alpine AS builder\nFROM ${RUNNER} AS runner\n'],
    ['digest pin', 'FROM node:24-alpine AS builder\nFROM node:22@sha256:abc AS runner\n'],
    ['lower-case from', 'from node:24-alpine as builder\nfrom node:22-alpine as runner\n'],
    ['line continuation', 'FROM node:24-alpine AS builder\nFROM \\\n  node:22-alpine AS runner\n'],
  ])('a 22 stage is caught: %s', (_label, dockerfile) => {
    expect(dockerNodeMajors(dockerfile)).toContain('22')
    expect(sameNode(dockerfile, CI24)).toBe(false)
  })

  it('a stage built FROM an earlier stage takes that stage\'s version', () => {
    expect(dockerNodeMajors('FROM node:22-alpine AS base\nFROM base AS runner\n')).toEqual(['22', '22'])
    expect(sameNode('FROM node:24-alpine AS base\nFROM base AS runner\n', CI24)).toBe(true)
  })

  it.each([
    ['not a node image', 'FROM node:24-alpine AS builder\nFROM alpine:3.20 AS runner\n'],
    ['ARG with no default', 'ARG RUNNER\nFROM node:24-alpine AS builder\nFROM ${RUNNER} AS runner\n'],
    ['ARG never set', 'FROM node:24-alpine AS builder\nFROM ${RUNNER} AS runner\n'],
    ['node with no version', 'FROM node:lts-alpine\n'],
    ['node with no tag', 'FROM node\n'],
    ['no FROM at all', 'RUN true\n'],
    ['a FROM line it cannot read', 'FROM node:24-alpine AS builder\nFROM\n'],
    ['a FROM line with extra words', 'FROM node:24-alpine AS builder\nFROM node:22-alpine AS runner extra\n'],
  ])('a stage whose Node version cannot be told fails: %s', (_label, dockerfile) => {
    expect(() => dockerNodeMajors(dockerfile)).toThrow()
  })

  it('CI on 22, or on 24 and 22, against a 24 image fails', () => {
    const docker = 'FROM node:24-alpine\n'
    expect(sameNode(docker, CI24.replace("'24'", "'22'"))).toBe(false)
    expect(sameNode(docker, "node-version: ['24', '22']\n")).toBe(false)
    expect(sameNode(docker, 'node-version: lts/*\n')).toBe(false)
    expect(() => ciNodeMajors('steps: []\n')).toThrow()
  })
})
