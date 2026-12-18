import { createContext, useCallback, useContext, useEffect, useState } from "react"
import type { User } from "../../types"
import { authService } from "../../services/auth.service"
import { setUnauthorizedHandler } from "../../services/api-client"

export interface AuthContextType {
  user: User | null
  token: string | null
  loading: boolean
  login: (token: string, user: User) => void
  logout: () => void
  isAuthenticated: boolean
  hasRole: (role: User["role"]) => boolean
  hasAnyRole: (...roles: User["role"][]) => boolean
}

const AuthContext = createContext<AuthContextType | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const restoreSession = useCallback(async () => {
    const storedToken = sessionStorage.getItem("bank_access_token")
    if (!storedToken) {
      setLoading(false)
      return
    }

    setToken(storedToken)
    try {
      const { user: currentUser } = await authService.me()
      setUser(currentUser)
    } catch {
      // Invalid or expired token: clear it and require login.
      sessionStorage.removeItem("bank_access_token")
      setToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Any 401 from a protected request clears the session.
    setUnauthorizedHandler(() => {
      sessionStorage.removeItem("bank_access_token")
      setToken(null)
      setUser(null)
    })

    restoreSession()
  }, [restoreSession])

  const login = useCallback((newToken: string, newUser: User) => {
    sessionStorage.setItem("bank_access_token", newToken)
    setToken(newToken)
    setUser(newUser)
  }, [])

  const logout = useCallback(async () => {
    // Backend logout is idempotent; never let a logout failure block local cleanup.
    try {
      await authService.logout()
    } catch {
      // Ignore: session may already be gone on the server.
    }
    sessionStorage.removeItem("bank_access_token")
    setToken(null)
    setUser(null)
  }, [])

  const isAuthenticated = !!user && !!token
  const hasRole = useCallback(
    (role: User["role"]) => isAuthenticated && user?.role === role,
    [isAuthenticated, user],
  )
  const hasAnyRole = useCallback(
    (...roles: User["role"][]) =>
      isAuthenticated && user != null && roles.includes(user.role),
    [isAuthenticated, user],
  )

  if (loading) {
    return null
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        isAuthenticated,
        hasRole,
        hasAnyRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
