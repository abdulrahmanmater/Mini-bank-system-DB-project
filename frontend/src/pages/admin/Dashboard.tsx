import { Card, CardContent, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"

export function AdminDashboard() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Admin Dashboard</h2>
        <p className="text-muted-foreground mt-1">
          System administration portal. Detailed features are coming in the next
          phase of development.
        </p>
      </div>

      <Alert variant="info">
        Employee management, audit logs, and activity reports are admin-only and
        enforced by the backend.
      </Alert>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader title="Employees" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Create and manage employee accounts.{" "}
              <span className="font-medium">Coming soon.</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Audit Logs" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Review system audit events.{" "}
              <span className="font-medium">Coming soon.</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Reports" />
          <CardContent>
            <p className="text-sm text-muted-foreground">
              View employee activity reports.{" "}
              <span className="font-medium">Coming soon.</span>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
