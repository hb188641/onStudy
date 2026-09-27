import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, pendingJobs } from './client'

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('api client', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.stubGlobal('crypto', { randomUUID: () => '12345678-1234-1234-1234-123456789012' })
  })

  it('sends ordinary JSON requests with the same-origin session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ units: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(api('/api/units')).resolves.toEqual({ units: [] })
    expect(fetchMock).toHaveBeenCalledWith('/api/units', expect.objectContaining({ credentials: 'same-origin', method: 'GET' }))
  })

  it('persists and clears an idempotent background job', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ job_id: 'job-1' }, 202))
      .mockResolvedValueOnce(response({ status: 'done', result: { quiz_id: 7 }, http_status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(api('/api/quiz', { method: 'POST', body: { unit_ids: [1] } }, 'tester')).resolves.toEqual({ quiz_id: 7 })
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ 'Idempotency-Key': '12345678-1234-1234-1234-123456789012' })
    expect(pendingJobs('tester')).toEqual([])
  })
})
