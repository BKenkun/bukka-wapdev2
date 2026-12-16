interface FeatureItem {
  text: string
  included: boolean
}

interface SubscriptionPlanCardProps {
  name: string
  price: string
  periodLabel?: string
  subPriceText?: string
  billingNote?: string
  description: string
  features: FeatureItem[]
  buttonText: string
  isCurrentPlan?: boolean
  isRecommended?: boolean
  currentPlanBadgeText?: string
  recommendedBadgeText?: string
  processingText?: string
  planId?: string
  onSubscribe?: (planId: string) => void
  subscribing?: boolean
}

const CheckIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="14"
    height="16"
    viewBox="0 0 14 16"
    fill="none"
    className="flex-shrink-0 mt-0.5"
  >
    <g clipPath="url(#clip0_417_249)">
      <path
        d="M13.7062 3.29376C14.0968 3.68439 14.0968 4.31876 13.7062 4.70939L5.70615 12.7094C5.31553 13.1 4.68115 13.1 4.29053 12.7094L0.290527 8.70939C-0.100098 8.31876 -0.100098 7.68439 0.290527 7.29376C0.681152 6.90314 1.31553 6.90314 1.70615 7.29376L4.9999 10.5844L12.2937 3.29376C12.6843 2.90314 13.3187 2.90314 13.7093 3.29376H13.7062Z"
        fill="var(--accent-color)"
      />
    </g>
    <defs>
      <clipPath id="clip0_417_249">
        <path d="M0 0H14V16H0V0Z" fill="white" />
      </clipPath>
    </defs>
  </svg>
)

const XIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="10"
    height="11"
    viewBox="0 0 10 11"
    fill="none"
    className="flex-shrink-0 mt-1"
  >
    <line x1="8.73653" y1="1.05982" x2="1.0597" y2="9.37332" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="1.06046" y1="1.25252" x2="8.90516" y2="9.4078" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
)

export function SubscriptionPlanCard({
  name,
  price,
  periodLabel,
  subPriceText,
  billingNote,
  description,
  features,
  buttonText,
  isCurrentPlan = false,
  isRecommended = false,
  currentPlanBadgeText = "Current Plan",
  recommendedBadgeText = "Recommended",
  processingText = "Redirecting...",
  planId,
  onSubscribe,
  subscribing = false,
}: SubscriptionPlanCardProps) {
  const showButton = buttonText !== ""

  return (
    <div
      className="relative flex flex-col p-6"
      style={{
        backgroundColor: "var(--surface-bg)",
        border: isCurrentPlan
          ? "2px solid var(--accent-color)"
          : isRecommended
            ? "2px solid var(--brand-color)"
            : "1px solid var(--border-color)",
      }}
    >
      {(isCurrentPlan || isRecommended) && (
        <div
          className="absolute -top-3 right-4 font-montserrat text-[11px] font-bold uppercase tracking-[0.12em] px-3 py-1"
          style={{
            backgroundColor: isCurrentPlan ? "var(--accent-color)" : "var(--brand-color)",
            color: "#FFFFFF",
          }}
        >
          {isCurrentPlan ? currentPlanBadgeText : recommendedBadgeText}
        </div>
      )}

      <div className="text-center mb-4">
        <h3 className="font-montserrat text-[18px] font-semibold leading-7" style={{ color: "var(--text-muted)" }}>
          {name}
        </h3>
        <div className="mt-2 flex items-baseline justify-center gap-1.5 flex-wrap">
          <p className="font-montserrat text-[30px] font-bold leading-normal tabular-nums" style={{ color: "var(--text-primary)" }}>
            {price}
          </p>
          {periodLabel && (
            <span className="font-montserrat text-[13px] font-medium" style={{ color: "var(--text-muted)" }}>
              {periodLabel}
            </span>
          )}
        </div>
        {subPriceText && (
          <p
            className="font-montserrat text-[12px] font-semibold tracking-wide mt-1 tabular-nums"
            style={{ color: "var(--accent-color)" }}
          >
            {subPriceText}
          </p>
        )}
        <p className="font-montserrat text-[14px] font-semibold leading-5 mt-2" style={{ color: "var(--text-primary)" }}>
          {description}
        </p>
      </div>

      <div className="flex flex-col gap-[14px] flex-1 mt-4">
        {features.map((feature, index) => (
          <div key={index} className="flex items-start gap-3">
            {feature.included ? <CheckIcon /> : <XIcon />}
            <span className="font-montserrat text-[14px] font-normal leading-5" style={{ color: "var(--text-secondary)" }}>
              {feature.text}
            </span>
          </div>
        ))}
      </div>

      {showButton && (
        <div className="mt-6">
          <button
            onClick={() => {
              if (!isCurrentPlan && planId && onSubscribe) {
                onSubscribe(planId)
              }
            }}
            disabled={subscribing || isCurrentPlan}
            className={`w-full ${
              isCurrentPlan || isRecommended
                ? "btn-primary"
                : "btn-secondary"
            } ${subscribing ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            {subscribing ? processingText : buttonText}
          </button>
          {billingNote && (
            <p
              className="mt-2.5 text-center font-montserrat text-[11px] leading-4"
              style={{ color: "var(--text-muted)" }}
            >
              {billingNote}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
