import { Suspense } from "react"
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom"
import { useAuth } from "../../hooks/useAuth"
import { CustomerLayout } from "../../layouts/CustomerLayout"
import { AdminLayout } from "../../layouts/AdminLayout"
import { EmployeeLayout } from "../../layouts/EmployeeLayout"
import { Login } from "../../pages/auth/Login"
import { Register } from "../../pages/auth/Register"
import { CustomerDashboard } from "../../pages/customer/Dashboard"
import { Accounts } from "../../pages/customer/Accounts"
import { AccountDetails } from "../../pages/customer/AccountDetails"
import { AccountStatement } from "../../pages/customer/AccountStatement"
import { Transactions } from "../../pages/customer/Transactions"
import { TransactionDetails } from "../../pages/customer/TransactionDetails"
import { Transfers } from "../../pages/customer/Transfers"
import { Beneficiaries } from "../../pages/customer/Beneficiaries"
import { AdminDashboard } from "../../pages/admin/Dashboard"
import { Employees } from "../../pages/admin/Employees"
import { EmployeeCreate } from "../../pages/admin/EmployeeCreate"
import { EmployeeDetails } from "../../pages/admin/EmployeeDetails"
import { AuditLogs } from "../../pages/admin/AuditLogs"
import { FailedAttempts } from "../../pages/admin/FailedAttempts"
import { JournalEntries } from "../../pages/admin/JournalEntries"
import { JournalEntryDetails } from "../../pages/admin/JournalEntryDetails"
import { EmployeeDashboard } from "../../pages/employee/Dashboard"
import { Customers as EmployeeCustomers } from "../../pages/employee/Customers"
import { CustomerDetails } from "../../pages/employee/CustomerDetails"
import { AccountDetails as EmployeeAccountDetails } from "../../pages/employee/AccountDetails"
import { Accounts as EmployeeAccounts } from "../../pages/employee/Accounts"
import { OpenAccount } from "../../pages/employee/OpenAccount"
import { Deposits } from "../../pages/employee/Deposits"
import { Withdrawals } from "../../pages/employee/Withdrawals"
import { Transactions as EmployeeTransactions } from "../../pages/employee/Transactions"
import { TransactionDetails as EmployeeTransactionDetails } from "../../pages/employee/TransactionDetails"

function Forbidden() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground">Forbidden</h2>
        <p className="text-muted-foreground mt-2">
          You do not have permission to access this page.
        </p>
      </div>
    </div>
  )
}

/**
 * Renders children only when the user is authenticated with one of the allowed
 * roles. Unauthenticated users are redirected to /login. Authenticated users
 * lacking the required role see a forbidden page.
 */
function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: string[]
  children: React.ReactNode
}) {
  const { user, loading, isAuthenticated } = useAuth()

  if (loading) {
    return null
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />
  }

  if (!allowedRoles.includes(user.role)) {
    return <Forbidden />
  }

  return <>{children}</>
}

export function Router() {
  const { user } = useAuth()

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route
          path="/customer"
          element={
            <RequireRole allowedRoles={["CUSTOMER"]}>
              <CustomerLayout user={user ?? null} />
            </RequireRole>
          }
        >
          <Route index element={<CustomerDashboard />} />
          <Route path="dashboard" element={<CustomerDashboard />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="accounts/:account_id" element={<AccountDetails />} />
          <Route
            path="accounts/:account_id/statement"
            element={<AccountStatement />}
          />
          <Route path="transactions" element={<Transactions />} />
          <Route
            path="transactions/:transaction_id"
            element={<TransactionDetails />}
          />
          <Route path="transfers" element={<Transfers />} />
          <Route path="beneficiaries" element={<Beneficiaries />} />
        </Route>

        <Route
          path="/admin"
          element={
            <RequireRole allowedRoles={["ADMIN"]}>
              <AdminLayout user={user ?? null} />
            </RequireRole>
          }
        >
          <Route index element={<AdminDashboard />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="employees" element={<Employees />} />
          <Route path="employees/create" element={<EmployeeCreate />} />
          <Route path="employees/:employee_id" element={<EmployeeDetails />} />
          <Route path="audit-logs" element={<AuditLogs />} />
          <Route path="journal-entries" element={<JournalEntries />} />
          <Route path="journal-entries/:journal_entry_id" element={<JournalEntryDetails />} />
          <Route path="failed-attempts" element={<FailedAttempts />} />
        </Route>

        <Route
          path="/employee"
          element={
            <RequireRole allowedRoles={["EMPLOYEE"]}>
              <EmployeeLayout user={user ?? null} />
            </RequireRole>
          }
        >
          <Route index element={<EmployeeDashboard />} />
          <Route path="dashboard" element={<EmployeeDashboard />} />
          <Route path="customers" element={<EmployeeCustomers />} />
          <Route path="customers/:customerId" element={<CustomerDetails />} />
          <Route path="accounts" element={<EmployeeAccounts />} />
          <Route path="accounts/:accountId" element={<EmployeeAccountDetails />} />
          <Route path="accounts/open" element={<OpenAccount />} />
          <Route path="transactions/deposits" element={<Deposits />} />
          <Route path="transactions/withdrawals" element={<Withdrawals />} />
          <Route path="transactions" element={<EmployeeTransactions />} />
          <Route path="transactions/:transactionId" element={<EmployeeTransactionDetails />} />
        </Route>

        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default function AppRouter() {
  return (
    <Suspense fallback={null}>
      <Router />
    </Suspense>
  )
}
