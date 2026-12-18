export const API_PATHS = {
  auth: {
    login: "/auth/login",
    logout: "/auth/logout",
    me: "/auth/me",
    registerCustomer: "/auth/register/customer",
  },
  accounts: {
    list: "/accounts",
    byId: (accountId: string) => `/accounts/${accountId}`,
    statement: (accountId: string) => `/accounts/${accountId}/statement`,
  },
  transactions: {
    list: "/transactions",
    byId: (transactionId: string) => `/transactions/${transactionId}`,
    transfer: "/transactions/transfers",
  },
  beneficiaries: {
    list: "/beneficiaries",
    byId: (beneficiaryId: string) => `/beneficiaries/${beneficiaryId}`,
  },
  fees: {
    list: "/fees",
  },
} as const
