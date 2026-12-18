import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { FileText, List, ShieldAlert, Users, ArrowRight } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Badge } from "../../components/ui/Badge"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { employeesService } from "../../services/employees.service"
import { auditLogsService } from "../../services/audit-logs.service"
import { failedAttemptsService } from "../../services/failed-attempts.service"
import type { AuditLogItem, FailedAttemptItem, FailedAttemptType } from "../../types"

function attemptTypeVariant(type: FailedAttemptType) {
  switch (type) {
    case "LOGIN":
      return "default"
    case "FINANCIAL_TRANSACTION":
      return "warning"
    default:
      return "secondary"
  }
}

interface SectionState<T> {
  data: T | null
  error: string | null
  loading: boolean
}

interface DashboardData {
  employeeCount: SectionState<number>
  recentAuditLogs: SectionState<AuditLogItem[]>
  recentFailedAttempts: SectionState<FailedAttemptItem[]>
}

export function AdminDashboard() {
  const navigate = useNavigate()
  const [data, setData] = useState<DashboardData>({
    employeeCount: { data: null, error: null, loading: true },
    recentAuditLogs: { data: null, error: null, loading: true },
    recentFailedAttempts: { data: null, error: null, loading: true },
  })

  const loadEmployeeCount = useCallback(async () => {
    setData((prev) => ({
      ...prev,
      employeeCount: { ...prev.employeeCount, loading: true, error: null },
    }))
    try {
      const result = await employeesService.list({ page_size: 1 })
      setData((prev) => ({
        ...prev,
        employeeCount: {
          data: result.pagination.total_items,
          error: null,
          loading: false,
        },
      }))
    } catch (err) {
      setData((prev) => ({
        ...prev,
        employeeCount: {
          data: null,
          error:
            err instanceof Error ? err.message : "Failed to load employee count.",
          loading: false,
        },
      }))
    }
  }, [])

  const loadRecentAuditLogs = useCallback(async () => {
    setData((prev) => ({
      ...prev,
      recentAuditLogs: { ...prev.recentAuditLogs, loading: true, error: null },
    }))
    try {
      const result = await auditLogsService.list({ page_size: 5, order: "desc" })
      setData((prev) => ({
        ...prev,
        recentAuditLogs: {
          data: result.items,
          error: null,
          loading: false,
        },
      }))
    } catch (err) {
      setData((prev) => ({
        ...prev,
        recentAuditLogs: {
          data: null,
          error:
            err instanceof Error ? err.message : "Failed to load recent audit activity.",
          loading: false,
        },
      }))
    }
  }, [])

  const loadRecentFailedAttempts = useCallback(async () => {
    setData((prev) => ({
      ...prev,
      recentFailedAttempts: {
        ...prev.recentFailedAttempts,
        loading: true,
        error: null,
      },
    }))
    try {
      const result = await failedAttemptsService.list({ page_size: 5, order: "desc" })
      setData((prev) => ({
        ...prev,
        recentFailedAttempts: {
          data: result.items,
          error: null,
          loading: false,
        },
      }))
    } catch (err) {
      setData((prev) => ({
        ...prev,
        recentFailedAttempts: {
          data: null,
          error:
            err instanceof Error ? err.message : "Failed to load recent failed attempts.",
          loading: false,
        },
      }))
    }
  }, [])

  useEffect(() => {
    loadEmployeeCount()
    loadRecentAuditLogs()
    loadRecentFailedAttempts()
  }, [loadEmployeeCount, loadRecentAuditLogs, loadRecentFailedAttempts])

  return <AdminDashboardContent data={data} navigate={navigate} />
}

