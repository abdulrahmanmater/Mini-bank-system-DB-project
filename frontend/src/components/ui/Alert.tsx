import * as React from "react"
import { cn } from "../../utils/cn"

interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "error" | "success" | "info" | "warning"
  title?: string
}

export function Alert({
  className,
  variant = "error",
  title,
  children,
  ...props
}: AlertProps) {
  const base =
    "relative rounded-lg border p-4 [&>svg]:absolute [&>svg]:left-3.5 [&>svg]:top-4 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-current [&>svg+:not(svg)]:pl-8"

  const variants = {
    error:
      "bg-destructive/10 border-destructive/50 text-destructive [&>svg]:text-destructive",
    success:
      "bg-green-50/50 border-green-200 text-green-900 [&>svg]:text-green-600",
    info: "bg-blue-50 border-blue-200 text-blue-900 [&>svg]:text-blue-600",
    warning:
      "bg-amber-50 border-amber-200 text-amber-900 [&>svg]:text-amber-600",
  }

  const icons = {
    error: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth={1.5}
        stroke="currentColor"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
      </svg>
    ),
    success: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth={1.5}
        stroke="currentColor"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
      </svg>
    ),
    info: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth={1.5}
        stroke="currentColor"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    warning: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth={1.5}
        stroke="currentColor"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-2.333-2.694-3.52-4.309-2.65l-2.8 1.4c-1.134.567-.247 2.107.558 3.304L7.658 15c.801 1.195 2.205 1.8 3.542 1.8" />
      </svg>
    ),
  }

  return (
    <div
      className={cn(base, variants[variant], className)}
      role="alert"
      {...props}
    >
      <span className="sr-only">{variant}</span>
      {icons[variant]}
      <div>
        {title && <h3 className="font-semibold">{title}</h3>}
        {children && (
          <p className={cn(title ? "mt-1" : "", "text-sm")}>
            {children}
          </p>
        )}
      </div>
    </div>
  )
}
