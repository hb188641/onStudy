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

  it('continues a background request when session storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('blocked') })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ job_id: 'job-2' }, 202))
      .mockResolvedValueOnce(response({ status: 'done', result: { quiz_id: 8 }, http_status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(api('/api/quiz', { method: 'POST', body: { unit_ids: [1] } }, 'tester')).resolves.toEqual({ quiz_id: 8 })
  })
})

it('rejects a successful response containing invalid JSON', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>proxy error</html>')))
  await expect(api('/api/units')).rejects.toThrow('서버 응답을 읽지 못했습니다')
})

it('preserves the job for retry after a polling network failure', async () => {
  sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(response({ job_id: 'recoverable-job' }, 202))
    .mockRejectedValueOnce(new TypeError('offline')))
  await expect(api('/api/quiz', { method: 'POST', body: { unit_ids: [3] } }, 'recovery')).rejects.toThrow('연결이 끊겼습니다')
  expect(pendingJobs('recovery')[0].id).toBe('recoverable-job')
  const retryFetch = vi.fn().mockResolvedValue(response({ status: 'done', result: { quiz_id: 9 }, http_status: 200 }))
  vi.stubGlobal('fetch', retryFetch)
  await expect(api('/api/quiz', { method: 'POST', body: { unit_ids: [3] } }, 'recovery')).resolves.toEqual({ quiz_id: 9 })
  expect(retryFetch).toHaveBeenCalledTimes(1)
  expect(retryFetch.mock.calls[0][0]).toBe('/api/jobs/recoverable-job')
})

it('stops polling an aborted request while retaining its recoverable job', async () => {
  sessionStorage.clear()
  const controller = new AbortController()
  const fetchMock = vi.fn().mockImplementation(async () => {
    controller.abort()
    return response({ job_id: 'cancelled-job' }, 202)
  })
  vi.stubGlobal('fetch', fetchMock)
  await expect(api('/api/quiz', { method: 'POST', body: {}, signal: controller.signal }, 'cancel')).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(pendingJobs('cancel')[0].id).toBe('cancelled-job')
})
