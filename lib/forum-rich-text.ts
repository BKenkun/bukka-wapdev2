/**
 * Safe rich-text HTML sanitizer, AST parser, and plain-text utilities for Bukkakery Forum posts.
 * Allows rich formatting (headings, paragraphs, alignment, colors, lists, blockquotes, links,
 * bold/italic/underline/strike/code, horizontal rules) while blocking scripts, event handlers,
 * unsafe URL schemes, and arbitrary CSS injection.
 */

export type ForumTextAlign = "left" | "center" | "right"

export type ForumAllowedTag =
  | "p"
  | "h1"
  | "h2"
  | "h3"
  | "ul"
  | "ol"
  | "li"
  | "blockquote"
  | "hr"
  | "pre"
  | "br"
  | "strong"
  | "em"
  | "u"
  | "s"
  | "code"
  | "span"
  | "a"
  | "table"
  | "thead"
  | "tbody"
  | "tr"
  | "th"
  | "td"

export interface ForumAstElement {
  type: "element"
  tag: ForumAllowedTag
  attrs: {
    href?: string
    color?: string
    textAlign?: ForumTextAlign
  }
  children: ForumAstNode[]
}

export interface ForumAstText {
  type: "text"
  value: string
}

export type ForumAstNode = ForumAstElement | ForumAstText

const BLOCK_OR_VOID_TAG_MAP: Record<string, ForumAllowedTag> = {
  p: "p",
  div: "p",
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "h3",
  h5: "h3",
  h6: "h3",
  ul: "ul",
  ol: "ol",
  li: "li",
  blockquote: "blockquote",
  hr: "hr",
  pre: "pre",
  br: "br",
  strong: "strong",
  b: "strong",
  em: "em",
  i: "em",
  u: "u",
  s: "s",
  del: "s",
  strike: "s",
  code: "code",
  span: "span",
  a: "a",
  table: "table",
  thead: "thead",
  tbody: "tbody",
  tr: "tr",
  th: "th",
  td: "td",
}

const VOID_TAGS = new Set<ForumAllowedTag>(["br", "hr"])

const DROP_SUBTREE_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "form",
  "input",
  "textarea",
  "select",
  "button",
  "template",
  "noscript",
  "head",
  "meta",
  "link",
  "title",
])

const ALIGNABLE_TAGS = new Set<ForumAllowedTag>(["p", "h1", "h2", "h3"])

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    const lower = entity.toLowerCase()
    if (lower in HTML_ENTITY_MAP) {
      return HTML_ENTITY_MAP[lower]
    }
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16)
      if (!Number.isNaN(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
    } else if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10)
      if (!Number.isNaN(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
    }
    return full
  })
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/**
 * Validates and normalizes a color string to safe hex (#RRGGBB).
 * Accepts #RGB, #RRGGBB, or rgb(r, g, b). Rejects anything else.
 */
export function sanitizeCssColor(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined
  const value = raw.trim()

  const hex6 = /^#([0-9a-fA-F]{6})$/.exec(value)
  if (hex6) return `#${hex6[1].toUpperCase()}`

  const hex3 = /^#([0-9a-fA-F]{3})$/.exec(value)
  if (hex3) {
    const [r, g, b] = hex3[1].split("")
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }

  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(value)
  if (rgb) {
    const r = Number(rgb[1])
    const g = Number(rgb[2])
    const b = Number(rgb[3])
    if (r <= 255 && g <= 255 && b <= 255) {
      const toHex = (n: number) => n.toString(16).padStart(2, "0").toUpperCase()
      return `#${toHex(r)}${toHex(g)}${toHex(b)}`
    }
  }

  return undefined
}

/**
 * Strictly allows only http://, https://, or single-slash internal relative paths (/...).
 * Blocks javascript:, data:, vbscript:, protocol-relative //..., and control characters.
 */
export function sanitizeForumHref(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined
  const cleaned = decodeHtmlEntities(raw).replace(/[\u0000-\u001F\u007F]/g, "").trim()
  if (!cleaned) return undefined

  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return cleaned
  }

  try {
    const parsed = new URL(cleaned)
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString()
    }
  } catch {
    return undefined
  }
  return undefined
}

function parseRawAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const attrRegex =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  let match: RegExpExecArray | null
  while ((match = attrRegex.exec(attrString)) !== null) {
    const name = match[1].toLowerCase()
    const val = match[2] ?? match[3] ?? match[4] ?? ""
    attrs[name] = val
  }
  return attrs
}

function extractSafeStyle(
  styleValue: string | undefined,
  tag: ForumAllowedTag
): { color?: string; textAlign?: ForumTextAlign } {
  if (!styleValue) return {}
  const decoded = decodeHtmlEntities(styleValue)
  const result: { color?: string; textAlign?: ForumTextAlign } = {}

  for (const declaration of decoded.split(";")) {
    const colonIdx = declaration.indexOf(":")
    if (colonIdx === -1) continue
    const prop = declaration.slice(0, colonIdx).trim().toLowerCase()
    const val = declaration.slice(colonIdx + 1).trim()

    if (prop === "color" && (tag === "span" || tag === "p" || tag === "h1" || tag === "h2" || tag === "h3")) {
      const safeColor = sanitizeCssColor(val)
      if (safeColor) result.color = safeColor
    } else if (prop === "text-align" && ALIGNABLE_TAGS.has(tag)) {
      const lowerVal = val.toLowerCase()
      if (lowerVal === "left" || lowerVal === "center" || lowerVal === "right") {
        result.textAlign = lowerVal
      }
    }
  }

  return result
}

export function isForumHtmlContent(raw: string): boolean {
  return /<\/?(?:p|h[1-6]|ul|ol|li|blockquote|hr|pre|br|strong|b|em|i|u|s|del|code|span|a|div|table|thead|tbody|tr|th|td)(?:\s[^>]*)?>/i.test(
    raw
  )
}

/**
 * Converts legacy plain-text forum posts into clean paragraph HTML for editing in TipTap.
 */
export function plainTextToEditorHtml(raw: string): string {
  if (!raw) return ""
  if (isForumHtmlContent(raw)) {
    return sanitizeForumHtml(raw)
  }

  const normalized = raw.replace(/\r\n/g, "\n").trim()
  if (!normalized) return ""

  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => {
      const lines = paragraph
        .split("\n")
        .map((line) => escapeHtml(line))
        .join("<br />")
      return `<p>${lines}</p>`
    })
    .join("")
}

/**
 * Parses HTML into a strictly sanitized allowlist AST.
 * Can be rendered directly into React elements without dangerouslySetInnerHTML.
 */
export function parseForumHtmlToAst(input: string): ForumAstNode[] {
  if (!input) return []

  const root: ForumAstElement = {
    type: "element",
    tag: "p",
    attrs: {},
    children: [],
  }

  const stack: Array<{ node: ForumAstElement; rawTag: string }> = [
    { node: root, rawTag: "__root__" },
  ]

  let dropDepth = 0
  let dropTagName = ""

  // Tokenize HTML comments, tags, and text
  const tokenRegex = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^<>]*?)?)\s*\/?>|([^<]+)/g
  let match: RegExpExecArray | null

  while ((match = tokenRegex.exec(input)) !== null) {
    const fullToken = match[0]

    // Ignore HTML comments
    if (fullToken.startsWith("<!--")) continue

    const textChunk = match[3]
    if (textChunk !== undefined) {
      if (dropDepth > 0) continue
      const decoded = decodeHtmlEntities(textChunk)
      if (decoded.length > 0) {
        stack[stack.length - 1].node.children.push({
          type: "text",
          value: decoded,
        })
      }
      continue
    }

    const rawTag = (match[1] || "").toLowerCase()
    const rawAttrStr = match[2] || ""
    const isClosing = fullToken.startsWith("</")
    const isSelfClosing = fullToken.endsWith("/>")

    if (DROP_SUBTREE_TAGS.has(rawTag)) {
      if (!isClosing && !isSelfClosing) {
        if (dropDepth === 0) dropTagName = rawTag
        if (rawTag === dropTagName) dropDepth += 1
      } else if (isClosing && dropDepth > 0 && rawTag === dropTagName) {
        dropDepth -= 1
      }
      continue
    }

    if (dropDepth > 0) continue

    const mappedTag = BLOCK_OR_VOID_TAG_MAP[rawTag]
    if (!mappedTag) {
      // Unrecognized tag: ignore wrapper tag itself while keeping inner text safely
      continue
    }

    if (isClosing) {
      // Pop up to matching open element (preventing root pop)
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].node.tag === mappedTag) {
          stack.length = i
          break
        }
      }
      continue
    }

    const parsedAttrs = parseRawAttributes(rawAttrStr)
    const safeAttrs: ForumAstElement["attrs"] = {}

    if (mappedTag === "a") {
      const safeHref = sanitizeForumHref(parsedAttrs.href)
      if (safeHref) safeAttrs.href = safeHref
    }

    if (parsedAttrs.style) {
      const styleProps = extractSafeStyle(parsedAttrs.style, mappedTag)
      if (styleProps.color) safeAttrs.color = styleProps.color
      if (styleProps.textAlign) safeAttrs.textAlign = styleProps.textAlign
    }

    const el: ForumAstElement = {
      type: "element",
      tag: mappedTag,
      attrs: safeAttrs,
      children: [],
    }

    stack[stack.length - 1].node.children.push(el)

    if (!VOID_TAGS.has(mappedTag) && !isSelfClosing) {
      stack.push({ node: el, rawTag })
    }
  }

  return root.children
}

