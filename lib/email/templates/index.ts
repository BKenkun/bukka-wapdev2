// Auth templates
export { VerifyEmailTemplate } from "./auth/verify-email"
export { WelcomeEmailTemplate } from "./auth/welcome"
export { ResetPasswordEmailTemplate } from "./auth/reset-password"
export { PasswordChangedEmailTemplate } from "./auth/password-changed"

// Order templates
export { OrderConfirmationTemplate } from "./orders/confirmation"
export { PaymentReceivedTemplate } from "./orders/payment-received"
export { OrderProcessingTemplate } from "./orders/processing"
export { OrderShippedTemplate } from "./orders/shipped"
export { OrderDeliveredTemplate } from "./orders/delivered"
export { OrderCancelledTemplate } from "./orders/cancelled"
export { PaymentFailedTemplate } from "./orders/payment-failed"
export { CalendarDeliveryTemplate } from "./orders/calendar-delivery"

// Subscription templates
export { SubscriptionActivatedTemplate } from "./subscriptions/activated"
export { RenewalReminderTemplate } from "./subscriptions/renewal-reminder"
export { SubscriptionRenewedTemplate } from "./subscriptions/renewed"
export { SubscriptionCancelledTemplate } from "./subscriptions/cancelled"
export { SubscriptionExpiredTemplate } from "./subscriptions/expired"
export { SubscriptionUpgradeTemplate } from "./subscriptions/upgrade"
export { SubscriptionDowngradeTemplate } from "./subscriptions/downgrade"
export { SubscriptionPaymentFailedTemplate } from "./subscriptions/payment-failed"

// Casting templates
export { CastingReceivedTemplate } from "./casting/received"
export { CastingReviewingTemplate } from "./casting/reviewing"
export { CastingAcceptedTemplate } from "./casting/accepted"
export { CastingRejectedTemplate } from "./casting/rejected"
export { CastingCampaignOpenedTemplate } from "./casting/campaign-opened"
export { CastingCampaignClosedTemplate } from "./casting/campaign-closed"

// Performer templates
export { PerformerAvailableTemplate } from "./performers/available"
export { CreatorPortalInviteTemplate } from "./performers/creator-portal-invite"
export { CreatorPayoutUpdateTemplate } from "./performers/creator-payout-update"
export { CreatorSecurityAlertTemplate } from "./performers/creator-security-alert"
export { CreatorReferralSaleTemplate } from "./performers/referral-sale"
export { CreatorReferralMilestoneTemplate } from "./performers/referral-milestone"
export { CreatorMonthlySummaryTemplate } from "./performers/monthly-summary"

// Video templates
export { VideoAvailableTemplate } from "./videos/available"

// Product templates
export { ProductAvailableTemplate } from "./products/available"

// Marketing templates
export { MarketingCampaignTemplate } from "./marketing/campaign"

// Preference templates
export { ManagePreferencesLinkTemplate } from "./preferences/manage-link"

// Base components
export { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "./base"
