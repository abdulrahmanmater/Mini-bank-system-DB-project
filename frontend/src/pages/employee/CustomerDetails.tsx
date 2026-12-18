import { useCallback, useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, ShieldAlert, UserMinus, UserCheck, UserX } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Input } from "../../components/ui/Input"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { customersService } from "../../services/customers.service"
import type { CustomerDetails, CustomerApprovalStatus, UpdateCustomerStatusBody } from "../../types"

type ReviewAction = "APPROVED" | "REJECTED"

interface ReviewDialogState {
  open: boolean
  action: ReviewAction | null
}

interface SuspendReactivateDialogState {
  open: boolean
  action: "SUSPENDED" | "ACTIVE" | null
  reason: string
}

export function CustomerDetails() {
  const { customerId } = useParams<{ customerId: string }>()
  const navigate = useNavigate()
  const [customer, setCustomer] = useState<CustomerDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [reviewDialog, setReviewDialog] = useState<ReviewDialogState>({
    open: false,
    action: null,
  })
  const [suspendDialog, setSuspendDialog] = useState<SuspendReactivateDialogState>({
    open: false,
    action: null,
    reason: "",
  })
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)

  const loadCustomer = useCallback(async () => {
    if (!customerId) return
    setLoading(true)
    setError(null)
    try {
      const result = await customersService.get(customerId)
      setCustomer(result.customer)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load customer details.")
    } finally {
      setLoading(false)
    }
  }, [customerId])

  useEffect(() => {
    loadCustomer()
  }, [loadCustomer])

  const refreshCustomer = useCallback(async () => {
    if (!customerId) return
    setLoading(true)
    try {
      const result = await customersService.get(customerId)
      setCustomer(result.customer)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh customer details.")
    } finally {
      setLoading(false)
    }
  }, [customerId])

  const handleReview = async (action: ReviewAction) => {
    if (!customerId) return
    setSubmitting(true)
    setReviewError(null)
    try {
      await customersService.approveReject(customerId, { approval_status: action })
      setReviewDialog({ open: false, action: null })
      await refreshCustomer()
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : `Failed to ${action.toLowerCase()} customer.`,
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleSuspendReactivate = async (
    action: "SUSPENDED" | "ACTIVE",
    reason: string,
  ) => {
    if (!customerId) return
    setSubmitting(true)
    setStatusError(null)
    try {
      const body: UpdateCustomerStatusBody =
        action === "SUSPENDED"
          ? { status: "SUSPENDED", reason }
          : { status: "ACTIVE", reason: reason.trim() || undefined }
      await customersService.suspendReactivate(customerId, body)
      setSuspendDialog({ open: false, action: null, reason: "" })
      await refreshCustomer()
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : `Failed to ${action.toLowerCase()} customer.`,
      )
    } finally {
      setSubmitting(false)
    }
  }

  const canReview = customer?.approval_status === "PENDING"
  const canSuspend = customer?.status === "ACTIVE"
  const canReactivate = customer?.status === "SUSPENDED"

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <ShieldAlert className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading customer details...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Alert variant="error" title="Unable to load customer">
            {error}
          </Alert>
          <Button
            variant="outline"
            onClick={() => navigate("/employee/customers")}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Customers
          </Button>
        </div>
      </div>
    )
  }

  if (!customer) {
    return null
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/employee/customers")}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Customers
          </Button>
          <h2 className="text-2xl font-bold tracking-tight mt-4">
            Customer Details
          </h2>
          <p className="text-muted-foreground mt-1">
            Customer ID: {customer.customer_id}
          </p>
        </div>
      </div>

      {error && <Alert variant="error" title="Error">{error}</Alert>}

      <Card>
        <CardHeader title="Profile" />
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Full Name</p>
              <p className="text-sm text-foreground">{customer.full_name}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Email</p>
              <p className="text-sm text-foreground">{customer.email}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Phone</p>
              <p className="text-sm text-foreground">{customer.phone}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Role</p>
              <p className="text-sm text-foreground capitalize">{customer.role}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">National ID</p>
              <p className="text-sm text-foreground">{customer.national_id}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Date of Birth</p>
              <p className="text-sm text-foreground">
                <DateDisplay date={customer.date_of_birth} />
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Address</p>
              <p className="text-sm text-foreground">{customer.address}</p>
            </div>
            <div className="md:col-span-2">
              <p className="text-xs font-medium text-muted-foreground">Approval Status</p>
              <Badge variant={approvalStatusVariant(customer.approval_status)}>
                {customer.approval_status}
              </Badge>
            </div>
            <div className="md:col-span-2">
              <p className="text-xs font-medium text-muted-foreground">Account Status</p>
              <Badge variant={userStatusVariant(customer.status)}>
                {customer.status}
              </Badge>
            </div>
          </div>
          {customer.reviewed_by || customer.reviewed_at ? (
            <div className="pt-4 border-t border-border">
              <p className="text-xs font-medium text-muted-foreground">Review Metadata</p>
              <div className="grid gap-2 md:grid-cols-2 mt-2">
                {customer.reviewed_by && (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      Reviewed By
                    </p>
                    <p className="text-sm text-foreground">{customer.reviewed_by}</p>
                  </>
                )}
                {customer.reviewed_at && (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      Reviewed At
                    </p>
                    <p className="text-sm text-foreground">
                      <DateDisplay date={customer.reviewed_at ?? undefined} />
                    </p>
                  </>
                )}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {canReview && (
          <Card>
            <CardHeader
              title="Approve / Reject Application"
              description="Only pending customers can be reviewed."
            />
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Select a decision for this customer&apos;s application.
              </p>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setReviewDialog({ open: true, action: "APPROVED" })}
                  disabled={submitting}
                >
                  <UserCheck className="h-4 w-4 mr-2" />
                  Approve
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setReviewDialog({ open: true, action: "REJECTED" })}
                  disabled={submitting}
                >
                  <UserX className="h-4 w-4 mr-2" />
                  Reject
                </Button>
              </div>
              {reviewError && <Alert variant="error">{reviewError}</Alert>}
            </CardContent>
          </Card>
        )}

        {canSuspend && (
          <Card>
            <CardHeader
              title="Suspend Customer"
              description="Requires a reason (1-255 characters)."
            />
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Suspend this customer&apos;s account. This will invalidate their session.
              </p>
              <div className="flex flex-col gap-2">
                <Input
                  id="suspend-reason"
                  placeholder="Reason for suspension"
                  value={suspendDialog.reason}
                  onChange={(e) =>
                    setSuspendDialog((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  error={statusError ?? undefined}
                />
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() =>
                    setSuspendDialog({ open: true, action: "SUSPENDED", reason: suspendDialog.reason })
                  }
                  disabled={submitting || !suspendDialog.reason.trim()}
                >
                  <UserMinus className="h-4 w-4 mr-2" />
                  Confirm Suspension
                </Button>
              </div>
              {statusError && <Alert variant="error">{statusError}</Alert>}
            </CardContent>
          </Card>
        )}

        {canReactivate && (
          <Card>
            <CardHeader
              title="Reactivate Customer"
              description="Reason is optional."
            />
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Reactivate this customer&apos;s account. The customer must log in again.
              </p>
              <div className="flex flex-col gap-2">
                <Input
                  id="reactivate-reason"
                  placeholder="Reason for reactivation (optional)"
                  value={suspendDialog.reason}
                  onChange={(e) =>
                    setSuspendDialog((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  error={statusError ?? undefined}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setSuspendDialog({ open: true, action: "ACTIVE", reason: suspendDialog.reason })
                  }
                  disabled={submitting}
                >
                  <UserCheck className="h-4 w-4 mr-2" />
                  Confirm Reactivation
                </Button>
              </div>
              {statusError && <Alert variant="error">{statusError}</Alert>}
            </CardContent>
          </Card>
        )}

        {!canReview && !canSuspend && !canReactivate && (
          <Card>
            <CardHeader title="No Actions Available" />
            <CardContent>
              <p className="text-sm text-muted-foreground">
                This customer cannot be reviewed or have their status changed at this time.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Review confirmation dialog */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        aria-hidden={!reviewDialog.open ? "true" : undefined}
      >
        {reviewDialog.open && (
          <>
            <div
              className="fixed inset-0 bg-black/20 backdrop-blur-sm"
              onClick={() => setReviewDialog({ open: false, action: null })}
            />
            <Card className="relative w-full max-w-md mx-4">
              <CardHeader
                title={`Confirm ${
                  reviewDialog.action ?? "action"
                }`}
              />              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Are you sure you want to{" "}
                  {reviewDialog.action?.toLowerCase() ?? "action"}
                  this customer&apos;s application?
                  This action cannot be undone through this interface.
                </p>
              </CardContent>
              <CardFooter className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setReviewDialog({ open: false, action: null })}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    if (reviewDialog.action) {
                      handleReview(reviewDialog.action)
                    }
                  }}
                  disabled={submitting || !reviewDialog.action}
                >
                  {submitting ? "Processing..." : `Confirm ${reviewDialog.action}`}
                </Button>
              </CardFooter>
            </Card>
          </>
        )}
      </div>

      {/* Suspend/reactivate confirmation dialog */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        aria-hidden={!suspendDialog.open ? "true" : undefined}
      >
        {suspendDialog.open && (
          <>
            <div
              className="fixed inset-0 bg-black/20 backdrop-blur-sm"
              onClick={() => setSuspendDialog({ open: false, action: null, reason: "" })}
            />
            <Card className="relative w-full max-w-md mx-4">
              <CardHeader
                title={`Confirm ${suspendDialog.action === "SUSPENDED" ? "Suspension" : "Reactivation"}`}
              />
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Are you sure you want to{" "}
                  {suspendDialog.action === "SUSPENDED" ? "suspend" : "reactivate"}
                  this customer?
                </p>
                {suspendDialog.action === "SUSPENDED" && (
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-muted-foreground">
                      Reason
                    </label>
                    <p className="text-sm text-foreground">
                      {suspendDialog.reason || "—"}
                    </p>
                  </div>
                )}
              </CardContent>
              <CardFooter className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSuspendDialog({ open: false, action: null, reason: "" })
                  }
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    if (suspendDialog.action) {
                      handleSuspendReactivate(suspendDialog.action, suspendDialog.reason)
                    }
                  }}
                  disabled={
                    submitting ||
                    !suspendDialog.action ||
                    (suspendDialog.action === "SUSPENDED" && !suspendDialog.reason.trim())
                  }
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
