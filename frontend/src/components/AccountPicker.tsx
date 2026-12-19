import { useCallback, useEffect, useRef, useState } from "react"
import { Search, CreditCard, RefreshCw, X } from "lucide-react"
import { Button } from "./ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "./ui/Card"
import { Badge } from "./ui/Badge"
import { Input } from "./ui/Input"
import { Money } from "./ui/Money"
import { DateDisplay } from "./ui/DateDisplay"
import { accountsService } from "../services/accounts.service"
import { customersService } from "../services/customers.service"
import type { Account } from "../types"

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

interface AccountPickerProps {
  label?: string
  value: string | null
  onChange: (accountId: string | null) => void
  disabled?: boolean
  error?: string
  helperText?: string
}

const MAX_RESULTS = 10
const PAGE_SIZE = 50

export function AccountPicker({
  label = "Account",
  value,
  onChange,
  disabled = false,
  error,
  helperText,
}: AccountPickerProps) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<Account[]>([])
  const [selected, setSelected] = useState<Account | null>(null)
  const [selectedCustomerName, setSelectedCustomerName] = useState<string | null>(null)
  const [searchLoading, setSearchLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadSelectedAccount = useCallback(
    async (accountId: string) => {
      try {
        const account = await accountsService.get(accountId)
        setSelected(account)
        try {
          const customer = await customersService.get(account.customer_id)
          setSelectedCustomerName(customer.full_name)
        } catch {
          setSelectedCustomerName(null)
        }
      } catch {
        setSelected(null)
        setSelectedCustomerName(null)
      }
    },
    [],
  )

  useEffect(() => {
    if (!value) {
      setSelected(null)
      setSelectedCustomerName(null)
      return
    }
    loadSelectedAccount(value)
  }, [value, loadSelectedAccount])

  const handleSearch = useCallback(
    async (term: string) => {
      setQuery(term)
      const trimmed = term.trim()
      if (!trimmed) {
        setResults([])
        return
      }
      setSearchLoading(true)
      try {
        const params: Record<string, unknown> = {
          page: 1,
          page_size: PAGE_SIZE,
          order: "desc",
        }
        const isNumeric = /^\d+$/.test(trimmed)
        if (isNumeric) {
          params.customer_id = trimmed
        }
        const result = await accountsService.list(params)
        let items = result.items
        if (!isNumeric) {
          const t = trimmed.toLowerCase()
          items = items.filter(
            (account) =>
              account.account_number.toLowerCase().includes(t) ||
              account.customer_id.toLowerCase().includes(t),
          )
        }
        setResults(items.slice(0, MAX_RESULTS))
      } catch {
        setResults([])
      } finally {
        setSearchLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
    }
    debounceRef.current = setTimeout(() => {
      handleSearch(query)
      setOpen(true)
    }, 250)
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current)
      }
    }
  }, [query, handleSearch])

  const selectAccount = useCallback(
    (account: Account) => {
      setResults([])
      setOpen(false)
      setQuery("")
      setSelected(account)
      customersService
        .get(account.customer_id)
        .then((customer) => setSelectedCustomerName(customer.full_name))
        .catch(() => setSelectedCustomerName(null))
      onChange(account.account_id)
    },
    [onChange],
  )

  const clearSelection = useCallback(() => {
    setSelected(null)
    setSelectedCustomerName(null)
    setQuery("")
    setResults([])
    setOpen(false)
    onChange(null)
  }, [onChange])

  const accountStatusLabel = (status: Account["status"]) =>
    status.charAt(0).toUpperCase() + status.slice(1).toLowerCase()

  return (
    <div className="space-y-3">
      {selected && (
        <Card>
          <CardHeader title="Selected Account" />
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Account Number
                </p>
                <p className="text-sm font-medium text-foreground font-mono">
                  {selected.account_number}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Customer
                </p>
                <p className="text-sm font-medium text-foreground">
                  {selectedCustomerName ?? selected.customer_id}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Customer ID
                </p>
                <p className="text-sm text-foreground font-mono">
                  {selected.customer_id}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Account ID
                </p>
                <p className="text-sm text-foreground font-mono">
                  {selected.account_id}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Account Type
                </p>
                <p className="text-sm text-foreground">
                  {selected.account_type.name}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Balance
                </p>
                <p className="text-sm font-medium text-foreground">
                  <Money amount={selected.balance} />
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Status
                </p>
                <Badge variant={accountStatusVariant(selected.status)}>
                  {accountStatusLabel(selected.status)}
                </Badge>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Opened At
                </p>
                <p className="text-sm text-foreground">
                  <DateDisplay date={selected.opened_at} />
                </p>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={clearSelection}
              disabled={disabled}
            >
              <X className="h-4 w-4 mr-2" />
              Change account
            </Button>
          </CardFooter>
        </Card>
      )}

      {!disabled && (
        <>
          <label className="text-sm font-medium text-foreground block mb-1">
            {label}
          </label>
          <div className="relative">
            <Input
              id="account-picker-input"
              type="text"
              value={query}
              onChange={(e) => {
                setOpen(true)
                setQuery(e.target.value)
              }}
              onFocus={() => setOpen(true)}
              placeholder="Search by account number or customer ID"
              disabled={disabled}
              error={error}
              helperText={
                helperText ??
                  "Select an account instead of typing the internal Account ID"
              }
              leftIcon={<Search className="h-4 w-4 text-muted-foreground" />}
            />
            {searchLoading && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin">
                <RefreshCw className="h-4 w-4 text-muted-foreground" />
              </div>
            )}
          </div>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          {open && query.trim() && (
            <ul
              className="max-h-60 overflow-y-auto border border-input rounded-md bg-background shadow-sm z-10 mt-1"
              role="listbox"
            >
              {results.length === 0 ? (
                <li
                  className="px-3 py-2 text-sm text-muted-foreground"
                  role="none"
                >
                  No matching accounts
                </li>
              ) : (
                results.map((account) => (
                  <li
                    key={account.account_id}
                    className="px-3 py-2 text-sm cursor-pointer hover:bg-accent transition-colors role=option"
                    onClick={() => selectAccount(account)}
                  >
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-muted-foreground" />
                      <span className="font-mono">{account.account_number}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Customer ID: {account.customer_id}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {account.account_type.name} &bull;
                      <Money amount={account.balance} />
                    </p>
                  </li>
                ))
              )}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
