import {
  LayoutDashboard,
  Banknote,
  List,
  FileText,
  Send,
  Users,
} from "lucide-react"
import type { SidebarItem } from "../shared/LayoutShell"
import { LayoutShell } from "../shared/LayoutShell"
import type { User } from "../../types"

const sidebarItems: SidebarItem[] = [
  { label: "Dashboard", href: "/customer/dashboard", icon: LayoutDashboard },
  { label: "My Accounts", href: "/customer/accounts", icon: Banknote },
  { label: "Transactions", href: "/customer/transactions", icon: List },
  { label: "Statements", href: "/customer/statements", icon: FileText },
  { label: "Transfers", href: "/customer/transfers", icon: Send },
  { label: "Beneficiaries", href: "/customer/beneficiaries", icon: Users },
]

export function CustomerLayout({ user }: { user: User | null }) {
  return <LayoutShell sidebarItems={sidebarItems} user={user} />
}
