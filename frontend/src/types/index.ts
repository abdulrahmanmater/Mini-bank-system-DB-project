export type Role = "CUSTOMER" | "EMPLOYEE" | "ADMIN"

export interface User {
  user_id: string
  full_name: string
  email: string
  role: Role
  status: "ACTIVE" | "SUSPENDED"
  approval_status?: "PENDING" | "APPROVED" | "REJECTED"
}

export interface LoginRequest {
  email: string
  password: string
}

export interface LoginResponsePayload {
  access_token: string
  token_type: "Bearer"
  expires_in: number
  user: User
}

export interface LoginResponse {
  status: string
  data: LoginResponsePayload
}

export interface RegisterCustomerRequest {
  full_name: string
  email: string
  password: string
  phone: string
  national_id: string
  date_of_birth: string
  address: string
}

export interface RegisterCustomerResponse {
  user: User
}

export interface AuthState {
  user: User | null
  token: string | null
  loading: boolean
}

export interface ApiErrorBody {
  status: string
  message: string
  errors?: Array<{ field: string; message: string }>
}

export interface PaginatedResponse<T> {
  items: T[]
  pagination: {
    page: number
    page_size: number
    total_items: number
    total_pages: number
  }
}

/* ---- Accounts ---- */

export type AccountStatus = "ACTIVE" | "FROZEN" | "CLOSED"

export interface AccountType {
  account_type_id: string
  name: string
  description?: string | null
}

export interface Account {
  account_id: string
  account_number: string
  customer_id: string
  account_type: AccountType
  balance: string
  status: AccountStatus
  opened_at: string
  closed_at: string | null
}

export interface AccountListResponse extends PaginatedResponse<Account> {}

/* ---- Transactions ---- */

export type TransactionType = "DEPOSIT" | "WITHDRAWAL" | "TRANSFER" | "REVERSAL"

export type TransactionStatus = "PENDING" | "COMPLETED" | "FAILED" | "REVERSED"

export interface Transaction {
  transaction_id: string
  transaction_type: TransactionType
  status: TransactionStatus
  source_account_id: string | null
  destination_account_id: string | null
  amount: string
  fee_amount: string
  total_amount: string
  description: string | null
  created_at: string
  completed_at: string | null
}

export interface TransactionDetails extends Transaction {
  reference_transaction_id: string | null
  // initiated_by_user_id and processed_by_employee_id are staff-only and
  // omitted from customer responses; do not read them here.
}

export interface TransactionListResponse extends PaginatedResponse<Transaction> {}

/* ---- Statements ---- */

export interface StatementSummaryBucket {
  transaction_type: string
  count: number
  total_debit: string
  total_credit: string
}

export interface StatementSummary {
  opening_balance: string
  closing_balance: string
  total_debits: string
  total_credits: string
  net_change: string
  by_type: StatementSummaryBucket[]
}

export interface StatementItem {
  transaction_id: string
  transaction_type: string
  status: string
  entry_date: string
  type: "DEBIT" | "CREDIT"
  amount: string
  description: string | null
  running_balance: string
}

export interface StatementPagination {
  page: number
  page_size: number
  total_items: number
  total_pages: number
}

export interface StatementResult {
  account_id: string
  account_number: string
  from: string | null
  to: string | null
  summary: StatementSummary
  items: StatementItem[]
  pagination: StatementPagination
}

export interface StatementResponse {
  account_id: string
  account_number: string
  from: string | null
  to: string | null
  summary: StatementSummary
  items: StatementItem[]
  pagination: StatementPagination
}

/* ---- Transfers ---- */

export type TransferAmountMode = "RECIPIENT_AMOUNT" | "TOTAL_DEBIT"

export interface TransferRequest {
  source_account_id: string
  destination_account_id: string
  amount: string
  amount_mode: TransferAmountMode
  description?: string
}

export interface TransferResponse {
  transaction: Transaction
}

/* ---- Fees ---- */

export interface Fee {
  fee_id: string
  transaction_type_id: string
  transaction_type: string
  fee_amount: string
}

export interface FeeResponse {
  fees: Fee[]
}

/* ---- Beneficiaries ---- */

export interface Beneficiary {
  beneficiary_id: string
  customer_id: string
  beneficiary_account_id: string
  beneficiary_account_number: string
  nickname: string | null
  created_at: string
}

export interface BeneficiaryDetails extends Beneficiary {
  beneficiary_customer_id: string
  beneficiary_customer_name: string
}

export interface BeneficiaryListResponse extends PaginatedResponse<Beneficiary> {}

export interface BeneficiaryResponse {
  beneficiary: BeneficiaryDetails
}

export interface CreateBeneficiaryRequest {
  beneficiary_account_id: string
  nickname?: string
}

export interface UpdateBeneficiaryRequest {
  nickname: string | null
}

/* ---- Customers ---- */

export type CustomerApprovalStatus = "PENDING" | "APPROVED" | "REJECTED"

export interface CustomerListItem {
  customer_id: string
  full_name: string
  email: string
  phone: string
  status: "ACTIVE" | "SUSPENDED"
  national_id: string
  date_of_birth: string
  address: string
  approval_status: CustomerApprovalStatus
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
}

export interface CustomerDetails extends CustomerListItem {
  role: Role
}

export interface CustomerListResponse extends PaginatedResponse<CustomerListItem> {}

export interface ReviewCustomerBody {
  approval_status: "APPROVED" | "REJECTED"
}

