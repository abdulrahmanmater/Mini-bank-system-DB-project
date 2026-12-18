import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, Banknote, List, User as UserIcon } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { accountsService } from "../../services/accounts.service"
import { customersService } from "../../services/customers.service"
import { transactionsService } from "../../services/transactions.service"
import { useAuth } from "../../hooks/useAuth"
import type { Transaction, User } from "../../types"

function statusVariant(status: string) {
  switch (status) {
    case "COMPLETED":
      return "success"
    case "FAILED":
      return "danger"
    case "PENDING":
      return "warning"
    case "REVERSED":
      return "secondary"
    default:
      return "secondary"
  }
}

interface MetricState {
  value: number | null
  error: string | null
}

interface DashboardData {
  pendingApprovals: MetricState
  totalCustomers: MetricState
  totalAccounts: MetricState
  recentTransactions: {
    items: Transaction[]
    error: string | null
  }
}

export function EmployeeDashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState<DashboardData>({
    pendingApprovals: { value: null, error: null },
    totalCustomers: { value: null, error: null },
    totalAccounts: { value: null, error: null },
    recentTransactions: { items: [], error: null },
  })
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([
      customersService.list({ approval_status: "PENDING", page_size: 1 }),
      customersService.list({ page_size: 1 }),
      accountsService.list({ page_size: 1 }),
      transactionsService.list({ page_size: 5, order: "desc" }),
    ])

    const pendingResult = results[0]
    const customersResult = results[1]
    const accountsResult = results[2]
    const transactionsResult = results[3]

    setData({
      pendingApprovals:
        pendingResult.status === "fulfilled"
          ? { value: pendingResult.value.pagination.total_items, error: null }
          : {
              value: null,
              error:
                pendingResult.reason instanceof Error
                  ? pendingResult.reason.message
                  : "Failed to load pending approvals count.",
            },
      totalCustomers:
        customersResult.status === "fulfilled"
          ? { value: customersResult.value.pagination.total_items, error: null }
          : {
              value: null,
              error:
                customersResult.reason instanceof Error
                  ? customersResult.reason.message
                  : "Failed to load customer count.",
            },
      totalAccounts:
        accountsResult.status === "fulfilled"
          ? { value: accountsResult.value.pagination.total_items, error: null }
          : {
              value: null,
              error:
                accountsResult.reason instanceof Error
                  ? accountsResult.reason.message
                  : "Failed to load account count.",
            },
      recentTransactions:
        transactionsResult.status === "fulfilled"
          ? {
              items: transactionsResult.value.items,
              error: null,
            }
          : {
              items: [],
              error:
                transactionsResult.reason instanceof Error
                  ? transactionsResult.reason.message
                  : "Failed to load recent transactions.",
            },
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <List className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading dashboard...</p>
        </div>
      </div>
    )
  }

  const hasAnyError =
    data.pendingApprovals.error ||
    data.totalCustomers.error ||
    data.totalAccounts.error ||
    data.recentTransactions.error

  if (hasAnyError && !loading) {
    const errorMessages = [
      data.pendingApprovals.error && `Pending approvals: ${data.pendingApprovals.error}`,
      data.totalCustomers.error && `Customers: ${data.totalCustomers.error}`,
      data.totalAccounts.error && `Accounts: ${data.totalAccounts.error}`,
      data.recentTransactions.error && `Recent transactions: ${data.recentTransactions.error}`,
    ].filter(Boolean)

    return (
      <div className="space-y-6">
        <Alert variant="error" title="Some dashboard data could not be loaded">
          {errorMessages.join("; ")}
        </Alert>
        <EmployeeDashboardContent user={user} data={data} navigate={navigate} />
      </div>
    )
  }

  return <EmployeeDashboardContent user={user} data={data} navigate={navigate} />
}

