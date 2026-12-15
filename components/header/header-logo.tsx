import Link from "next/link"

export function HeaderLogo() {
  return (
    <Link href="/" className="block shrink-0">
      <h1
        className="text-[19px] sm:text-2xl lg:text-3xl font-[900] tracking-tight whitespace-nowrap leading-none"
        style={{ color: "var(--text-primary)", fontFamily: "var(--global-font)" }}
      >
        BUKKAKERY
      </h1>
    </Link>
  )
}
