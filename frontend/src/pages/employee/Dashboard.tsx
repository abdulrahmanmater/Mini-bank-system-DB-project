import { Card, CardContent, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"

export function EmployeeDashboard() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Employee Dashboard</h2>
        <p className="text-muted-foreground mt-1">
          Staff portal for customer and account management. Detailed features are
          coming in the next phase of development.
        </p>
      </div>

      <Alert variant="info">
        Access to administrative actions is controlled by your assigned role and
        validated by the backend on every request.
      </Alert>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader title="Customers" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Review and approve customer accounts.{" "}
              <span className="font-medium">Coming soon.</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Accounts" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Open accounts and change account status.{" "}
              <span className="font-medium">Coming soon.</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Transactions" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Process deposits, withdrawals, and reversals.{" "}
              <span className="font-medium">Coming soon.</span>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
