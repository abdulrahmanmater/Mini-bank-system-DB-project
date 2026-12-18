import { useCallback, useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, ShieldAlert } from "lucide-react"
import { z } from "zod"
import { Button } from "../../components/ui/Button"
import { Input } from "../../components/ui/Input"
import { Card, CardContent, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { employeesService } from "../../services/employees.service"
import { useAuth } from "../../hooks/useAuth"
import type {
  EmployeeDetails,
  EmployeeUserStatus,
  UpdateEmployeeStatusRequest,
} from "../../types"

const hireDateSchema = z.string().refine(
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
)

const profileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .max(100, "Full name must be at most 100 characters")
    .optional(),
  phone: z
    .string()
    .trim()
    .min(1, "Phone is required")
    .max(20, "Phone is too long")
    .optional(),
  job_title: z
    .string()
    .trim()
    .min(1, "Job title is required")
    .max(50, "Job title is too long")
    .optional(),
  hire_date: hireDateSchema.optional(),
})

function statusVariant(status: EmployeeUserStatus) {
  switch (status) {
    case "ACTIVE":
      return "success"
    case "SUSPENDED":
      return "danger"
    default:
      return "secondary"
  }
}

export function EmployeeDetails() {
  const { employee_id } = useParams<{ employee_id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [employee, setEmployee] = useState<EmployeeDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [profileForm, setProfileForm] = useState<{
    full_name: string
    phone: string
    job_title: string
    hire_date: string
  } | null>(null)
  const [newStatus, setNewStatus] = useState<EmployeeUserStatus | null>(null)

  const loadEmployee = useCallback(async () => {
    if (!employee_id) return
    setLoading(true)
    setError(null)
    try {
      const result = await employeesService.get(employee_id)
      setEmployee(result.employee)
      setProfileForm({
        full_name: result.employee.full_name,
        phone: result.employee.phone,
        job_title: result.employee.job_title,
        hire_date: result.employee.hire_date,
      })
      setNewStatus(result.employee.status)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load employee details.")
    } finally {
      setLoading(false)
    }
  }, [employee_id])

  useEffect(() => {
    loadEmployee()
  }, [loadEmployee])

  const refreshEmployee = useCallback(async () => {
    if (!employee_id) return
    setLoading(true)
    try {
      const result = await employeesService.get(employee_id)
      setEmployee(result.employee)
      setProfileForm({
        full_name: result.employee.full_name,
        phone: result.employee.phone,
        job_title: result.employee.job_title,
        hire_date: result.employee.hire_date,
      })
      setNewStatus(result.employee.status)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh employee details.")
    } finally {
      setLoading(false)
    }
  }, [employee_id])

  const handleProfileChange = (
    key: "full_name" | "phone" | "job_title" | "hire_date",
    value: string,
  ) => {
    setProfileForm((prev) => (prev ? { ...prev, [key]: value } : null))
    setFieldErrors((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    setProfileError(null)
  }

  const handleProfileSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setProfileError(null)
    setFieldErrors({})
    if (!employee_id || !profileForm || !employee) return

    const body: Record<string, string> = {}
    if (profileForm.full_name !== employee.full_name) {
      body.full_name = profileForm.full_name
    }
    if (profileForm.phone !== employee.phone) {
      body.phone = profileForm.phone
    }
    if (profileForm.job_title !== employee.job_title) {
      body.job_title = profileForm.job_title
    }
    if (profileForm.hire_date !== employee.hire_date) {
      body.hire_date = profileForm.hire_date
    }

    if (Object.keys(body).length === 0) {
      setProfileError("No changes to save.")
      return
    }

    const parsed = profileSchema.safeParse(body)
    if (!parsed.success) {
      const nextFieldErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const path = issue.path[0] as string
        nextFieldErrors[path] = issue.message
      }
      setFieldErrors(nextFieldErrors)
      setProfileError(
        Object.values(nextFieldErrors).join(" ") ||
          "Please correct the highlighted fields.",
      )
      return
    }

    setSubmitting(true)
    try {
      await employeesService.update(employee_id, body as never)
      await refreshEmployee()
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Failed to update employee profile.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleStatusChange = async () => {
    if (!employee_id || newStatus === null || !employee) return
    setStatusError(null)

    const isSelf = user && user.user_id === employee_id
    if (isSelf && newStatus === "SUSPENDED") {
      setStatusError("You cannot suspend your own account.")
      return
    }

    const body: UpdateEmployeeStatusRequest = { status: newStatus }
    setSubmitting(true)
    try {
      await employeesService.updateStatus(employee_id, body)
      await refreshEmployee()
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : "Failed to change employee status.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const isSelf = user && employee ? user.user_id === employee.employee_id : false
  const canSuspend = employee?.status === "ACTIVE" && !isSelf
  const canReactivate = employee?.status === "SUSPENDED" && !isSelf
  const hasProfileChanges = profileForm && employee
    ? profileForm.full_name !== employee.full_name ||
      profileForm.phone !== employee.phone ||
      profileForm.job_title !== employee.job_title ||
      profileForm.hire_date !== employee.hire_date
    : false

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <ShieldAlert className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading employee details...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Alert variant="error" title="Unable to load employee">
            {error}
          </Alert>
          <Button
            variant="outline"
            onClick={() => navigate("/admin/employees")}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Employees
          </Button>
        </div>
      </div>
    )
  }

  if (!employee) {
    return null
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/admin/employees")}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Employees
          </Button>
          <h2 className="text-2xl font-bold tracking-tight mt-4">
            Employee Details
          </h2>
          <p className="text-muted-foreground mt-1">
            Employee ID: {employee.employee_id}
          </p>
        </div>
      </div>

      {error && <Alert variant="error" title="Error">{error}</Alert>}

      {/* Profile */}
      <Card>
        <CardHeader title="Profile" />
        <CardContent className="space-y-4">
          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Input
                label="Full name"
                value={profileForm?.full_name ?? employee.full_name}
                onChange={(e) => handleProfileChange("full_name", e.target.value)}
                error={fieldErrors.full_name}
                required
              />
              <Input
                label="Email"
                value={employee.email}
                onChange={() => {}}
                disabled
                required
              />
              <Input
                label="Phone"
                value={profileForm?.phone ?? employee.phone}
                onChange={(e) => handleProfileChange("phone", e.target.value)}
                error={fieldErrors.phone}
                required
              />
              <Input
                label="Role"
                value={employee.role}
                onChange={() => {}}
                disabled
                required
              />
              <Input
                label="Job title"
                value={profileForm?.job_title ?? employee.job_title}
                onChange={(e) =>
                  handleProfileChange("job_title", e.target.value)
                }
                error={fieldErrors.job_title}
                required
              />
              <Input
                label="Hire date"
                type="date"
                value={profileForm?.hire_date ?? employee.hire_date}
                onChange={(e) => handleProfileChange("hire_date", e.target.value)}
                error={fieldErrors.hire_date}
                required
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                Only changed fields are sent to the server.
              </span>
              <Button
                type="submit"
                variant="primary"
                disabled={submitting || !hasProfileChanges}
              >
                {submitting ? "Saving..." : "Save Changes"}
              </Button>
            </div>
            {profileError && <Alert variant="error">{profileError}</Alert>}
          </form>
        </CardContent>
      </Card>

      {/* Status */}
      <Card>
        <CardHeader title="Account Status" />
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Current status
              </p>
              <Badge variant={statusVariant(employee.status)} className="mb-1">
                {employee.status}
              </Badge>
              {isSelf && (
                <p className="text-xs text-muted-foreground mt-1">
                  This is your own account.
                </p>
              )}
            </div>
            <div>
              <select
                value={newStatus ?? employee.status}
                onChange={(e) =>
                  setNewStatus(e.target.value as EmployeeUserStatus)
                }
                disabled={submitting}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
          </div>
          <Button
            variant={newStatus === "SUSPENDED" ? "danger" : "secondary"}
            onClick={handleStatusChange}
            disabled={
              submitting ||
              (newStatus === employee.status) ||
              (newStatus === "SUSPENDED" && !canSuspend) ||
              (newStatus === "ACTIVE" && !canReactivate)
            }
          >
            {submitting
              ? "Updating..."
              : newStatus === "SUSPENDED"
                ? "Suspend Employee"
                : "Reactivate Employee"}
          </Button>
          {isSelf && newStatus === "SUSPENDED" && (
            <Alert variant="error">
              You cannot suspend your own account.
            </Alert>
          )}
          {statusError && <Alert variant="error">{statusError}</Alert>}
        </CardContent>
      </Card>
    </div>
  )
}
