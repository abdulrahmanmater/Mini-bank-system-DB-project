import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Search } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { customersService } from "../../services/customers.service"
import type { CustomerApprovalStatus, CustomerListItem } from "../../types"

function approvalStatusVariant(status: CustomerApprovalStatus) {
  switch (status) {
    case "APPROVED":
      return "success"
    case "PENDING":
      return "warning"
    case "REJECTED":
      return "danger"
    default:
      return "secondary"
  }
}

function userStatusVariant(status: string) {
  switch (status) {
    case "ACTIVE":
      return "success"
    case "SUSPENDED":
      return "danger"
    default:
      return "secondary"
  }
}

interface CustomerFilters {
  approval_status: CustomerApprovalStatus | ""
  status: "ACTIVE" | "SUSPENDED" | ""
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: CustomerFilters = {
  approval_status: "",
  status: "",
  page: 1,
  page_size: 20,
  order: "desc",
}

export function Customers() {
  const navigate = useNavigate()
  const [filters, setFilters] = useState<CustomerFilters>({ ...DEFAULT_FILTERS })
  const [customers, setCustomers] = useState<CustomerListItem[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadCustomers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: Record<string, unknown> = {
        page: filters.page,
        page_size: filters.page_size,
        order: filters.order,
      }
      if (filters.approval_status) {
        params.approval_status = filters.approval_status
      }
      if (filters.status) {
        params.status = filters.status
      }
      const result = await customersService.list(params)
      setCustomers(result.items)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load customers.")
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    loadCustomers()
  }, [loadCustomers])

  const handleFilterChange = (key: keyof CustomerFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }))
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Search className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading customers...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load customers">
          {error}
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Customers</h2>
          <p className="text-muted-foreground mt-1">
            Review and manage customer applications.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setFilters({ ...DEFAULT_FILTERS })}>
            Clear Filters
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="border border-border">
        <CardContent className="p-4">
          <form className="grid gap-3 md:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="approval-status" className="text-xs font-medium text-muted-foreground">
                Approval Status
              </label>
              <select
                id="approval-status"
                defaultValue={filters.approval_status}
                onChange={(e) =>
                  handleFilterChange("approval_status", e.target.value as CustomerApprovalStatus | "")
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="user-status" className="text-xs font-medium text-muted-foreground">
                Account Status
              </label>
              <select
                id="user-status"
                defaultValue={filters.status}
                onChange={(e) =>
                  handleFilterChange("status", e.target.value as "ACTIVE" | "SUSPENDED" | "")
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
          title="Customers"
          description={
            customers.length === 0
              ? "No customers found."
              : `${pagination.total_items} customer(s) found.`
          }
        />
        <CardContent>
          {customers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Search className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No customers
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                There are no customers matching your filters.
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
                      Email
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Approval Status
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Account Status
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Created At
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr
                      key={customer.customer_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-medium">
                        <Link
                          to={`/employee/customers/${customer.customer_id}`}
                          className="text-primary hover:underline"
                        >
                          {customer.full_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        {customer.email}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={approvalStatusVariant(customer.approval_status)}>
                          {customer.approval_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={userStatusVariant(customer.status)}>
                          {customer.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <DateDisplay date={customer.created_at} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            navigate(`/employee/customers/${customer.customer_id}`)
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
        {customers.length > 0 && (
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