export type UpdateCustomerStatusBody =
  | { status: "SUSPENDED"; reason: string }
  | { status: "ACTIVE"; reason?: string }

export interface CustomerReviewRecord {
  customer_id: string
  approval_status: "APPROVED" | "REJECTED"
  reviewed_by: string
  reviewed_at: string
}

/* ---- Account opening and status ---- */

export interface CreatedAccount extends Account {
  opened_by_employee_id: string
}

export interface OpenAccountBody {
  customer_id: string
  account_type_id: string
}

export interface OpenAccountResponse {
  account: CreatedAccount
}

export interface UpdateAccountStatusBody {
  status: AccountStatus
}

/* ---- Deposits and withdrawals ---- */

export interface DepositBody {
  destination_account_id: string
  amount: string
  description?: string
}

export interface WithdrawalBody {
  source_account_id: string
  amount: string
  description?: string
}

export interface ReversalBody {
  reason: string
}

export interface FinancialTransactionResult {
  transaction: Transaction
  replayed: boolean
}

/* ---- Transaction limits ---- */

export interface TransactionLimit {
  limit_id: string
  transaction_type_id: string
  transaction_type: string
  daily_limit: string
}

export interface TransactionLimitsResponse {
  limits: TransactionLimit[]
}

/* ---- Employees ---- */

export type EmployeeRole = "EMPLOYEE" | "ADMIN"
export type EmployeeUserStatus = "ACTIVE" | "SUSPENDED"

export interface EmployeeListItem {
  employee_id: string
  full_name: string
  email: string
  phone: string
  role: EmployeeRole
  status: EmployeeUserStatus
  employee_number: string
  job_title: string
  hire_date: string
  created_at: string
}

export interface EmployeeDetails extends EmployeeListItem {}

export interface EmployeeListResponse extends PaginatedResponse<EmployeeListItem> {}

export interface CreateEmployeeRequest {
  full_name: string
  email: string
  password: string
  phone: string
  role: EmployeeRole
  employee_number: string
  job_title: string
  hire_date: string
}

export interface CreateEmployeeResponse {
  employee: EmployeeDetails
}

export interface UpdateEmployeeRequest {
  full_name?: string
  phone?: string
  job_title?: string
  hire_date?: string
}

export interface UpdateEmployeeResponse {
  employee: EmployeeDetails
}

export interface UpdateEmployeeStatusRequest {
  status: EmployeeUserStatus
}

export interface UpdateEmployeeStatusResponse {
  employee: EmployeeDetails
}

/* ---- Audit Logs ---- */

export type AuditEntityType =
  | "USERS"
  | "CUSTOMERS"
  | "EMPLOYEES"
  | "BANK_ACCOUNTS"
  | "TRANSACTIONS"
  | "FEES"
  | "TRANSACTION_LIMITS"

export interface AuditLogItem {
  audit_log_id: string
  actor_user_id: string | null
  actor_name: string | null
  actor_role: string | null
  action: string
  entity_type: AuditEntityType
  entity_id: string | null
  details: unknown
  created_at: string
}

export interface AuditLogListResponse extends PaginatedResponse<AuditLogItem> {}

export interface ListAuditLogsQuery {
  actor_user_id?: string
  action?: string
  entity_type?: AuditEntityType
  entity_id?: string
  from?: string
  to?: string
  page?: number
  page_size?: number
  sort?: string
  order?: string
}

/* ---- Journal Entries ---- */

export type JournalEntryTransactionType = "DEPOSIT" | "WITHDRAWAL" | "TRANSFER" | "REVERSAL"

export interface JournalEntryItem {
  journal_entry_id: string
  transaction_id: string
  transaction_type: JournalEntryTransactionType
  transaction_status: string
  transaction_amount: string
  fee_amount: string
  description: string | null
  entry_date: string
  total_debit: string
  total_credit: string
  line_count: number
}

export interface JournalEntryLineItem {
  journal_entry_line_id: string
  ledger_account_id: string
  account_code: string
  account_name: string
  account_category: string
  bank_account_id: string | null
  debit: string
  credit: string
}

export interface JournalEntryDetail extends JournalEntryItem {}

export interface JournalEntryListResponse extends PaginatedResponse<JournalEntryItem> {}

export interface JournalEntryDetailResponse {
  journal_entry: JournalEntryDetail
  lines: JournalEntryLineItem[]
}

export interface ListJournalEntriesQuery {
  transaction_id?: string
  transaction_type?: JournalEntryTransactionType
  from?: string
  to?: string
  page?: number
  page_size?: number
  order?: string
}

/* ---- Failed Attempts ---- */

export type FailedAttemptType = "LOGIN" | "FINANCIAL_TRANSACTION"

export interface FailedAttemptItem {
  failed_attempt_id: string
  user_id: string | null
  user_name: string | null
  user_email: string | null
  attempt_type: FailedAttemptType
  transaction_type: string | null
  account_id: string | null
  attempted_amount: string | null
  failure_reason: string
  ip_address: string | null
  created_at: string
}

export interface FailedAttemptListResponse extends PaginatedResponse<FailedAttemptItem> {}

export interface ListFailedAttemptsQuery {
  attempt_type?: FailedAttemptType
  user_id?: string
  transaction_type?: JournalEntryTransactionType
  account_id?: string
  from?: string
  to?: string
  page?: number
  page_size?: number
  order?: string
}
