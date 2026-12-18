import * as React from "react"
import { cn } from "../../utils/cn"

/**
 * Displays a monetary value stored as a decimal string (e.g. "100.00").
 * Does NOT perform arithmetic; only formats for display.
 */
interface MoneyProps extends React.HTMLAttributes<HTMLSpanElement> {
  amount: string | null | undefined
  currency?: string
  showSign?: boolean
  variant?: "default" | "positive" | "negative" | "muted"
}

export function Money({
  className,
  amount,
  currency = "",
  showSign = false,
  variant = "default",
  ...props
}: MoneyProps) {
  const value = amount ?? "0.00"

  const sign =
    value.startsWith("-")
      ? "-"
      : showSign && !value.startsWith("-")
        ? "+"
        : ""

  const displayValue = value.replace(/^-/, "")

  const variants = {
    default: "text-foreground",
    positive: "text-green-600",
    negative: "text-destructive",
    muted: "text-muted-foreground",
  }

  return (
    <span
      className={cn("font-mono tabular-nums text-sm", variants[variant], className)}
      {...props}
    >
      {currency && <span className="mr-1">{currency}</span>}
      {sign}{displayValue}
    </span>
  )
}
