import React from "react"
import {
  isForumHtmlContent,
  parseForumHtmlToAst,
  type ForumAstNode,
} from "@/lib/forum-rich-text"

interface ForumRichContentProps {
  content: string
  className?: string
}

function renderAstNode(node: ForumAstNode, key: string): React.ReactNode {
  if (node.type === "text") {
    return node.value
  }

  const children = node.children.map((child, idx) =>
    renderAstNode(child, `${key}-${idx}`)
  )

  const style: React.CSSProperties = {}
  if (node.attrs.color) style.color = node.attrs.color
  if (node.attrs.textAlign) style.textAlign = node.attrs.textAlign

  switch (node.tag) {
    case "br":
      return <br key={key} />
    case "hr":
      return (
        <hr
          key={key}
          className="my-5 border-0"
          style={{ borderTop: "1px solid var(--border-color)" }}
        />
      )
    case "h1":
      return (
        <h2
          key={key}
          className="font-montserrat text-[21px] md:text-[24px] font-bold leading-snug mt-6 mb-3 first:mt-0"
          style={style}
        >
          {children}
        </h2>
      )
    case "h2":
      return (
        <h3
          key={key}
          className="font-montserrat text-[18px] md:text-[20px] font-bold leading-snug mt-5 mb-2.5 first:mt-0"
          style={style}
        >
          {children}
        </h3>
      )
    case "h3":
      return (
        <h4
          key={key}
          className="font-montserrat text-[15px] md:text-[17px] font-bold leading-snug mt-4 mb-2 first:mt-0"
          style={style}
        >
          {children}
        </h4>
      )
    case "p":
      return (
        <p
          key={key}
          className="mb-3.5 last:mb-0 leading-[25px] md:leading-[27px] min-h-[1em]"
          style={style}
        >
          {children.length > 0 ? children : <br />}
        </p>
      )
    case "ul":
      return (
        <ul
          key={key}
          className="list-disc pl-6 mb-4 space-y-1.5 leading-[25px] md:leading-[26px]"
        >
          {children}
        </ul>
      )
    case "ol":
      return (
        <ol
          key={key}
          className="list-decimal pl-6 mb-4 space-y-1.5 leading-[25px] md:leading-[26px]"
        >
          {children}
        </ol>
      )
    case "li":
      return (
        <li key={key} className="pl-0.5 [&>p]:mb-1 [&>p:last-child]:mb-0">
          {children}
        </li>
      )
    case "blockquote":
      return (
        <blockquote
          key={key}
          className="my-4 px-4 py-3 italic text-[14px] md:text-[15px]"
          style={{
            backgroundColor: "var(--global-bg)",
            border: "1px solid var(--border-color)",
            color: "var(--text-secondary)",
          }}
        >
          {children}
        </blockquote>
      )
    case "pre":
      return (
        <pre
          key={key}
          className="my-4 p-4 overflow-x-auto font-mono text-[13px] leading-relaxed"
          style={{
            backgroundColor: "var(--global-bg)",
            border: "1px solid var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          {children}
        </pre>
      )
    case "code":
      return (
        <code
          key={key}
          className="font-mono text-[0.9em] px-1.5 py-0.5"
          style={{
            backgroundColor: "var(--global-bg)",
            border: "1px solid var(--border-color)",
          }}
        >
          {children}
        </code>
      )
    case "strong":
      return (
        <strong key={key} className="font-bold">
          {children}
        </strong>
      )
    case "em":
      return (
        <em key={key} className="italic">
          {children}
        </em>
      )
    case "u":
      return (
        <u key={key} className="underline underline-offset-2">
          {children}
        </u>
      )
    case "s":
      return (
        <s key={key} className="line-through opacity-80">
          {children}
        </s>
      )
    case "span":
      return (
        <span key={key} style={style}>
          {children}
        </span>
      )
    case "a":
      if (!node.attrs.href) {
        return <React.Fragment key={key}>{children}</React.Fragment>
      }
      return (
        <a
          key={key}
          href={node.attrs.href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="underline underline-offset-2 font-medium hover:opacity-80 transition-opacity break-all"
          style={{ color: "var(--brand-color)" }}
        >
          {children}
        </a>
      )
    case "table":
      return (
        <div key={key} className="my-4 overflow-x-auto">
          <table className="w-full border-collapse text-sm">{children}</table>
        </div>
      )
    case "thead":
      return <thead key={key}>{children}</thead>
    case "tbody":
      return <tbody key={key}>{children}</tbody>
    case "tr":
      return <tr key={key}>{children}</tr>
    case "th":
      return (
        <th
          key={key}
          className="px-3 py-2 text-left font-bold"
          style={{
            border: "1px solid var(--border-color)",
            backgroundColor: "var(--card-bg)",
          }}
        >
          {children}
        </th>
      )
    case "td":
      return (
        <td
          key={key}
          className="px-3 py-2 text-left"
          style={{ border: "1px solid var(--border-color)" }}
        >
          {children}
        </td>
      )
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>
  }
}

/**
 * Renders rich-text forum posts safely via pure React elements (no raw HTML injection).
 * Seamlessly supports legacy plain-text forum topics as well.
 */
export function ForumRichContent({ content, className = "" }: ForumRichContentProps) {
  if (!content) return null

  if (!isForumHtmlContent(content)) {
    return (
      <div
        className={`font-montserrat text-[14px] md:text-[15px] font-normal leading-[24px] md:leading-[26px] whitespace-pre-wrap break-words ${className}`}
        style={{ color: "var(--text-primary)" }}
      >
        {content}
      </div>
    )
  }

  const ast = parseForumHtmlToAst(content)

  return (
    <div
      className={`font-montserrat text-[14px] md:text-[15px] font-normal break-words ${className}`}
      style={{ color: "var(--text-primary)" }}
    >
      {ast.map((node, index) => renderAstNode(node, `node-${index}`))}
    </div>
  )
}
