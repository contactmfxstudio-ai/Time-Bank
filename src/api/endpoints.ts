export const API_ENDPOINTS = {
  auth: {
    csrf: '/api/auth/csrf',
    session: '/api/auth/session',
    login: '/api/auth/login',
    register: '/api/auth/register',
    verifyEmail: '/api/auth/verify-email',
    resendVerification: '/api/auth/resend-verification',
    forgotPassword: '/api/auth/forgot-password',
    resetPassword: '/api/auth/reset-password',
    logout: '/api/auth/logout',
  },
  public: {
    tenants: '/api/public/tenants',
    explore: (slug: string) => `/api/public/t/${encodeURIComponent(slug)}/explore`,
    teacher: (slug: string, userId: string) =>
      `/api/public/t/${encodeURIComponent(slug)}/teachers/${encodeURIComponent(userId)}`,
  },
  tenant: {
    dashboard: (slug: string) => `/api/t/${encodeURIComponent(slug)}/dashboard`,
    explore: (slug: string) => `/api/t/${encodeURIComponent(slug)}/explore`,
    categories: (slug: string) => `/api/t/${encodeURIComponent(slug)}/categories`,
    teacherProfile: (slug: string, userId: string) =>
      `/api/t/${encodeURIComponent(slug)}/members/${encodeURIComponent(userId)}`,
    myProfile: (slug: string) => `/api/t/${encodeURIComponent(slug)}/profile`,
    blockMember: (slug: string, userId: string) =>
      `/api/t/${encodeURIComponent(slug)}/members/${encodeURIComponent(userId)}/block`,
    bookings: (slug: string) => `/api/t/${encodeURIComponent(slug)}/bookings`,
    bookingDetail: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}`,
    bookingAccept: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/accept`,
    bookingDecline: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/decline`,
    bookingWithdraw: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/withdraw`,
    bookingCancel: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    bookingMeetingLink: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/meeting-link`,
    bookingConfirmDelivery: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/confirm-delivery`,
    bookingConfirmReceipt: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/confirm-receipt`,
    bookingNoShow: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/report-no-show`,
    bookingContestNoShow: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/contest-no-show`,
    bookingDispute: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/dispute`,
    bookingDisputeRespond: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/dispute/respond`,
    bookingMessages: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/messages`,
    bookingReview: (slug: string, bookingId: string) =>
      `/api/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}/review`,
    wallet: (slug: string) => `/api/t/${encodeURIComponent(slug)}/wallet`,
    notifications: (slug: string) => `/api/t/${encodeURIComponent(slug)}/notifications`,
    notificationRead: (slug: string, id: string) =>
      `/api/t/${encodeURIComponent(slug)}/notifications/${encodeURIComponent(id)}/read`,
    notificationsReadAll: (slug: string) => `/api/t/${encodeURIComponent(slug)}/notifications/read-all`,
    reports: (slug: string) => `/api/t/${encodeURIComponent(slug)}/reports`,
    support: (slug: string) => `/api/t/${encodeURIComponent(slug)}/support`,
    adminDashboard: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/dashboard`,
    adminUsers: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/users`,
    adminUserStatus: (slug: string, userId: string) =>
      `/api/t/${encodeURIComponent(slug)}/admin/users/${encodeURIComponent(userId)}/status`,
    adminSkills: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/skills`,
    adminCategories: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/categories`,
    adminBookings: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/bookings`,
    adminTransactions: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/transactions`,
    adminDisputes: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/disputes`,
    adminDisputeResolve: (slug: string, disputeId: string) =>
      `/api/t/${encodeURIComponent(slug)}/admin/disputes/${encodeURIComponent(disputeId)}/resolve`,
    adminReports: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/reports`,
    adminReportAction: (slug: string, reportId: string) =>
      `/api/t/${encodeURIComponent(slug)}/admin/reports/${encodeURIComponent(reportId)}/action`,
    adminAudit: (slug: string) => `/api/t/${encodeURIComponent(slug)}/admin/audit`,
  },
  ops: {
    overview: '/api/ops/overview',
    tenants: '/api/ops/tenants',
    tenantStatus: (slug: string) => `/api/ops/tenants/${encodeURIComponent(slug)}/status`,
    elevate: '/api/ops/elevate',
    elevatedBooking: (slug: string, bookingId: string) =>
      `/api/ops/t/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(bookingId)}`,
  },
} as const;
