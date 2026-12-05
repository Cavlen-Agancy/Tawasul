export interface AdminSchedule {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  sessionDuration: number
  isActive: boolean
}

export interface BlockedDate {
  id: string
  date: string
  reason: string | null
}

export interface PendingBooking {
  id: string
  patientName: string
  patientEmail: string
  patientPhone: string
  doctorId?: string | null
  doctorName?: string | null
  date: string
  startTime: string
  endTime: string
  service?: string
  sessionType?: string
  status: string
  paymentStatus?: string | null
  amount?: number | null
  currency?: string | null
  holdExpiresAt?: string | null
  createdAt: string
}

export interface PaymentGatewayStatus {
  provider: 'paymob' | 'stripe'
  mode: 'TEST' | 'LIVE'
  source: 'database' | 'environment'
  version: number
  apiKeyConfigured: boolean
  verifySecretConfigured: boolean
  integrationIdConfigured: boolean
}

export interface AdminBlogImage {
  /** Null for a legacy cover that predates the gallery table. */
  id: string | null
  url: string
  alt: string | null
  position: number
  legacy: boolean
}

export interface AdminBlogPost {
  id: string
  slug: string
  title: string
  excerpt: string
  body: string
  author: string
  category: string | null
  coverImage: string | null
  images: AdminBlogImage[]
  imageCount: number
  status: 'DRAFT' | 'PUBLISHED'
  publishedAt: string | null
  updatedAt: string
  createdAt: string
  readingMinutes: number
}

export interface AdminBlogPostCreateInput {
  title: string
  excerpt: string
  body: string
  author: string
  category?: string
  status?: 'DRAFT' | 'PUBLISHED'
}

export interface AdminBlogPostPatchInput extends Partial<AdminBlogPostCreateInput> {
  coverImage?: string
}

export interface StagedBlogImage {
  /** Opaque, server-generated id. Never a filesystem path. */
  id: string
  /** Authenticated admin-only URL; never a public upload path. */
  url: string
  alt: string | null
  position: number
  ext: string
  bytes: number
  createdAt: string
}

export interface BlogStagingState {
  images: StagedBlogImage[]
  coverId: string | null
}

export interface AdminBlogList {
  articles: AdminBlogPost[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  counts: { total: number; published: number; drafts: number }
}

export interface PaymentException {
  id: string
  patientName: string
  doctorName: string | null
  date: string
  startTime: string
  endTime: string
  status: string
  paymentStatus: string | null
  reason: string
}

export interface AdminDoctor {
  id: string
  name: string
  email?: string
  phone?: string
  photo?: string
  specializations?: string[]
  isActive: boolean
  slug?: string
  consultationPriceCents?: number
  currency?: string
  sessionDuration?: number
  sessionCountThisMonth?: number
  sessionCountAllTime?: number
}

export interface AdminDoctorDetail extends AdminDoctor {
  userId: string
  bio: string | null
  availability: AvailabilitySlot[]
  blockedSlots: BlockedSlot[]
}

export interface AvailabilitySlot {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  sessionDuration: number
}

export interface BlockedSlot {
  id: string
  date: string
  startTime: string
  endTime: string
}

export interface AdminBooking {
  id: string
  patientName: string
  patientEmail: string
  patientPhone: string
  doctorId: string | null
  doctorName: string | null
  date: string
  startTime: string
  endTime: string
  service: string
  sessionType?: string
  status: string
  notes?: string | null
  paymentStatus?: string | null
  amount?: number | null
  currency?: string | null
  createdAt: string
}

export const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export interface AdminPayment {
  id: string
  amount: number
  currency: string
  status: string
  createdAt: string
  gatewayReference: string | null
  patientName: string
  doctorName: string | null
  service: string
  bookingDate: string
  bookingId: string
  bookingStatus: string
}

export interface PaymentsSummary {
  totalRevenue: number
  totalRevenueThisMonth: number
  totalRefunded: number
}

export interface AdminStaffMember {
  id: string
  name: string
  email: string
  phone: string | null
  photo: string | null
  isActive: boolean
  permissions: Array<{ resource: string; action: string }>
}

export interface AdminPatient {
  id: string
  name: string
  email: string
  phone: string | null
  photo: string | null
  totalSessions: number
  lastSessionDate: string | null
  deletionRequestedAt?: string | null
  anonymizedAt?: string | null
  createdAt: string
}

export interface AdminPatientDetail {  id: string
  name: string
  email: string
  phone: string | null
  photo: string | null
  isActive: boolean
  deletionRequestedAt: string | null
  anonymizedAt: string | null
  createdAt: string
  bookings: Array<{
    id: string
    doctorName: string | null
    date: string
    startTime: string
    endTime: string
    service: string
    status: string
  }>
  payments: Array<{
    id: string
    amount: number
    currency: string
    status: string
    createdAt: string
    gatewayReference: string | null
  }>
}

export interface AdminSettings {
  id: string
  platformName: string
  contactEmail: string
  contactPhone: string
  whatsappNumber: string
  paymentGateway?: string
  /** Only returned to ADMIN; omitted for STAFF responses. */
  sessionJoinMode?: 'PRODUCTION' | 'TEST'
  sessionPricePerHour: number
  defaultSessionDuration: number
  defaultWorkingStart: string
  defaultWorkingEnd: string
}

export interface AdminOverview {
  totalBookingsThisMonth: number
  totalBookingsAllTime: number
  confirmedBookingsThisMonth: number
  pendingBookings: number
  totalRevenueThisMonth: number
  totalRevenueAllTime: number
  totalActivePatients: number
  totalActiveDoctors: number
  recentBookings: Array<{
    id: string
    patientName: string
    doctorName: string | null
    date: string
    service: string
    status: string
  }>
}