"use client"

import Link from "next/link"
import { useTranslations } from "@/components/locale-provider"

interface BlogCategoryFilterProps {
  categories: { slug: string; name: string }[]
  currentCategory?: string
}

export function BlogCategoryFilter({ categories, currentCategory }: BlogCategoryFilterProps) {
  const tCommon = useTranslations("common")

  return (
    <div className="mb-8">
      <div className="flex flex-wrap gap-2">
        <Link
          href="/news"
          className="px-5 py-2 font-['Montserrat'] text-sm font-medium text-center transition-colors hover:opacity-85"
          style={
            !currentCategory
              ? {
                  backgroundColor: "var(--brand-color)",
                  color: "#ffffff",
                  border: "1px solid var(--brand-color)",
                }
              : {
                  backgroundColor: "transparent",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-color)",
                }
          }
        >
          {tCommon("all")}
        </Link>
        {categories.map((category) => {
          const isActive = currentCategory === category.slug
          return (
            <Link
              key={category.slug}
              href={`/news?categoria=${category.slug}`}
              className="px-5 py-2 font-['Montserrat'] text-sm font-medium text-center transition-colors hover:opacity-85"
              style={
                isActive
                  ? {
                      backgroundColor: "var(--brand-color)",
                      color: "#ffffff",
                      border: "1px solid var(--brand-color)",
                    }
                  : {
                      backgroundColor: "transparent",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-color)",
                    }
              }
            >
              {category.name}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
