import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "./Button"

interface PaginationProps {
  page: number
  page_size: number
  total_items: number
  total_pages: number
  onPageChange: (page: number) => void
}

export function Pagination({
  page,
  total_items,
  total_pages,
  onPageChange,
}: PaginationProps) {
  if (total_pages <= 1) {
    return null
  }

  const goToPage = (nextPage: number) => {
    if (nextPage < 1 || nextPage > total_pages) return
    onPageChange(nextPage)
  }

  return (
    <div className="flex flex-col sm:flex-sm-row sm:items-center sm:justify-between gap-4 mt-6">
      <div className="text-xs text-muted-foreground">
        Showing <strong>{total_items}</strong> item{total_items !== 1 ? "s" : ""}
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => goToPage(page - 1)}
          disabled={page <= 1}
        >
          <ChevronLeft className="h-4 w-4 mr-2" />
          Previous
        </Button>
        <span className="px-2 text-xs text-muted-foreground">
          Page {page} of {total_pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => goToPage(page + 1)}
          disabled={page >= total_pages}
        >
          Next
          <ChevronRight className="h-4 w-4 ml-2" />
        </Button>
      </div>
    </div>
  )
}