function serializeAstNodes(nodes: ForumAstNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === "text") {
        return escapeHtml(node.value)
      }

      if (node.tag === "br") return "<br />"
      if (node.tag === "hr") return "<hr />"

      // Unwrap <a> without valid href into plain children
      if (node.tag === "a" && !node.attrs.href) {
        return serializeAstNodes(node.children)
      }

      // Unwrap empty <span> with no color attribute
      if (node.tag === "span" && !node.attrs.color) {
        return serializeAstNodes(node.children)
      }

      const attrParts: string[] = []
      if (node.tag === "a" && node.attrs.href) {
        attrParts.push(`href="${escapeHtml(node.attrs.href)}"`)
        attrParts.push('target="_blank"')
        attrParts.push('rel="noopener noreferrer nofollow"')
      }

      const styleParts: string[] = []
      if (node.attrs.color) styleParts.push(`color: ${node.attrs.color}`)
      if (node.attrs.textAlign) styleParts.push(`text-align: ${node.attrs.textAlign}`)
      if (styleParts.length > 0) {
        attrParts.push(`style="${styleParts.join("; ")}"`)
      }

      const attrString = attrParts.length > 0 ? ` ${attrParts.join(" ")}` : ""
      return `<${node.tag}${attrString}>${serializeAstNodes(node.children)}</${node.tag}>`
    })
    .join("")
}

/**
 * Sanitizes rich-text HTML from the forum editor for safe server-side storage.
 */
export function sanitizeForumHtml(raw: string): string {
  if (!raw) return ""
  if (!isForumHtmlContent(raw)) {
    return raw.trim()
  }
  const ast = parseForumHtmlToAst(raw)
  return serializeAstNodes(ast).trim()
}

/**
 * Extracts clean plain text from either rich HTML or legacy plain-text forum posts.
 * Used for topic previews, SEO metadata, quoting, and real character-count validation.
 */
export function stripForumHtmlToText(raw: string): string {
  if (!raw) return ""
  if (!isForumHtmlContent(raw)) {
    return raw.replace(/\s+/g, " ").trim()
  }

  const ast = parseForumHtmlToAst(raw)
  const parts: string[] = []

  const walk = (nodes: ForumAstNode[]) => {
    for (const node of nodes) {
      if (node.type === "text") {
        parts.push(node.value)
      } else {
        const isBlock =
          node.tag === "p" ||
          node.tag === "h1" ||
          node.tag === "h2" ||
          node.tag === "h3" ||
          node.tag === "li" ||
          node.tag === "blockquote" ||
          node.tag === "pre" ||
          node.tag === "br" ||
          node.tag === "hr" ||
          node.tag === "tr" ||
          node.tag === "th" ||
          node.tag === "td"

        if (isBlock && parts.length > 0) parts.push(" ")
        walk(node.children)
        if (isBlock) parts.push(" ")
      }
    }
  }

  walk(ast)
  return parts.join("").replace(/\s+/g, " ").trim()
}
