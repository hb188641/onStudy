import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { PropsWithChildren } from 'react'
import { api } from '../api/client'
import type { Me } from '../types'

interface AuthValue {
  me: Me | null
  loading: boolean
  error: string
  refresh: () => Promise<Me>
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: PropsWithChildren) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setError('')
    try {
      const current = await api<Me>('/api/me')
      setMe(current)
      return current
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '계정 정보를 확인하지 못했습니다.')
      throw reason
    }
  }, [])

  useEffect(() => {
    refresh()
      .catch(() => setMe({ authenticated: false }))
      .finally(() => setLoading(false))
  }, [refresh])

  useEffect(() => {
    const expire = () => setMe({ authenticated: false })
    window.addEventListener('onstudy:unauthorized', expire)
    return () => window.removeEventListener('onstudy:unauthorized', expire)
  }, [])

  const value = useMemo<AuthValue>(() => ({
    me,
    loading,
    error,
    refresh,
    login: async (username, password) => {
      await api('/api/login', { method: 'POST', body: { username, password } })
      await refresh()
    },
    logout: async () => {
      await api('/api/logout', { method: 'POST' })
      {
        const prefix = `onstudy-draft:${me?.user || ''}:`
        try {
          Object.keys(sessionStorage)
            .filter((key) => key.startsWith(prefix))
            .forEach((key) => sessionStorage.removeItem(key))
        } catch { /* storage may be unavailable */ }
        setMe({ authenticated: false })
      }
    },
  }), [loading, error, me, refresh])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider 안에서 사용해야 합니다.')
  return value
}
