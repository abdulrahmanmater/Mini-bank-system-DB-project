import { LayoutDashboard, ShieldUser } from "lucide-react"
import type { SidebarItem } from "../shared/LayoutShell"
import { LayoutShell } from "../shared/LayoutShell"
import type { User } from "../../types"

const sidebarItems: SidebarItem[] = [
  { label: "Dashboard", href: "/employee/dashboard", icon: LayoutDashboard },
  { label: "Customers", href: "/employee/customers", icon: ShieldUser },
]

export function EmployeeLayout({ user }: { user: User | null }) {
  return <LayoutShell sidebarItems={sidebarItems} user={user} />
}
