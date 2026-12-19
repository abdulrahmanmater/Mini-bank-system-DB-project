import { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { Link } from "react-router-dom"
import { z } from "zod"
import { ArrowRight } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Input } from "../../components/ui/Input"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { useAuth } from "../../hooks/useAuth"
import { authService } from "../../services/auth.service"

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
})

type LoginFormData = z.infer<typeof loginSchema>

function rolePath(role: string) {
  switch (role) {
    case "CUSTOMER":
      return "/customer/dashboard"
    case "EMPLOYEE":
      return "/employee/dashboard"
    case "ADMIN":
      return "/admin/dashboard"
    default:
      return "/login"
  }
}

export function Login() {
  const navigate = useNavigate()
  const { login, isAuthenticated, user } = useAuth()
  const [form, setForm] = useState<LoginFormData>({ email: "", password: "" })

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(rolePath(user.role), { replace: true })
    }
  }, [isAuthenticated, user, navigate])

  const [errors, setErrors] = useState<Partial<Record<keyof LoginFormData, string>>>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isAuthenticated) {
    return null
  }

  const handleChange = (
    key: keyof LoginFormData,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setApiError(null)

    const parsed = loginSchema.safeParse(form)
    if (!parsed.success) {
      const fieldErrors: Partial<Record<keyof LoginFormData, string>> = {}
      for (const issue of parsed.error.issues) {
        const path = issue.path[0] as keyof LoginFormData
        fieldErrors[path] = issue.message
      }
      setErrors(fieldErrors)
      return
    }

    setIsSubmitting(true)
    try {
      const response = await authService.login(form)
      login(response.data.access_token, response.data.user)

      switch (response.data.user.role) {
        case "CUSTOMER":
          navigate("/customer/dashboard")
          break
        case "EMPLOYEE":
          navigate("/employee/dashboard")
          break
        case "ADMIN":
          navigate("/admin/dashboard")
          break
      }
    } catch (error) {
      setIsSubmitting(false)
      if (error instanceof Error && "status" in error) {
        const status = (error as { status: number }).status
        if (status === 403) {
          setApiError(
            "Your account is suspended. Please contact bank support.",
          )
        } else if (status === 401) {
          setApiError("Invalid email or password. Please try again.")
        } else {
          setApiError(error.message || "Login failed. Please try again.")
        }
      } else {
        setApiError("Login failed. Please try again.")
      }
      return
    }
    setIsSubmitting(false)
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <Card className="w-full md:w-[440px] shadow-lg">
        <CardHeader
          title="Welcome back"
          description="Sign in to your Mini Bank account"
        />
        <CardContent className="space-y-5">
          {apiError && (
            <Alert variant="error" title="Unable to sign in">
              {apiError}
            </Alert>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email address"
              type="email"
              placeholder="name@example.com"
              value={form.email}
              onChange={(e) => handleChange("email", e.target.value)}
              error={errors.email}
              autoComplete="email"
              required
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={form.password}
              onChange={(e) => handleChange("password", e.target.value)}
              error={errors.password}
              autoComplete="current-password"
              required
            />
            <Button
              type="submit"
              className="w-full"
              isLoading={isSubmitting}
              disabled={isSubmitting}
            >
              <ArrowRight className="h-4 w-4 ml-2" />
              Sign in
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex flex-col gap-3 pt-6">
          <p className="text-sm text-center text-muted-foreground">
            New to Mini Bank?{" "}
            <Link
              to="/register"
              className="font-medium text-primary hover:text-primary-dark underline underline-offset-4"
            >
              Create an account
            </Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  )
}