function EmployeeDashboardContent({
  user,
  data,
  navigate,
}: {
  user: User | null
  data: DashboardData
  navigate: (to: string) => void
}) {
  const pendingApprovals = data.pendingApprovals.value ?? 0
  const totalCustomers = data.totalCustomers.value ?? 0
  const totalAccounts = data.totalAccounts.value ?? 0
  const recentTransactions = data.recentTransactions.items

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Employee Dashboard</h2>
        <p className="text-muted-foreground mt-1">
          Staff portal for customer and account management.
        </p>
      </div>

      {user && (
        <div className="flex items-center gap-2">
          <Badge variant="default">
            {user.role.charAt(0).toUpperCase() + user.role.slice(1).toLowerCase()}
          </Badge>
          {user.status === "SUSPENDED" && (
            <Badge variant="danger">Suspended</Badge>
          )}
        </div>
      )}

      {/* Metrics */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader
            title="Pending Approvals"
            description={
              data.pendingApprovals.error
                ? `Unable to load: ${data.pendingApprovals.error}`
                : `${pendingApprovals} customer(s) awaiting review`
            }
          />
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-bold text-foreground">
                {data.pendingApprovals.value === null ? "—" : pendingApprovals}
              </p>
              <p className="text-xs text-muted-foreground">
                Customers awaiting approval
              </p>
            </div>
            <div className="p-2 rounded-md bg-yellow-50/50">
              <UserIcon className="h-5 w-5 text-yellow-600" />
            </div>
          </CardContent>
          {pendingApprovals > 0 && (
            <CardFooter>
              <Link to="/employee/customers?approval_status=PENDING">
                <Button variant="outline" size="sm" className="w-full">
                  Review Pending Approvals <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </Link>
            </CardFooter>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Total Customers"
            description={
              data.totalCustomers.error
                ? `Unable to load: ${data.totalCustomers.error}`
                : undefined
            }
          />
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-bold text-foreground">
                {data.totalCustomers.value === null ? "—" : totalCustomers}
              </p>
              <p className="text-xs text-muted-foreground">Registered customers</p>
            </div>
            <div className="p-2 rounded-md bg-blue-50/50">
              <UserIcon className="h-5 w-5 text-blue-600" />
            </div>
          </CardContent>
          <CardFooter>
            <Link to="/employee/customers">
              <Button variant="outline" size="sm" className="w-full">
                View All Customers <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </Link>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader
            title="Total Accounts"
            description={
              data.totalAccounts.error
                ? `Unable to load: ${data.totalAccounts.error}`
                : undefined
            }
          />
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-bold text-foreground">
                {data.totalAccounts.value === null ? "—" : totalAccounts}
              </p>
              <p className="text-xs text-muted-foreground">Bank accounts</p>
            </div>
            <div className="p-2 rounded-md bg-green-50/50">
              <Banknote className="h-5 w-5 text-green-600" />
            </div>
          </CardContent>
          <CardFooter>
            <Link to="/employee/accounts">
              <Button variant="outline" size="sm" className="w-full">
                View All Accounts <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </Link>
          </CardFooter>
        </Card>
      </div>

      {/* Recent Transactions */}
      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-8">
          <Card>
            <CardHeader
              title="Recent Transactions"
              description={
                data.recentTransactions.error
                  ? `Unable to load: ${data.recentTransactions.error}`
                  : recentTransactions.length === 0
                    ? "No recent transactions."
                    : "Most recent account activity."
              }
            />
            <CardContent>
              {data.recentTransactions.error || recentTransactions.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <List className="mb-3 h-8 w-8 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    No transactions
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    There are no recent transactions to display.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {recentTransactions.map((tx) => (
                    <div
                      key={tx.transaction_id}
                      className="flex items-center justify-between p-3 rounded-lg border border-border bg-background cursor-pointer"
                      onClick={() => {
                        navigate(`/employee/transactions/${tx.transaction_id}`)
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 p-1.5 rounded-md bg-muted/50">
                          <List className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {tx.transaction_type}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {tx.status}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <Badge variant={statusVariant(tx.status)} className="mb-1">
                          {tx.status}
                        </Badge>
                        <p className="text-sm font-medium text-foreground">
                          <Money amount={tx.total_amount} />
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {tx.source_account_id ?? "—"} →{" "}
                          {tx.destination_account_id ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <DateDisplay date={tx.created_at} />
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
            <CardFooter>
              <Link to="/employee/transactions">
                <Button variant="outline" size="sm" className="w-full">
                  View Transaction History <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </Link>
            </CardFooter>
          </Card>
        </div>

        {/* Quick Actions */}
        <div className="md:col-span-4">
          <Card>
            <CardHeader title="Quick Actions" />
            <CardContent className="space-y-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/employee/customers")}
                className="w-full justify-start"
              >
                <UserIcon className="h-4 w-4 mr-2" />
                Manage Customers
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/employee/accounts")}
                className="w-full justify-start"
              >
                <Banknote className="h-4 w-4 mr-2" />
                Manage Accounts
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/employee/accounts/open")}
                className="w-full justify-start"
              >
                <ArrowRight className="h-4 w-4 mr-2" />
                Open Account
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/employee/transactions/deposits")}
                className="w-full justify-start"
              >
                <ArrowRight className="h-4 w-4 mr-2" />
                Process Deposit
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/employee/transactions/withdrawals")}
                className="w-full justify-start"
              >
                <ArrowRight className="h-4 w-4 mr-2" />
                Process Withdrawal
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/employee/transactions")}
                className="w-full justify-start"
              >
                <List className="h-4 w-4 mr-2" />
                View Transactions
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
