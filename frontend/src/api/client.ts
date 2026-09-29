import type { JobResponse } from '../types'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

interface PendingJob {
  id?: string
  key: string
  path: string
  body: unknown
}

const backgroundPaths = [/^\/api\/quiz$/, /^\/api\/mini-guide$/, /^\/api\/units\/\d+\/guide$/]

function isBackground(path: string, method: string) {
  return method === 'POST' && backgroundPaths.some((pattern) => pattern.test(path))
}

function jobStorageKey(user = '') {
  return `onstudy-jobs:${user}`
}

function loadJobs(user: string): Record<string, PendingJob> {
  try {
    return JSON.parse(sessionStorage.getItem(jobStorageKey(user)) || '{}') as Record<string, PendingJob>
  } catch {
    return {}
  }
}

function saveJobs(user: string, jobs: Record<string, PendingJob>) {
  try {
    sessionStorage.setItem(jobStorageKey(user), JSON.stringify(jobs))
  } catch {
    // Storage can be unavailable in private/locked-down browser contexts.
    // The request can still continue with an in-memory idempotency key.
  }
}

async function readJson<T>(path: string, init: RequestInit): Promise<{ data: T; status: number }> {
  let response: Response
  try {
    response = await fetch(path, { credentials: 'same-origin', ...init })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('연결이 끊겼습니다. 잠시 후 다시 시도해 주세요.', 0)
  }

  const data = (await response.json().catch(() => null)) as T | { error?: string } | null
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? data.error : null
    if (response.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event('onstudy:unauthorized'))
    throw new ApiError(message || `요청에 실패했습니다 (${response.status})`, response.status)
  }
  if (data === null) throw new ApiError('서버 응답을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.', 502)
  return { data: data as T, status: response.status }
}

const wait = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds))

export async function api<T>(path: string, options: RequestOptions = {}, user = ''): Promise<T> {
  const method = options.method || 'GET'
  const headers: Record<string, string> = {}
  const init: RequestInit = { method, headers, signal: options.signal }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(options.body)
  }

  if (!isBackground(path, method)) return (await readJson<T>(path, init)).data

  const signature = `${path}${init.body || ''}`
  const jobs = loadJobs(user)
  const pending = jobs[signature] || {
    key: crypto.randomUUID(),
    path,
    body: options.body,
  }
  jobs[signature] = pending
  saveJobs(user, jobs)
  headers['Idempotency-Key'] = pending.key

  const forget = () => {
    const current = loadJobs(user)
    delete current[signature]
    saveJobs(user, current)
  }

  const deadline = Date.now() + 10 * 60 * 1000
  try {
    if (!pending.id) {
      const response = await readJson<T | { job_id: string }>(path, init)
      if (response.status !== 202) {
        forget()
        return response.data as T
      }
      pending.id = (response.data as { job_id: string }).job_id
      jobs[signature] = pending
      saveJobs(user, jobs)
    }

    for (;;) {
      options.signal?.throwIfAborted()
      if (Date.now() > deadline) throw new ApiError('작업이 오래 걸리고 있습니다. 홈의 진행 중인 작업에서 다시 확인해 주세요.', 0)
      const job = (await readJson<JobResponse<T>>(`/api/jobs/${pending.id}`, { signal: options.signal })).data
      if (job.status === 'done') {
        forget()
        if ((job.http_status || 500) >= 400) {
          const result = job.result as { error?: string } | null
          throw new ApiError(result?.error || '작업에 실패했습니다.', job.http_status || 500)
        }
        return job.result as T
      }
      await wait(1500)
    }
  } catch (error) {
    if (error instanceof ApiError && error.status > 0 && error.status < 500) forget()
    throw error
  }
}

export function pendingJobs(user: string) {
  return Object.values(loadJobs(user))
}
