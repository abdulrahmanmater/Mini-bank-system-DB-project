import { useCallback, useEffect, useState } from "react"
import { Search } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { employeesService } from "../../services/employees.service"
import type { EmployeeListItem, EmployeeRole, EmployeeUserStatus } from "../../types"

function roleVariant(role: EmployeeRole) {
  switch (role) {
    case "ADMIN":
      return "danger"
    case "EMPLOYEE":
      return "default"
    default:
      return "secondary"
  }
}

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

interface EmployeeFilters {
  role: EmployeeRole | ""
  status: EmployeeUserStatus | ""
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: EmployeeFilters = {
  role: "",
  status: "",
  page: 1,
  page_size: 20,
  order: "desc",
}

export function Employees() {
  const navigate = useNavigate()
  const [filters, setFilters] = useState<EmployeeFilters>({ ...DEFAULT_FILTERS })
  const [employees, setEmployees] = useState<EmployeeListItem[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadEmployees = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: Record<string, unknown> = {
        page: filters.page,
        page_size: filters.page_size,
        order: filters.order,
      }
      if (filters.role) {
        params.role = filters.role
      }
      if (filters.status) {
        params.status = filters.status
      }
      const result = await employeesService.list(params)
      setEmployees(result.items)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load employees.")
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    loadEmployees()
  }, [loadEmployees])

  const handleFilterChange = (key: keyof EmployeeFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }))
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Search className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading employees...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load employees">
          {error}
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Employees</h2>
          <p className="text-muted-foreground mt-1">
            Manage employee and administrator accounts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setFilters({ ...DEFAULT_FILTERS })}>
            Clear Filters
          </Button>
          <Link to="/admin/employees/create">
            <Button>Create Employee</Button>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <Card className="border border-border">
        <CardContent className="p-4">
          <form className="grid gap-3 md:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="role" className="text-xs font-medium text-muted-foreground">
                Role
              </label>
              <select
                id="role"
                defaultValue={filters.role}
                onChange={(e) =>
                  handleFilterChange("role", e.target.value as EmployeeRole | "")
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All</option>
                <option value="EMPLOYEE">Employee</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="status" className="text-xs font-medium text-muted-foreground">
                Status
              </label>
              <select
                id="status"
                defaultValue={filters.status}
                onChange={(e) =>
                  handleFilterChange("status", e.target.value as EmployeeUserStatus | "")
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
            <div className="md:col-span-2 flex items-end">
              <Button type="submit" className="w-full">
                Apply
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* List */}
      <Card>
        <CardHeader
          title="Employees"
          description={
            employees.length === 0
              ? "No employees found."
              : `${pagination.total_items} employee(s) found.`
          }
        />
        <CardContent>
          {employees.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Search className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No employees
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                There are no employees matching your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Name
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Employee Number
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Email
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Role
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Job Title
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Hire Date
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <tr
                      key={employee.employee_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-medium">
                        <Link
                          to={`/admin/employees/${employee.employee_id}`}
                          className="text-primary hover:underline"
                        >
                          {employee.full_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        {employee.employee_number}
                      </td>
                      <td className="px-4 py-3">
                        {employee.email}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={roleVariant(employee.role)}>
                          {employee.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant(employee.status)}>
                          {employee.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {employee.job_title}
                      </td>
                      <td className="px-4 py-3">
                        <DateDisplay date={employee.hire_date} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            navigate(`/admin/employees/${employee.employee_id}`)
                        }
                        >
                          Details
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        {employees.length > 0 && (
          <CardFooter>
            <Pagination
              page={pagination.page}
              page_size={pagination.page_size}
              total_items={pagination.total_items}
              total_pages={pagination.total_pages}
              onPageChange={(nextPage) => {
                setFilters((prev) => ({ ...prev, page: nextPage }))
              }}
            />
          </CardFooter>
        )}
      </Card>
    </div>
  )
}
