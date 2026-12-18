import * as React from "react"
import { cn } from "../../utils/cn"

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "success" | "warning" | "danger" | "info" | "secondary"
}

const variants = {
  default: "border border-primary text-primary bg-primary/10",
  success: "border border-green-600 text-green-600 bg-green-50",
  warning: "border border-amber-600 text-amber-600 bg-amber-50",
  danger: "border border-destructive text-destructive bg-destructive/10",
  info: "border border-blue-600 text-blue-600 bg-blue-50",
  secondary: "border border-input text-muted-foreground bg-muted",
}

export function Badge({
  className,
  variant = "default",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
        variants[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  )
}
