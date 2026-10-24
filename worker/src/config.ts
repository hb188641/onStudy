// Settings parsed from Worker vars/secrets, mirroring the Flask app's .env handling.

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  JOBS: DurableObjectNamespace
  OPENAI_API_KEY?: string
  OPENAI_BASE_URL?: string
  APP_USERS?: string
  APP_PASSWORD?: string
  SECRET_KEY?: string
  OPENAI_MODEL?: string
  OCR_MODEL?: string
  OPENAI_REASONING_EFFORT?: string
  DAILY_AI_CALL_LIMIT?: string
  USER_DAILY_AI_CALL_LIMIT?: string
  SIGNUP_CODE?: string
  SIGNUP_ENABLED?: string
  MAX_AI_INPUT_BYTES?: string
  MAX_OUTPUT_TOKENS?: string
  OCR_MAX_OUTPUT_TOKENS?: string
  MAX_UPLOAD_BYTES?: string
  OCR_MAX_IMAGES?: string
  DAILY_TOKEN_LIMIT?: string
  USER_DAILY_TOKEN_LIMIT?: string
  APP_TIMEZONE?: string
  COOKIE_SECURE?: string
}

export interface Config {
  users: Map<string, string>
  secretKey: string
  openaiKey: string
  openaiBaseUrl: string
  model: string
  ocrModel: string
  reasoningEffort: string
  dailyLimit: number
  userDailyLimit: number
  signupCode: string
  signupEnabled: boolean
  maxAiInputBytes: number
  maxOutputTokens: number
  ocrMaxOutputTokens: number
  maxUploadBytes: number
  ocrMaxImages: number
  dailyTokenLimit: number
  userDailyTokenLimit: number
  timezone: string
  cookieSecure: boolean
}

export const MAX_CONTENT_CHARS = 300_000

function loadUsers(env: Env): Map<string, string> {
  const users = new Map<string, string>()
  for (let pair of (env.APP_USERS || '').trim().split(',')) {
    pair = pair.trim()
    if (!pair) continue
    const at = pair.indexOf(':')
    if (at < 0) throw new Error('APP_USERS 형식이 올바르지 않습니다. 아이디:비밀번호 형태여야 합니다.')
    const uid = pair.slice(0, at).trim()
    const pw = pair.slice(at + 1).trim()
    if (!uid || !pw) throw new Error('APP_USERS 형식이 올바르지 않습니다.')
    users.set(uid, pw)
  }
  const legacy = (env.APP_PASSWORD || '').trim()
  if (legacy && !users.has('admin')) users.set('admin', legacy)
  if (!users.size) throw new Error('APP_USERS가 비어 있습니다.')
  return users
}

const int = (v: string | undefined, d: number) => (v === undefined || v === '' ? d : parseInt(v, 10))

let cached: { env: Env; config: Config } | null = null

export function config(env: Env): Config {
  if (cached && cached.env === env) return cached.config
  if (!env.SECRET_KEY) throw new Error('SECRET_KEY가 설정되어 있지 않습니다.')
  const model = env.OPENAI_MODEL || 'gpt-5.6-luna'
  const signupCode = (env.SIGNUP_CODE || '').trim()
  const c: Config = {
    users: loadUsers(env),
    secretKey: env.SECRET_KEY,
    openaiKey: env.OPENAI_API_KEY || '',
    openaiBaseUrl: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model,
    ocrModel: env.OCR_MODEL || model,
    reasoningEffort: (env.OPENAI_REASONING_EFFORT ?? 'low').trim(),
    dailyLimit: int(env.DAILY_AI_CALL_LIMIT, 300),
    userDailyLimit: int(env.USER_DAILY_AI_CALL_LIMIT, 50),
    signupCode,
    signupEnabled: env.SIGNUP_ENABLED === '1' || !!signupCode,
    maxAiInputBytes: int(env.MAX_AI_INPUT_BYTES, 120000),
    maxOutputTokens: int(env.MAX_OUTPUT_TOKENS, 6000),
    ocrMaxOutputTokens: int(env.OCR_MAX_OUTPUT_TOKENS, 16000),
    // Lower than the Flask default (80MB): a Worker isolate has 128MB and base64 adds a third.
    maxUploadBytes: int(env.MAX_UPLOAD_BYTES, 30 * 1024 * 1024),
    ocrMaxImages: int(env.OCR_MAX_IMAGES, 20),
    dailyTokenLimit: int(env.DAILY_TOKEN_LIMIT, 2000000),
    userDailyTokenLimit: int(env.USER_DAILY_TOKEN_LIMIT, 300000),
    timezone: env.APP_TIMEZONE || 'Asia/Seoul',
    cookieSecure: env.COOKIE_SECURE !== '0',
  }
  cached = { env, config: c }
  return c
}
