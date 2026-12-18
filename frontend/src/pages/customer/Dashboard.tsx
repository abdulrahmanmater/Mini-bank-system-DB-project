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
import { transactionsService } from "../../services/transactions.service"
import { useAuth } from "../../hooks/useAuth"
import type { Account, Transaction, User } from "../../types"

function accountStatusVariant(status: Account["status"]) {
  switch (status) {
    case "ACTIVE":
      return "success"
    case "FROZEN":
      return "warning"
    case "CLOSED":
      return "danger"
  }
}

function approvalStatusVariant(
  status: User["approval_status"] | undefined,
) {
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

export function CustomerDashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [accountsResult, transactionsResult] = await Promise.all([
        accountsService.list({ page_size: 6 }),
        transactionsService.list({ page_size: 5 }),
      ])
      setAccounts(accountsResult.items)
      setRecentTransactions(transactionsResult.items)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load dashboard data.",
      )
    } finally {
      setLoading(false)
    }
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

  const isSuspended = user?.status === "SUSPENDED"
  const approvalStatus = user?.approval_status

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load dashboard">
          {error}
        </Alert>
      )}

      {isSuspended && (
        <Alert variant="warning" title="Account suspended">
          Your account is currently suspended. You can view your information but
          cannot perform financial operations. Please contact bank support.
        </Alert>
      )}

      <div>
        <h2 className="text-2xl font-bold tracking-tight">Customer Dashboard</h2>
        <p className="text-muted-foreground mt-1">
          Welcome back to your banking portal.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-12">
        {/* Welcome + status card */}
        <div className="md:col-span-4">
          <Card>
            <CardHeader title="Your Profile" />
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <UserIcon className="h-5 w-5 text-primary" />
                <div>
                  <p className="font-medium text-foreground">
                    {user?.full_name ?? "Customer Account"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {user?.email ?? ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={approvalStatusVariant(approvalStatus)}>
                  {approvalStatus ? approvalStatus.charAt(0).toUpperCase() + approvalStatus.slice(1).toLowerCase() : "—"}
                </Badge>
                {user?.status && (
                  <Badge variant={user.status === "ACTIVE" ? "success" : "danger"}>
                    {user.status.charAt(0).toUpperCase() + user.status.slice(1).toLowerCase()}
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Accounts overview */}
        <div className="md:col-span-8">
          <Card>
            <CardHeader
              title="Your Accounts"
              description={
                accounts.length === 0
                  ? "You don't have any bank accounts yet."
                  : undefined
              }
            />
            <CardContent>
              {accounts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Banknote className="mb-3 h-8 w-8 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    No accounts
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    You don't have any bank accounts yet.
                  </p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {accounts.map((account) => (
                    <div
                      key={account.account_id}
                      className="flex items-center justify-between p-3 rounded-lg border border-border bg-background"
                    >
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {account.account_number}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {account.account_type.name}
                        </p>
                      </div>
                      <div className="text-right">
                        <Money amount={account.balance} />
                        <br />
                        <Badge variant={accountStatusVariant(account.status)}>
                          {account.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
            <CardFooter>
              <Link
                to="/customer/accounts"
                className="text-sm text-primary hover:underline font-medium"
              >
                View all accounts <ArrowRight className="h-4 w-4 ml-1" />
              </Link>
            </CardFooter>
          </Card>
        </div>
      </div>

      {/* Recent transactions */}
      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-12">
          <Card>
            <CardHeader
              title="Recent Transactions"
              description={
                recentTransactions.length === 0
                  ? "No recent transactions."
                  : "Your most recent account activity."
              }
            />
            <CardContent>
              {recentTransactions.length === 0 ? (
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
                      className="flex items-center justify-between p-3 rounded-lg border border-border bg-background"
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
                        <Money
                          amount={tx.total_amount}
                          variant={tx.total_amount.startsWith("-")
                            ? "negative"
                            : "positive"}
                        />
                        <br />
                        <DateDisplay date={tx.created_at} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
            <CardFooter>
              <Link
                to="/customer/transactions"
                className="text-sm text-primary hover:underline font-medium"
              >
                View transaction history <ArrowRight className="h-4 w-4 ml-1" />
              </Link>
            </CardFooter>
          </Card>
        </div>
      </div>

      {/* Quick actions */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader title="View Accounts" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Review your account numbers, types, balances, and statuses.
            </p>
          </CardContent>
          <CardFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/customer/accounts")}
            >
              Open Accounts
            </Button>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader title="Transaction History" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              View your deposit, withdrawal, transfer, and reversal history.
            </p>
          </CardContent>
          <CardFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/customer/transactions")}
            >
              View History
            </Button>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader title="Transfer Money" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Send funds between your accounts. Coming soon.
            </p>
          </CardContent>
          <CardFooter>
            <Button variant="outline" size="sm" disabled>
              Coming Soon
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
