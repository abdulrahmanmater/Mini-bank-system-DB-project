import * as React from "react"
import { Clock, DollarSign, RefreshCw } from "lucide-react"
import { cn } from "../../utils/cn"

interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
}

export function EmptyState({
  className,
  icon,
  title,
  description,
  action,
  ...props
}: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center py-12 px-4", className)} {...props}>
      <div className="flex flex-col items-center justify-center w-full">
        {icon || (
          <DollarSign className="mb-4 h-12 w-12 text-muted-foreground" />
        )}
        <h3 className="mb-2 text-lg font-semibold text-foreground">{title}</h3>
        {description && (
          <p className="max-w-sm text-muted-foreground">{description}</p>
        )}
        {action && <div className="mt-6">{action}</div>}
      </div>
    </div>
  )
}

export function EmptyAccounts() {
  return (
    <EmptyState
      icon={<DollarSign className="mb-4 h-12 w-12 text-muted-foreground" />}
      title="No accounts found"
      description="You don't have any bank accounts yet. Contact bank staff to open an account."
    />
  )
}

export function EmptyTransactions() {
  return (
    <EmptyState
      icon={<Clock className="mb-4 h-12 w-12 text-muted-foreground" />}
      title="No transactions found"
      description="There are no transactions matching your filters."
    />
  )
}

export function LoadingState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
      <RefreshCw className="mb-3 h-5 w-5 animate-spin" />
      <p className="text-sm">Loading...</p>
    </div>
  )
}
