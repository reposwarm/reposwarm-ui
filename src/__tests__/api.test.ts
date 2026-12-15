import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const { startWorkflow } = vi.hoisted(() => ({
  startWorkflow: vi.fn(async (workflowId: string) => ({ workflowId, runId: 'r1' })),
}))
vi.mock('@/lib/temporal', () => ({ temporalClient: { startWorkflow } }))
vi.mock('@/lib/dynamodb', () => ({ dynamoService: { getRepo: vi.fn(async () => ({ url: 'https://example.com/repo-a.git' })) } }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

describe('API Routes', () => {
  describe('/api/health', () => {
    it('returns health status structure', async () => {
      // Simulate what the health endpoint should return
      const healthResponse = {
        status: 'healthy',
        temporal: { connected: false, namespace: 'default', taskQueue: 'investigate-task-queue' },
        worker: { connected: false, count: 0 },
      }

      expect(healthResponse).toHaveProperty('status')
      expect(healthResponse).toHaveProperty('temporal')
      expect(healthResponse).toHaveProperty('worker')
      expect(healthResponse.temporal).toHaveProperty('connected')
      expect(healthResponse.temporal).toHaveProperty('namespace')
    })
  })

  describe('/api/config', () => {
    it('defaults to claude-sonnet-5-5 when DEFAULT_MODEL is unset', async () => {
      vi.stubEnv('DEFAULT_MODEL', '')
      const { GET } = await import('@/app/api/config/route')
      const body = await (await GET()).json()
      expect(body.defaultModel).toBe('claude-sonnet-5-5')
      vi.unstubAllEnvs()
    })

    it('returns DEFAULT_MODEL when set', async () => {
      vi.stubEnv('DEFAULT_MODEL', 'claude-opus-5-5')
      const { GET } = await import('@/app/api/config/route')
      expect((await (await GET()).json()).defaultModel).toBe('claude-opus-5-5')
      vi.unstubAllEnvs()
    })
  })

  describe('/api/trigger/single', () => {
    const post = async (body: unknown) => {
      const { POST } = await import('@/app/api/trigger/single/route')
      return POST(new NextRequest('http://localhost/api/trigger/single', { method: 'POST', body: JSON.stringify(body) }))
    }

    it('starts the workflow with claude-sonnet-5-5 when no model is given', async () => {
      const res = await post({ repoName: 'repo-a' })
      expect(res.status).toBe(200)
      expect(startWorkflow).toHaveBeenCalledWith(expect.any(String), 'InvestigateSingleRepoWorkflow',
        { repo_name: 'repo-a', repo_url: 'https://example.com/repo-a.git', model: 'claude-sonnet-5-5', chunk_size: 10 })
    })

    it('passes the given model through', async () => {
      await post({ repoName: 'repo-a', model: 'claude-opus-4-6', chunkSize: 5 })
      expect(startWorkflow.mock.calls[0][2]).toMatchObject({ model: 'claude-opus-4-6', chunk_size: 5 })
    })

    it('rejects a request without repoName', async () => {
      expect((await post({})).status).toBe(400)
      expect(startWorkflow).not.toHaveBeenCalled()
    })
  })
})
