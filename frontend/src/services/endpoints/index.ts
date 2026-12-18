export const API_PATHS = {
  auth: {
    login: "/auth/login",
    logout: "/auth/logout",
    me: "/auth/me",
    registerCustomer: "/auth/register/customer",
  },
  customers: {
    list: "/customers",
    byId: (id: string) => `/customers/${id}`,
    approval: (id: string) => `/customers/${id}/approval`,
    status: (id: string) => `/customers/${id}/status`,
  },
  accounts: {
    list: "/accounts",
    byId: (accountId: string) => `/accounts/${accountId}`,
    statement: (accountId: string) => `/accounts/${accountId}/statement`,
    open: "/accounts",
    statusChange: (accountId: string) => `/accounts/${accountId}/status`,
  },
  transactions: {
    list: "/transactions",
    byId: (transactionId: string) => `/transactions/${transactionId}`,
    transfer: "/transactions/transfers",
    deposit: "/transactions/deposits",
    withdrawal: "/transactions/withdrawals",
    reversal: (transactionId: string) => `/transactions/${transactionId}/reversal`,
  },
  beneficiaries: {
    list: "/beneficiaries",
    byId: (beneficiaryId: string) => `/beneficiaries/${beneficiaryId}`,
  },
  fees: {
    list: "/fees",
  },
  accountTypes: {
    list: "/account-types",
  },
  transactionLimits: {
    list: "/transaction-limits",
  },
  employees: {
    list: "/employees",
    byId: (id: string) => `/employees/${id}`,
    create: "/employees",
    statusChange: (id: string) => `/employees/${id}/status`,
  },
  auditLogs: {
    list: "/audit-logs",
  },
  journalEntries: {
    list: "/journal-entries",
    byId: (id: string) => `/journal-entries/${id}`,
  },
  failedAttempts: {
    list: "/failed-attempts",
  },
} as const
