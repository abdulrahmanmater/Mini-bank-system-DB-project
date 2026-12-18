import { LayoutDashboard, Users, FileText, ScrollText, ShieldAlert } from "lucide-react"
import type { SidebarItem } from "../shared/LayoutShell"
import { LayoutShell } from "../shared/LayoutShell"
import type { User } from "../../types"

const sidebarItems: SidebarItem[] = [
  { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Employees", href: "/admin/employees", icon: Users },
  { label: "Audit Logs", href: "/admin/audit-logs", icon: FileText },
  { label: "Journal Entries", href: "/admin/journal-entries", icon: ScrollText },
  { label: "Failed Attempts", href: "/admin/failed-attempts", icon: ShieldAlert },
]

export function AdminLayout({ user }: { user: User | null }) {
  return <LayoutShell sidebarItems={sidebarItems} user={user} />
}
