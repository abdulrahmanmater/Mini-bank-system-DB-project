import { useCallback, useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, Plus, List } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { accountsService } from "../../services/accounts.service"
import type { Account, AccountStatus } from "../../types"

function accountStatusVariant(status: AccountStatus) {
  switch (status) {
    case "ACTIVE":
      return "success"
    case "FROZEN":
      return "warning"
    case "CLOSED":
      return "danger"
  }
}

type StatusTransition = "ACTIVE" | "FROZEN" | "CLOSED"

interface StatusDialogState {
  open: boolean
  targetStatus: StatusTransition | null
}

export function AccountDetails() {
  const { accountId } = useParams<{ accountId: string }>()
  const navigate = useNavigate()
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [dialog, setDialog] = useState<StatusDialogState>({
    open: false,
    targetStatus: null,
  })
  const [actionError, setActionError] = useState<string | null>(null)

    const loadAccount = useCallback(async () => {
    if (!accountId) return
    setLoading(true)
    setError(null)
    try {
      const result = await accountsService.get(accountId)
      setAccount(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load account details.")
    } finally {
      setLoading(false)
    }
  }, [accountId])

  useEffect(() => {
    loadAccount()
  }, [loadAccount])

    const refreshAccount = useCallback(async () => {
    if (!accountId) return
    setLoading(true)
    try {
      const result = await accountsService.get(accountId)
      setAccount(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh account details.")
    } finally {
      setLoading(false)
    }
  }, [accountId])

  const handleStatusChange = async (targetStatus: StatusTransition) => {
    if (!accountId) return
    setSubmitting(true)
    setActionError(null)
    try {
      await accountsService.updateStatus(accountId, { status: targetStatus })
      setDialog({ open: false, targetStatus: null })
      await refreshAccount()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Failed to update account status.`)
    } finally {
      setSubmitting(false)
    }
  }

  const currentStatus = account?.status
  const canFreeze = currentStatus === "ACTIVE"
  const canActivate = currentStatus === "FROZEN"
  const canClose = currentStatus === "ACTIVE" || currentStatus === "FROZEN"

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <SearchIcon />
          <p className="text-sm">Loading account details...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Alert variant="error" title="Unable to load account">
            {error}
          </Alert>
          <Button variant="outline" onClick={() => navigate("/employee/accounts")}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Accounts
          </Button>
        </div>
      </div>
    )
  }

  if (!account) {
    return null
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Button variant="outline" size="sm" onClick={() => navigate("/employee/accounts")}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Accounts
          </Button>
          <h2 className="text-2xl font-bold tracking-tight mt-4">Account Details</h2>
          <p className="text-muted-foreground mt-1">
            Account ID: {account.account_id}
          </p>
        </div>
      </div>

      {error && <Alert variant="error" title="Error">{error}</Alert>}

      <Card>
        <CardHeader title="Account Information" />
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Account Number</p>
              <p className="text-sm font-medium text-foreground">
                {account.account_number}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Account ID</p>
              <p className="text-sm text-foreground font-mono">
                {account.account_id}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Customer ID</p>
              <p className="text-sm text-foreground font-mono">
                {account.customer_id}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Account Type</p>
              <p className="text-sm text-foreground">{account.account_type.name}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Balance</p>
              <p className="text-sm font-medium text-foreground">
                <Money amount={account.balance} />
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Status</p>
              <Badge variant={accountStatusVariant(account.status)}>
                {account.status}
              </Badge>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Opened At</p>
              <p className="text-sm text-foreground">
                <DateDisplay date={account.opened_at} />
              </p>
            </div>
            {account.closed_at && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Closed At</p>
                <p className="text-sm text-foreground">
                  <DateDisplay date={account.closed_at} />
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {canFreeze && (
          <Card>
            <CardHeader
              title="Freeze Account"
              description="Transition ACTIVE → FROZEN."
            />
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Freezing this account will prevent new financial operations.
                Existing balances are preserved.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDialog({ open: true, targetStatus: "FROZEN" })}
                disabled={submitting}
              >
                Confirm Freeze
              </Button>
              {actionError && <Alert variant="error">{actionError}</Alert>}
            </CardContent>
          </Card>
        )}

        {canActivate && (
          <Card>
            <CardHeader
              title="Activate Account"
              description="Transition FROZEN → ACTIVE."
            />
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Reactivating this account will allow financial operations again.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDialog({ open: true, targetStatus: "ACTIVE" })}
                disabled={submitting}
              >
                Confirm Activation
              </Button>
              {actionError && <Alert variant="error">{actionError}</Alert>}
            </CardContent>
          </Card>
        )}

        {canClose && (
          <Card>
            <CardHeader
              title="Close Account"
              description={`Transition ${currentStatus} → CLOSED.`}
            />
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Closing requires a zero balance and no pending transactions.
                This action cannot be reversed.
              </p>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setDialog({ open: true, targetStatus: "CLOSED" })}
                  disabled={submitting}
                >
                  Confirm Closure
                </Button>
              {actionError && <Alert variant="error">{actionError}</Alert>}
            </CardContent>
          </Card>
        )}

        {!canFreeze && !canActivate && !canClose && (
          <Card>
            <CardHeader title="No Status Actions Available" />
            <CardContent>
              <p className="text-sm text-muted-foreground">
                A closed account cannot be reopened. No further status changes
                are available for this account.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader title="Financial Operations" />
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Start a deposit or withdrawal for this account. The account is
            preselected so you do not need to enter the internal Account ID.
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            <Button
              onClick={() =>
                navigate("/employee/transactions/deposits", {
                  state: { accountId: account.account_id },
                })
              }
              disabled={submitting || account.status !== "ACTIVE"}
              className="w-full"
            >
              <Plus className="h-4 w-4 mr-2" />
              Deposit
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                navigate("/employee/transactions/withdrawals", {
                  state: { accountId: account.account_id },
                })
              }
              disabled={submitting || account.status !== "ACTIVE"}
              className="w-full"
            >
              <Plus className="h-4 w-4 mr-2" rotate={180} />
              Withdrawal
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                navigate(`/employee/transactions?account_id=${account.account_id}`)
              }
              disabled={submitting}
              className="w-full"
            >
              <List className="h-4 w-4 mr-2" />
              View Transactions
            </Button>
          </div>
          {account.status !== "ACTIVE" && (
            <p className="text-xs text-muted-foreground">
              Deposits and withdrawals require an ACTIVE account. This account
              is currently <span className="font-medium">{account.status}</span>.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Status change confirmation dialog */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        aria-hidden={!dialog.open ? "true" : undefined}
      >
        {dialog.open && (
          <>
            <div
              className="fixed inset-0 bg-black/20 backdrop-blur-sm"
              onClick={() => setDialog({ open: false, targetStatus: null })}
            />
            <Card className="relative w-full max-w-md mx-4">
              <CardHeader
                title={`Confirm ${dialog.targetStatus?.toLowerCase() ?? "action"}`}
              />
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Are you sure you want to{` ${dialog.targetStatus?.toLowerCase() ?? "change status of"}`} this account?
                  This action will change the account status and may affect financial operations.
                </p>
              </CardContent>
              <CardFooter className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDialog({ open: false, targetStatus: null })}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    if (dialog.targetStatus) {
                      handleStatusChange(dialog.targetStatus)
                    }
                  }}
                  disabled={submitting || !dialog.targetStatus}
                >
                  {submitting ? "Processing..." : "Confirm"}
                </Button>
              </CardFooter>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}

function SearchIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
      />
    </svg>
  )
}
