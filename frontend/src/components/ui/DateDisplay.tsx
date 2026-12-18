import * as React from "react"
import { cn } from "../../utils/cn"

interface DateProps extends React.HTMLAttributes<HTMLTimeElement> {
  date: string | Date | null | undefined
  showTime?: boolean
}

export function DateDisplay({ className, date, showTime = false, ...props }: DateProps) {
  if (!date) {
    return <span className={cn("text-muted-foreground", className)} {...props}>—</span>
  }

  const d = new Date(date)
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
  }
  if (showTime) {
    options.hour = "2-digit"
    options.minute = "2-digit"
  }

  return (
    <time
      dateTime={d.toISOString()}
      className={cn("text-sm text-muted-foreground font-mono", className)}
      {...props}
    >
      {d.toLocaleDateString(undefined, options)}
    </time>
  )
}
