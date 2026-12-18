import { LayoutDashboard, Users } from "lucide-react"
import type { SidebarItem } from "../shared/LayoutShell"
import { LayoutShell } from "../shared/LayoutShell"
import type { User } from "../../types"

const sidebarItems: SidebarItem[] = [
  { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Employees", href: "/admin/employees", icon: Users },
]

export function AdminLayout({ user }: { user: User | null }) {
  return <LayoutShell sidebarItems={sidebarItems} user={user} />
}
