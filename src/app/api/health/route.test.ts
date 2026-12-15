import { describe, it, expect, vi } from 'vitest'
import { GET } from './route'

describe('/api/health (liveness)', () => {
  it('answers a fixed {"status":"ok"} and calls no backend', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const res = GET()

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('{"status":"ok"}')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
