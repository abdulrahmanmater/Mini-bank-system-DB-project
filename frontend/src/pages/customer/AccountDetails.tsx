import { useCallback, useEffect, useState } from "react"
import { useParams, useNavigate } from "react-router-dom"
import { Banknote, ShieldAlert } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { accountsService } from "../../services/accounts.service"
import type { Account } from "../../types"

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

function accountStatusLabel(status: Account["status"]) {
  switch (status) {
    case "ACTIVE":
      return "Active"
    case "FROZEN":
      return "Frozen"
    case "CLOSED":
      return "Closed"
  }
}

export function AccountDetails() {
  const { account_id } = useParams<{ account_id: string }>()
  const navigate = useNavigate()
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  const loadAccount = useCallback(async () => {
    if (!account_id) {
      setNotFound(true)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    setNotFound(false)
    try {
      const result = await accountsService.get(account_id)
      setAccount(result.account)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status: number }).status === 404) {
        setNotFound(true)
      } else {
        setError(err instanceof Error ? err.message : "Failed to load account.")
      }
    } finally {
      setLoading(false)
    }
  }, [account_id])

  useEffect(() => {
    loadAccount()
  }, [loadAccount])

  const goBack = () => navigate(-1)

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Banknote className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading account...</p>
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <Card className="w-full md:w-[440px] shadow-sm">
          <CardHeader className="text-center" title="Account Not Found" />
          <CardContent className="text-center space-y-4">
            <ShieldAlert className="mb-3 h-8 w-8 text-destructive mx-auto" />
            <p className="text-muted-foreground">
              We couldn't find an account with ID{" "}
              <span className="font-mono">{account_id}</span>.
            </p>
          </CardContent>
          <CardFooter>
            <Button onClick={goBack} className="w-full">
              Back to Accounts
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <Card className="w-full md:w-[440px] shadow-sm">
          <CardHeader className="text-center" title="Unable to Load Account" />
          <CardContent className="text-center space-y-4">
            <Alert variant="error">{error}</Alert>
          </CardContent>
          <CardFooter>
            <Button variant="outline" onClick={loadAccount} className="w-full">
              Try Again
            </Button>
            <Button variant="ghost" onClick={goBack} className="w-full">
              Back to Accounts
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  if (!account) {
    return null
  }

  const isUsable = account.status === "ACTIVE"

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Account Details</h2>
        <p className="text-muted-foreground mt-1">
          Account {account.account_number}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-8">
          <Card>
            <CardHeader title="Account Information" />
            <CardContent className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Account Number
                  </p>
                  <p className="text-sm font-medium text-foreground font-mono">
                    {account.account_number}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Account Type
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    {account.account_type.name}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Balance
                  </p>
                  <div className="text-sm font-medium text-foreground">
                    <Money amount={account.balance} />
                  </div>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Status
                  </p>
                  <Badge variant={accountStatusVariant(account.status)}>
                    {accountStatusLabel(account.status)}
                  </Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Opened At
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    <DateDisplay date={account.opened_at} />
                  </p>
                </div>
                <div className="md:col-span-2">
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Closed At
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    {account.closed_at ? (
                      <DateDisplay date={account.closed_at} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {!isUsable && (
            <Card>
              <CardHeader
                title="Account Not Usable"
                description={
                  account.status === "FROZEN"
                    ? "This account is frozen and cannot be used as a transfer source or destination."
                    : "This account is closed and cannot be used for transactions."
                }
              />
              <CardContent>
                <Alert variant="info">
                  {account.status === "FROZEN"
                    ? "Contact bank staff to unfreeze the account."
                    : "A closed account cannot be reopened."}
                </Alert>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="md:col-span-4">
          <Card>
            <CardHeader title="Actions" />
            <CardContent className="space-y-3">
              <Button
                onClick={() =>
                  navigate(`/customer/accounts/${account.account_id}/statement`)
                }
                className="w-full"
              >
                View Statement
              </Button>
              <Button
                variant="outline"
                onClick={goBack}
                className="w-full"
              >
                Back to Accounts
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
