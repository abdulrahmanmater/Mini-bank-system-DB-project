import { useCallback, useEffect, useState } from "react"
import { Plus, Trash2, Edit3, Banknote, Users } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Input } from "../../components/ui/Input"
import {
  Card,
  CardContent,
  CardHeader,
} from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { beneficiariesService } from "../../services/beneficiaries.service"

interface BeneficiaryItem {
  beneficiary_id: string
  beneficiary_account_number: string
  beneficiary_account_id: string
  nickname: string | null
  beneficiary_customer_name: string | null
  created_at: string
}

interface BeneficiaryFormData {
  beneficiary_account_id: string
  nickname: string
}

const INITIAL_FORM: BeneficiaryFormData = {
  beneficiary_account_id: "",
  nickname: "",
}

export function Beneficiaries() {
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [formMode, setFormMode] = useState<"add" | "edit" | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<BeneficiaryFormData>({ ...INITIAL_FORM })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof BeneficiaryFormData, string>>
  >({})
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  const loadBeneficiaries = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await beneficiariesService.list({ page_size: 100 })
      setBeneficiaries(
        result.items.map((b) => ({
          beneficiary_id: b.beneficiary_id,
          beneficiary_account_number: b.beneficiary_account_number,
          beneficiary_account_id: b.beneficiary_account_id,
          nickname: b.nickname,
          beneficiary_customer_name: (b as { beneficiary_customer_name?: string | null })
            .beneficiary_customer_name ?? null,
          created_at: b.created_at,
        })),
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load beneficiaries.",
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadBeneficiaries()
  }, [loadBeneficiaries])

  const handleChange = (
    key: keyof BeneficiaryFormData,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
    setFormError(null)
  }

  const cancelForm = () => {
    setFormMode(null)
    setEditingId(null)
    setForm({ ...INITIAL_FORM })
    setFormError(null)
    setFieldErrors({})
  }

  const handleAddSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)
    setFieldErrors({})

    const body = {
      beneficiary_account_id: form.beneficiary_account_id,
      nickname: form.nickname || undefined,
    }

    setSubmitting(true)
    try {
      await beneficiariesService.create(body)
      setFormMode(null)
      setForm({ ...INITIAL_FORM })
      setFieldErrors({})
      await loadBeneficiaries()
    } catch (err) {
      setSubmitting(false)
      if (err instanceof Error && "status" in err) {
        const status = (err as { status: number }).status
        const apiErr = err as {
          status: number
          message: string
          errors?: Array<{ field: string; message: string }>
        }

        if (status === 400 && apiErr.errors) {
          for (const issue of apiErr.errors) {
            const field = issue.field.replace("body.", "") as keyof BeneficiaryFormData
            if (field in INITIAL_FORM) {
              setFieldErrors((prev) => ({ ...prev, [field]: issue.message }))
            }
          }
          setFormError(apiErr.message || "Invalid beneficiary details.")
          return
        }

        if (status === 409) {
          setFormError(apiErr.message || "This account is already saved as a beneficiary.")
          return
        }

        if (status === 404) {
          setFormError(apiErr.message || "The target account was not found.")
          return
        }

        setFormError(apiErr.message || `Failed to add beneficiary (${status}).`)
        return
      }

      setFormError(err instanceof Error ? err.message : "Failed to add beneficiary.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleEditSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)
    setFieldErrors({})

    if (!editingId) return

    const body = {
      nickname: form.nickname || null,
    }

    setSubmitting(true)
    try {
      await beneficiariesService.update(editingId, body)
      setFormMode(null)
      setEditingId(null)
      setForm({ ...INITIAL_FORM })
      setFieldErrors({})
      await loadBeneficiaries()
    } catch (err) {
      setSubmitting(false)
      if (err instanceof Error && "status" in err) {
        const status = (err as { status: number }).status
        const apiErr = err as {
          status: number
          message: string
          errors?: Array<{ field: string; message: string }>
        }

        if (status === 400 && apiErr.errors) {
          for (const issue of apiErr.errors) {
            const field = issue.field.replace("body.", "") as keyof BeneficiaryFormData
            if (field in INITIAL_FORM) {
              setFieldErrors((prev) => ({ ...prev, [field]: issue.message }))
            }
          }
          setFormError(apiErr.message || "Invalid nickname.")
          return
        }

        if (status === 404) {
          setFormError(apiErr.message || "Beneficiary not found.")
          return
        }

        setFormError(apiErr.message || `Failed to update beneficiary (${status}).`)
        return
      }

      setFormError(err instanceof Error ? err.message : "Failed to update beneficiary.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (beneficiaryId: string) => {
    setDeleteConfirm(null)
    setDeletingId(beneficiaryId)
    try {
      await beneficiariesService.delete(beneficiaryId)
      await loadBeneficiaries()
    } catch (err) {
      if (err instanceof Error && "status" in err) {
        const status = (err as { status: number }).status
        if (status === 404) {
          setError("Beneficiary not found.")
        } else {
          setError(err.message || "Failed to delete beneficiary.")
        }
      } else {
        setError(err instanceof Error ? err.message : "Failed to delete beneficiary.")
      }
    } finally {
      setDeletingId(null)
    }
  }

  const confirmDelete = (beneficiaryId: string) => {
    setDeleteConfirm(beneficiaryId)
  }

  const cancelDelete = () => {
    setDeleteConfirm(null)
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Users className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading beneficiaries...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Beneficiaries</h2>
          <p className="text-muted-foreground mt-1">
            Saved account shortcuts for faster transfers.
          </p>
        </div>
        <Button
          onClick={() => {
            setFormMode("add")
            setEditingId(null)
            setForm({ ...INITIAL_FORM })
            setFormError(null)
            setFieldErrors({})
          }}
        >
          <Plus className="h-4 w-4 mr-2" />
          Add Beneficiary
        </Button>
      </div>

      {error && (
        <Alert variant="error" title="Unable to load beneficiaries">
          {error}
        </Alert>
      )}

      {/* Add / Edit form */}
      {formMode && (
        <Card>
          <CardHeader
            title={formMode === "add" ? "Add Beneficiary" : "Edit Beneficiary"}
            description={
              formMode === "add"
                ? "Save an account as a beneficiary for faster transfers. You can only save another customer's active account."
                : "Update the nickname for this saved beneficiary."
            }
          />
          <CardContent>
            {formError && (
              <Alert variant="error" title="Operation failed">
                {formError}
              </Alert>
            )}
            <form onSubmit={formMode === "add" ? handleAddSubmit : handleEditSubmit} className="space-y-4">
              <div className="flex flex-col gap-1">
                <label htmlFor="beneficiary-account-id" className="text-sm font-medium text-foreground">
                  Beneficiary Account ID
                </label>
                <Input
                  id="beneficiary-account-id"
                  type="text"
                  placeholder="e.g. 77"
                  value={form.beneficiary_account_id}
                  onChange={(e) => handleChange("beneficiary_account_id", e.target.value)}
                  disabled={submitting || formMode === "edit"}
                  error={fieldErrors.beneficiary_account_id}
                />
                <p className="text-xs text-muted-foreground">
                  The ID of the beneficiary account (not the account number).
                </p>
                {fieldErrors.beneficiary_account_id && (
                  <p className="text-sm text-destructive" role="alert">
                    {fieldErrors.beneficiary_account_id}
                  </p>
                )}
              </div>

              {formMode === "add" && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="nickname" className="text-sm font-medium text-foreground">
                    Nickname (optional)
                  </label>
                  <Input
                    id="nickname"
                    type="text"
                    placeholder="e.g. Rent recipient"
                    value={form.nickname}
                    onChange={(e) => handleChange("nickname", e.target.value)}
                    disabled={submitting}
                    error={fieldErrors.nickname}
                    helperText="Up to 50 characters"
                    maxLength={50}
                  />
                  {fieldErrors.nickname && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.nickname}
                    </p>
                  )}
                </div>
              )}

              {formMode === "edit" && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="nickname" className="text-sm font-medium text-foreground">
                    Nickname
                  </label>
                  <Input
                    id="nickname"
                    type="text"
                    value={form.nickname}
                    onChange={(e) => handleChange("nickname", e.target.value)}
                    disabled={submitting}
                    error={fieldErrors.nickname}
                    helperText="Set to empty to clear the nickname. Use null to explicitly clear."
                    maxLength={50}
                  />
                  {fieldErrors.nickname && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.nickname}
                    </p>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  type="button"
                  onClick={cancelForm}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={submitting}
                  disabled={submitting}
                >
                  {formMode === "add" ? "Save Beneficiary" : "Update Nickname"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Beneficiaries list */}
      <Card>
        <CardHeader
          title="Saved Beneficiaries"
          description={
            beneficiaries.length === 0
              ? "You haven't saved any beneficiaries yet. Beneficiaries are optional shortcuts; you can still transfer directly using an account number."
              : undefined
          }
        />
        <CardContent>
          {beneficiaries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Users className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No beneficiaries
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Add a beneficiary to save an account for faster transfers.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {beneficiaries.map((b) => (
                <div
                  key={b.beneficiary_id}
                  className="flex items-center justify-between p-3 rounded-lg border border-border bg-background"
                >
                  <div className="flex items-center gap-3">
                    <Banknote className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {b.nickname || b.beneficiary_account_number}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {b.beneficiary_account_number}
                      </p>
                      {b.beneficiary_customer_name && (
                        <p className="text-xs text-muted-foreground">
                          {b.beneficiary_customer_name}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">
                      {b.created_at}
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setFormMode("edit")
                        setEditingId(b.beneficiary_id)
                        setForm({
                          beneficiary_account_id: b.beneficiary_account_id,
                          nickname: b.nickname ?? "",
                        })
                      }}
                      disabled={submitting || deletingId === b.beneficiary_id}
                    >
                      <Edit3 className="h-4 w-4 mr-1" />
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => confirmDelete(b.beneficiary_id)}
                      disabled={submitting || deletingId === b.beneficiary_id}
                    >
                      <Trash2 className="h-4 w-4 mr-1" />
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete confirmation */}
      {deleteConfirm && (
        <Card className="border-destructive">
          <CardHeader
            className="text-destructive"
            title="Delete Beneficiary"
          />
          <CardContent>
            <p className="text-sm text-foreground">
              Are you sure you want to remove this saved beneficiary? This
              cannot be undone.
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={cancelDelete}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => handleDelete(deleteConfirm!)}
                isLoading={deletingId === deleteConfirm}
                disabled={deletingId === deleteConfirm}
              >
                Delete
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