function AdminDashboardContent({
  data,
  navigate,
}: {
  data: DashboardData
  navigate: (to: string) => void
}) {
  const employeeCount = data.employeeCount
  const recentAuditLogs = data.recentAuditLogs
  const recentFailedAttempts = data.recentFailedAttempts

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Admin Dashboard</h2>
        <p className="text-muted-foreground mt-1">
          System administration overview.
        </p>
      </div>

      {/* Metrics */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader
            title="Total Employees"
            description={
              employeeCount.error
                ? `Unable to load: ${employeeCount.error}`
                : employeeCount.loading
                ? "Loading employee count..."
                : `${employeeCount.data ?? 0} employee(s) registered`
            }
          />
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-bold text-foreground">
                {employeeCount.loading || employeeCount.error || employeeCount.data === null
                  ? "—"
                  : employeeCount.data}
              </p>
              <p className="text-xs text-muted-foreground">Registered employees</p>
            </div>
            <div className="p-2 rounded-md bg-blue-50/50">
              <Users className="h-5 w-5 text-blue-600" />
            </div>
          </CardContent>
          {employeeCount.error && (
            <CardFooter>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldAlert className="h-4 w-4" />
                <span>{employeeCount.error}</span>
              </div>
            </CardFooter>
          )}
          {!employeeCount.error && !employeeCount.loading && (
            <CardFooter>
              <Link to="/admin/employees">
                <Button variant="outline" size="sm" className="w-full">
                  View All Employees <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </Link>
            </CardFooter>
          )}
        </Card>
      </div>

      {/* Recent Audit Activity */}
      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-6">
          <Card>
            <CardHeader
              title="Recent Audit Activity"
              description={
                recentAuditLogs.error
                  ? `Unable to load: ${recentAuditLogs.error}`
                  : recentAuditLogs.loading
                  ? "Loading audit activity..."
                  : recentAuditLogs.data?.length === 0
                  ? "No recent audit activity."
                  : "Most recent system audit events."
              }
            />
            <CardContent>
              {recentAuditLogs.loading ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <List className="mb-3 h-5 w-5 animate-spin text-muted-foreground" />
                  <p className="text-xs text-muted-foreground mt-1">
                    Loading recent audit activity...
                  </p>
                </div>
              ) : recentAuditLogs.error ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <ShieldAlert className="mb-3 h-8 w-8 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    Unable to load audit activity
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {recentAuditLogs.error}
                  </p>
                </div>
              ) : recentAuditLogs.data?.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <FileText className="mb-3 h-8 w-8 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    No audit activity
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    There are no recent audit events to display.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {(recentAuditLogs.data ?? []).map((log) => (
                    <div
                      key={log.audit_log_id}
                      className="flex items-center justify-between p-3 rounded-lg border border-border bg-background cursor-pointer"
                      onClick={() => navigate("/admin/audit-logs")}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 p-1.5 rounded-md bg-muted/50">
                          <FileText className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">
                            {log.action}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {log.actor_name ?? "Unknown actor"}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {log.entity_type}{log.entity_id ? ` · ${log.entity_id}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <Badge variant="secondary" className="mb-1">
                          {log.entity_type}
                        </Badge>
                        <p className="text-xs font-medium text-foreground">
                          {log.actor_role ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <DateDisplay date={log.created_at} />
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
            {!recentAuditLogs.error && !recentAuditLogs.loading && (
              <CardFooter>
                <Link to="/admin/audit-logs">
                  <Button variant="outline" size="sm" className="w-full">
                    View All Audit Logs <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </Link>
              </CardFooter>
            )}
          </Card>
        </div>

        {/* Recent Failed Attempts */}
        <div className="md:col-span-6">
          <Card>
            <CardHeader
              title="Recent Failed Attempts"
              description={
                recentFailedAttempts.error
                  ? `Unable to load: ${recentFailedAttempts.error}`
                  : recentFailedAttempts.loading
                  ? "Loading failed attempts..."
                  : recentFailedAttempts.data?.length === 0
                  ? "No recent failed attempts."
                  : "Most recent failed login and financial transaction attempts."
              }
            />
            <CardContent>
              {recentFailedAttempts.loading ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <ShieldAlert className="mb-3 h-5 w-5 animate-spin text-muted-foreground" />
                  <p className="text-xs text-muted-foreground mt-1">
                    Loading recent failed attempts...
                  </p>
                </div>
              ) : recentFailedAttempts.error ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <ShieldAlert className="mb-3 h-8 w-8 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    Unable to load failed attempts
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {recentFailedAttempts.error}
                  </p>
                </div>
              ) : recentFailedAttempts.data?.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <ShieldAlert className="mb-3 h-8 w-8 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    No failed attempts
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    There are no recent failed attempts to display.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {(recentFailedAttempts.data ?? []).map((attempt) => (
                    <div
                      key={attempt.failed_attempt_id}
                      className="flex items-center justify-between p-3 rounded-lg border border-border bg-background cursor-pointer"
                      onClick={() => navigate("/admin/failed-attempts")}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 p-1.5 rounded-md bg-muted/50">
                          <ShieldAlert className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">
                            {attempt.attempt_type}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {attempt.user_name ?? "Unknown user"}
                          </p>
                          <p className="text-xs text-muted-foreground line-clamp-1 truncate">
                            {attempt.failure_reason}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <Badge variant={attemptTypeVariant(attempt.attempt_type)} className="mb-1">
                          {attempt.attempt_type}
                        </Badge>
                        <p className="text-xs font-medium text-foreground">
                          {attempt.attempted_amount ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <DateDisplay date={attempt.created_at} />
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
            {!recentFailedAttempts.error && !recentFailedAttempts.loading && (
              <CardFooter>
                <Link to="/admin/failed-attempts">
                  <Button variant="outline" size="sm" className="w-full">
                    View All Failed Attempts <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </Link>
              </CardFooter>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
