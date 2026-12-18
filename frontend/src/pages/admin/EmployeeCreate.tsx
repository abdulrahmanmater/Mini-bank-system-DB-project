import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { z } from "zod"
import { ArrowLeft, UserPlus } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Input } from "../../components/ui/Input"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { employeesService } from "../../services/employees.service"
import type { CreateEmployeeRequest, EmployeeRole } from "../../types"

const MAX_PASSWORD_BYTES = 72

const createEmployeeSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(1, "Full name is required")
      .max(100, "Full name must be at most 100 characters"),
    email: z
      .string()
      .trim()
      .email("Enter a valid email address")
      .max(255, "Email is too long"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .refine(
        (value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES,
        "Password must not exceed 72 bytes",
      ),
    phone: z.string().trim().min(1, "Phone is required").max(20, "Phone is too long"),
    role: z.string().refine(
      (value) => value === "EMPLOYEE" || value === "ADMIN",
      "Role must be EMPLOYEE or ADMIN",
    ),
    employee_number: z
      .string()
      .trim()
      .min(1, "Employee number is required")
      .max(30, "Employee number is too long"),
    job_title: z
      .string()
      .trim()
      .min(1, "Job title is required")
      .max(50, "Job title is too long"),
    hire_date: z.string().refine(
      (value) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
        const [year, month, day] = value.split("-").map(Number)
        const date = new Date(Date.UTC(year, month - 1, day))
        return (
          date.getUTCFullYear() === year &&
          date.getUTCMonth() === month - 1 &&
          date.getUTCDate() === day
        )
      },
      "Enter a valid hire date (YYYY-MM-DD)",
    ),
  })
  .strict()

type CreateEmployeeFormData = z.infer<typeof createEmployeeSchema>

export function EmployeeCreate() {
  const navigate = useNavigate()
  const [form, setForm] = useState<CreateEmployeeFormData>({
    full_name: "",
    email: "",
    password: "",
    phone: "",
    role: "EMPLOYEE",
    employee_number: "",
    job_title: "",
    hire_date: "",
  })
  const [errors, setErrors] = useState<Partial<Record<keyof CreateEmployeeFormData, string>>>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleChange = (key: keyof CreateEmployeeFormData, value: string) => {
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

    const parsed = createEmployeeSchema.safeParse(form)
    if (!parsed.success) {
      const fieldErrors: Partial<Record<keyof CreateEmployeeFormData, string>> = {}
      for (const issue of parsed.error.issues) {
        const path = issue.path[0] as keyof CreateEmployeeFormData
        fieldErrors[path] = issue.message
      }
      setErrors(fieldErrors)
      return
    }

    setIsSubmitting(true)
    try {
      const body: CreateEmployeeRequest = {
        full_name: form.full_name,
        email: form.email,
        password: form.password,
        phone: form.phone,
        role: form.role as EmployeeRole,
        employee_number: form.employee_number,
        job_title: form.job_title,
        hire_date: form.hire_date,
      }
      await employeesService.create(body)
      navigate("/admin/employees")
    } catch (error) {
      setIsSubmitting(false)
      if (error instanceof Error && "status" in error) {
        const status = (error as { status: number }).status
        if (status === 409) {
          setApiError(
            "An employee with this email, phone, or employee number already exists.",
          )
        } else if (status === 400) {
          setApiError(
            error.message ||
              "Please correct the highlighted fields and try again.",
          )
        } else {
          setApiError(error.message || "Failed to create employee. Please try again.")
        }
      } else {
        setApiError("Failed to create employee. Please try again.")
      }
      return
    }
    setIsSubmitting(false)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate("/admin/employees")}
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Employees
        </Button>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Create Employee</h2>
          <p className="text-muted-foreground mt-1">
            Create a new employee or administrator account.
          </p>
        </div>
      </div>

      {apiError && (
        <Alert variant="error" title="Unable to create employee">
          {apiError}
        </Alert>
      )}

      <Card className="w-full md:w-[560px]">
        <CardHeader
          title="New Employee Account"
          description={
            <>
              Enter the employee&apos;s details. A password will be set for the
              new account.
            </>
          }
        />
        <CardContent className="space-y-5">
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
              <UserPlus className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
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
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={form.password}
              onChange={(e) => handleChange("password", e.target.value)}
              error={errors.password}
              autoComplete="new-password"
              required
            />
            <Input
              label="Phone number"
              placeholder="0790000000"
              value={form.phone}
              onChange={(e) => handleChange("phone", e.target.value)}
              error={errors.phone}
              autoComplete="tel"
              required
            />
            <div className="flex flex-col gap-1">
              <label htmlFor="role" className="text-xs font-medium text-muted-foreground">
                Role
              </label>
              <select
                id="role"
                value={form.role}
                onChange={(e) =>
                  handleChange("role", e.target.value as EmployeeRole)
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="EMPLOYEE">Employee</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </div>
            <Input
              label="Employee number"
              placeholder="EMP-001"
              value={form.employee_number}
              onChange={(e) => handleChange("employee_number", e.target.value)}
              error={errors.employee_number}
              required
            />
            <Input
              label="Job title"
              placeholder="Bank Teller"
              value={form.job_title}
              onChange={(e) => handleChange("job_title", e.target.value)}
              error={errors.job_title}
              required
            />
            <Input
              label="Hire date"
              type="date"
              value={form.hire_date}
              onChange={(e) => handleChange("hire_date", e.target.value)}
              error={errors.hire_date}
              required
            />
            <Button
              type="submit"
              className="w-full"
              isLoading={isSubmitting}
              disabled={isSubmitting}
            >
              Create Employee
            </Button>
          </form>
        </CardContent>
        <CardFooter className="pt-6">
          <Button
            variant="outline"
            onClick={() => navigate("/admin/employees")}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
