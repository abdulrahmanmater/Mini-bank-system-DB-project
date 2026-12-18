import * as React from "react"
import { cn } from "../../utils/cn"

interface Column<T> {
  key: string
  header: string
  cell?: (value: unknown, row: T) => React.ReactNode
  className?: string
  headerClassName?: string
}

interface TableProps<T> {
  columns: Column<T>[]
  data: T[]
  className?: string
  rowKey?: (row: T) => string
}

export function Table<T>({
  columns,
  data,
  className,
  rowKey,
}: TableProps<T>) {
  if (data.length === 0) {
    return null
  }

  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full text-sm text-left">
        <thead>
          <tr className="border-b border-border">
            {columns.map((column) => (
              <th
                key={column.key}
                className={cn(
                  "px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider",
                  column.headerClassName,
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, index) => (
            <tr
              key={rowKey ? rowKey(row) : String(index)}
              className="border-b border-border hover:bg-muted/50 transition-colors"
            >
              {columns.map((column) => {
                const value = (row as unknown as Record<string, unknown>)[
                  column.key
                ]
                return (
                  <td
                    key={column.key}
                    className={cn("px-4 py-3", column.className)}
                  >
                    {column.cell ? column.cell(value, row) : (
                      <span className="text-foreground">
                        {value == null ? "—" : String(value)}
                      </span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
