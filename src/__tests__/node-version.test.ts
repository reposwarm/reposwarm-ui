// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const root = path.resolve(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

describe('CI tests on the Node the image ships', () => {
  it('ci.yml node-version is the Dockerfile node major, for every stage', () => {
    const docker = [...read('Dockerfile').matchAll(/^FROM\s+\S*\/node:(\d+)[-.:\s]/gm)].map(m => m[1])
    const ci = [...read('.github/workflows/ci.yml').matchAll(/node-version:\s*['"]?(\d+)/g)].map(m => m[1])
    expect(docker.length).toBeGreaterThan(0)
    expect(ci.length).toBeGreaterThan(0)
    expect(new Set([...docker, ...ci])).toEqual(new Set([docker[0]]))
  })
})
