import { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { Link } from "react-router-dom"
import { z } from "zod"
import { Mail, Lock, User, Phone, IdCard, Cake, Home, CheckCircle } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Input } from "../../components/ui/Input"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { useAuth } from "../../hooks/useAuth"
import { authService } from "../../services/auth.service"

const MAX_PASSWORD_BYTES = 72

const registerSchema = z
  .object({
    full_name: z.string().trim().min(1, "Full name is required").max(100, "Full name must be at most 100 characters"),
    email: z.string().trim().email("Enter a valid email address").max(255, "Email is too long"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .refine(
        (value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES,
        "Password must not exceed 72 bytes",
      ),
    phone: z.string().trim().min(1, "Phone is required").max(20, "Phone is too long"),
    national_id: z.string().trim().min(1, "National ID is required").max(20, "National ID is too long"),
    date_of_birth: z.string().refine(
      (value) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
        const [year, month, day] = value.split("-").map(Number)
        const date = new Date(Date.UTC(year, month - 1, day))
        return (
          date.getUTCFullYear() === year &&
          date.getUTCMonth() === month - 1 &&
          date.getUTCDate() === day &&
          value <= new Date().toISOString().slice(0, 10)
        )
      },
      "Enter a valid date of birth (YYYY-MM-DD) that is not in the future",
    ),
    address: z.string().trim().min(1, "Address is required"),
  })
  .strict()

type RegisterFormData = z.infer<typeof registerSchema>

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

export function Register() {
  const navigate = useNavigate()
  const { isAuthenticated, user } = useAuth()
  const [form, setForm] = useState<RegisterFormData>({
    full_name: "",
    email: "",
    password: "",
    phone: "",
    national_id: "",
    date_of_birth: "",
    address: "",
  })

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(rolePath(user.role), { replace: true })
    }
  }, [isAuthenticated, user, navigate])

  const [errors, setErrors] = useState<Partial<Record<keyof RegisterFormData, string>>>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [registered, setRegistered] = useState(false)

  const handleChange = (key: keyof RegisterFormData, value: string) => {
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

    const parsed = registerSchema.safeParse(form)
    if (!parsed.success) {
      const fieldErrors: Partial<Record<keyof RegisterFormData, string>> = {}
      for (const issue of parsed.error.issues) {
        const path = issue.path[0] as keyof RegisterFormData
        fieldErrors[path] = issue.message
      }
      setErrors(fieldErrors)
      return
    }

    setIsSubmitting(true)
    try {
      await authService.registerCustomer(form)
      setRegistered(true)
    } catch (error) {
      setIsSubmitting(false)
      if (error instanceof Error && "status" in error) {
        const status = (error as { status: number }).status
        if (status === 409) {
          setApiError(
            "An account with this email, phone, or national ID already exists.",
          )
        } else if (status === 400) {
          const err = error as {
            status: number
            message: string
            errors?: Array<{ field: string; message: string }>
          }
          if (err.errors?.length) {
            const fieldErrors: Partial<Record<keyof RegisterFormData, string>> = {}
            for (const e of err.errors) {
              const field = e.field.replace(/^body\./, "") as keyof RegisterFormData
              fieldErrors[field] = e.message
            }
            setErrors(fieldErrors)
            setApiError("Please correct the highlighted fields and try again.")
          } else {
            setApiError(error.message || "Please correct the highlighted fields and try again.")
          }
        } else {
          setApiError(error.message || "Registration failed. Please try again.")
        }
      } else {
        setApiError("Unable to connect to the server. Please try again later.")
      }
      return
    }
    setIsSubmitting(false)
  }

  if (registered) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <Card className="w-full md:w-[440px] shadow-lg">
          <CardHeader
            className="text-center"
            title="Account created"
            description="Your customer registration was submitted successfully."
          />
          <CardContent className="text-center space-y-4">
            <div className="flex justify-center mb-2">
              <CheckCircle className="h-10 w-10 text-green-600 mx-auto" />
            </div>
            <Alert variant="info">
              Your account has been created with <strong>pending</strong>
              approval. It will be reviewed by bank staff before you can sign in
              and use banking services.
            </Alert>
            <p className="text-sm text-muted-foreground">
              You will be able to log in once your account is approved.
            </p>
          </CardContent>
          <CardFooter className="pt-6">
            <Button
              onClick={() => navigate("/login")}
              className="w-full"
            >
              Go to sign in
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <Card className="w-full md:w-[480px] shadow-lg">
        <CardHeader
          title="Create an account"
          description={
            <>
              Join Mini Bank as a customer. Your account will await approval
              before you can sign in.
            </>
          }
        />
        <CardContent className="space-y-5">
          {apiError && (
            <Alert variant="error" title="Unable to create account">
              {apiError}
            </Alert>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Full name"
              placeholder="Ali Ahmad"
              value={form.full_name}
              onChange={(e) => handleChange("full_name", e.target.value)}
              error={errors.full_name}
              autoComplete="name"
              required
            >
              <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            </Input>
            <Input
              label="Email address"
              type="email"
              placeholder="name@example.com"
              value={form.email}
              onChange={(e) => handleChange("email", e.target.value)}
              error={errors.email}
              autoComplete="email"
              required
            >
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            </Input>
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={form.password}
              onChange={(e) => handleChange("password", e.target.value)}
              error={errors.password}
              autoComplete="new-password"
              required
            >
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            </Input>
            <Input
              label="Phone number"
              placeholder="0790000000"
              value={form.phone}
              onChange={(e) => handleChange("phone", e.target.value)}
              error={errors.phone}
              autoComplete="tel"
              required
            >
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            </Input>
            <Input
              label="National ID"
              placeholder="NID123456"
              value={form.national_id}
              onChange={(e) => handleChange("national_id", e.target.value)}
              error={errors.national_id}
              required
            >
              <IdCard className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            </Input>
            <Input
              label="Date of birth"
              type="date"
              value={form.date_of_birth}
              onChange={(e) => handleChange("date_of_birth", e.target.value)}
              error={errors.date_of_birth}
              required
            >
              <Cake className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            </Input>
            <Input
              label="Address"
              placeholder="Cairo, Egypt"
              value={form.address}
              onChange={(e) => handleChange("address", e.target.value)}
              error={errors.address}
              autoComplete="address"
              required
            >
              <Home className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            </Input>
            <Button type="submit" className="w-full" isLoading={isSubmitting} disabled={isSubmitting}>
              Create account
            </Button>
          </form>
        </CardContent>
        <CardFooter className="pt-6">
          <p className="text-sm text-center text-muted-foreground">
            Already have an account?{" "}
            <Link
              to="/login"
              className="font-medium text-primary hover:text-primary-dark underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  )
}
