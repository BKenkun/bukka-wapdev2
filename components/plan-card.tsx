import Link from "next/link"
import { Check } from "lucide-react"

interface PlanCardProps {
  name: string
  price: string
  features: string[]
  buttonText: string
  href?: string
  perMonthLabel?: string
}

export function PlanCard({
  name,
  price,
  features,
  buttonText,
  href = "/my-account/subscription",
  perMonthLabel = "/ mo",
}: PlanCardProps) {
  return (
    <div
      className="p-6 sm:p-8 transition-colors"
      style={{
        backgroundColor: "var(--surface-bg)",
        border: "1px solid var(--border-color)",
      }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-5 pb-4" style={{ borderBottom: "1px solid var(--border-color)" }}>
        <h3
          className="font-montserrat text-[24px] sm:text-[28px] font-bold leading-tight"
          style={{ color: "var(--text-primary)" }}
        >
          {name}
        </h3>
        <p
          className="font-montserrat text-[22px] sm:text-[24px] font-bold leading-normal tabular-nums"
          style={{ color: "var(--accent-color)" }}
        >
          {price}
          <span
            className="text-xs font-normal ml-1"
            style={{ color: "var(--text-muted)" }}
          >
            {perMonthLabel}
          </span>
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] items-start md:items-center gap-6">
        <div className="flex flex-col gap-2.5">
          {features.map((feature, index) => (
            <div key={index} className="flex items-start gap-2.5">
              <Check
                className="size-4 shrink-0 mt-0.5"
                style={{ color: "var(--accent-color)" }}
                strokeWidth={2.5}
              />
              <span
                className="font-montserrat text-[13.5px] sm:text-[14px] font-normal leading-5"
                style={{ color: "var(--text-secondary)" }}
              >
                {feature}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center w-full md:w-auto">
          <Link
            href={href}
            className="btn-primary w-full md:w-auto inline-flex items-center justify-center whitespace-nowrap text-center"
          >
            {buttonText}
          </Link>
        </div>
      </div>
    </div>
  )
}
