import {
  LayoutDashboard,
  ShieldUser,
  Banknote,
  Plus,
  List,
} from "lucide-react"
import type { SidebarItem } from "../shared/LayoutShell"
import { LayoutShell } from "../shared/LayoutShell"
import type { User } from "../../types"

const sidebarItems: SidebarItem[] = [
  { label: "Dashboard", href: "/employee/dashboard", icon: LayoutDashboard },
  { label: "Customers", href: "/employee/customers", icon: ShieldUser },
  { label: "Accounts", href: "/employee/accounts", icon: Banknote },
  { label: "Open Account", href: "/employee/accounts/open", icon: Plus },
  { label: "Deposits", href: "/employee/transactions/deposits", icon: Banknote },
  { label: "Withdrawals", href: "/employee/transactions/withdrawals", icon: Banknote },
  { label: "Transactions", href: "/employee/transactions", icon: List },
]

export function EmployeeLayout({ user }: { user: User | null }) {
  return <LayoutShell sidebarItems={sidebarItems} user={user} />
}
