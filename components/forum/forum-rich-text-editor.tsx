"use client"

import * as React from "react"
import { useEditor, EditorContent, type Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Link from "@tiptap/extension-link"
import Placeholder from "@tiptap/extension-placeholder"
import Underline from "@tiptap/extension-underline"
import TextAlign from "@tiptap/extension-text-align"
import { TextStyle, Color } from "@tiptap/extension-text-style"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Pilcrow,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
} from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { sanitizeCssColor, sanitizeForumHref } from "@/lib/forum-rich-text"

interface ForumRichTextEditorProps {
  content: string
  onChange: (html: string) => void
  placeholder?: string
  disabled?: boolean
}

const TEXT_COLOR_SWATCHES = [
  { label: "Bukkakery Coral", hex: "#FA4860" },
  { label: "Crimson", hex: "#DC2626" },
  { label: "Amber Gold", hex: "#D97706" },
  { label: "Emerald", hex: "#059669" },
  { label: "Ocean Cyan", hex: "#0891B2" },
  { label: "Royal Blue", hex: "#2563EB" },
  { label: "Founder Violet", hex: "#7C3AED" },
  { label: "Magenta Rose", hex: "#DB2777" },
  { label: "Muted Slate", hex: "#64748B" },
  { label: "Bright White", hex: "#F8FAFC" },
] as const

function ToolbarButton({
  onClick,
  isActive = false,
  disabled = false,
  title,
  children,
}: {
  onClick: () => void
  isActive?: boolean
  disabled?: boolean
  title: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={isActive}
      className="h-8 min-w-8 px-1.5 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-80"
      style={{
        backgroundColor: isActive
          ? "color-mix(in srgb, var(--brand-color) 16%, transparent)"
          : "transparent",
        color: isActive ? "var(--brand-color)" : "var(--text-primary)",
        border: isActive
          ? "1px solid color-mix(in srgb, var(--brand-color) 45%, transparent)"
          : "1px solid transparent",
      }}
    >
      {children}
    </button>
  )
}

function ToolbarDivider() {
  return (
    <div
      className="w-px h-5 mx-1 flex-shrink-0"
      style={{ backgroundColor: "var(--border-color)" }}
      aria-hidden="true"
    />
  )
}

function ForumEditorToolbar({
  editor,
  disabled,
}: {
  editor: Editor | null
  disabled?: boolean
}) {
  const [linkOpen, setLinkOpen] = React.useState(false)
  const [linkUrl, setLinkUrl] = React.useState("")
  const [linkError, setLinkError] = React.useState<string | null>(null)

  const [colorOpen, setColorOpen] = React.useState(false)
  const [customHex, setCustomHex] = React.useState("#FA4860")

  if (!editor) return null

  const currentColor =
    (editor.getAttributes("textStyle").color as string | undefined) || ""

  const handleOpenLinkPopover = (open: boolean) => {
    setLinkOpen(open)
    setLinkError(null)
    if (open) {
      const existingHref = editor.getAttributes("link").href as string | undefined
      setLinkUrl(existingHref || "")
    }
  }

  const applyLink = () => {
    const trimmed = linkUrl.trim()
    if (!trimmed) {
      editor.chain().focus().unsetLink().run()
      setLinkOpen(false)
      return
    }
    const candidate = /^https?:\/\//i.test(trimmed) || trimmed.startsWith("/")
      ? trimmed
      : `https://${trimmed}`
    const safe = sanitizeForumHref(candidate)
    if (!safe) {
      setLinkError("Enter a valid https:// or http:// URL")
      return
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: safe })
      .run()
    setLinkError(null)
    setLinkOpen(false)
  }

  const applyColor = (hex: string) => {
    const safe = sanitizeCssColor(hex)
    if (!safe) return
    editor.chain().focus().setColor(safe).run()
    setCustomHex(safe)
    setColorOpen(false)
  }

  const clearColor = () => {
    editor.chain().focus().unsetColor().run()
    setColorOpen(false)
  }

  return (
    <div
      className="flex flex-wrap items-center gap-0.5 px-2.5 py-2"
      style={{
        backgroundColor: "var(--surface-bg)",
        borderBottom: "1px solid var(--border-color)",
      }}
    >
      {/* History */}
      <ToolbarButton
        onClick={() => editor.chain().focus().undo().run()}
        disabled={disabled || !editor.can().undo()}
        title="Undo"
      >
        <Undo2 className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().redo().run()}
        disabled={disabled || !editor.can().redo()}
        title="Redo"
      >
        <Redo2 className="w-4 h-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Headings / Paragraph */}
      <ToolbarButton
        onClick={() => editor.chain().focus().setParagraph().run()}
        isActive={editor.isActive("paragraph")}
        disabled={disabled}
        title="Paragraph"
      >
        <Pilcrow className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        isActive={editor.isActive("heading", { level: 1 })}
        disabled={disabled}
        title="Heading 1"
      >
        <Heading1 className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        isActive={editor.isActive("heading", { level: 2 })}
        disabled={disabled}
        title="Heading 2"
      >
        <Heading2 className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        isActive={editor.isActive("heading", { level: 3 })}
        disabled={disabled}
        title="Heading 3"
      >
        <Heading3 className="w-4 h-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Inline Text Formatting */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBold().run()}
        isActive={editor.isActive("bold")}
        disabled={disabled}
        title="Bold"
      >
        <Bold className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleItalic().run()}
        isActive={editor.isActive("italic")}
        disabled={disabled}
        title="Italic"
      >
        <Italic className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        isActive={editor.isActive("underline")}
        disabled={disabled}
        title="Underline"
      >
        <UnderlineIcon className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleStrike().run()}
        isActive={editor.isActive("strike")}
        disabled={disabled}
        title="Strikethrough"
      >
        <Strikethrough className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleCode().run()}
        isActive={editor.isActive("code")}
        disabled={disabled}
        title="Inline code"
      >
        <Code className="w-4 h-4" />
      </ToolbarButton>

      {/* Text Color Picker */}
      <Popover open={colorOpen} onOpenChange={setColorOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            title="Text color"
            aria-label="Text color"
            className="h-8 px-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 hover:opacity-80"
            style={{
              backgroundColor: currentColor
                ? "color-mix(in srgb, var(--brand-color) 10%, transparent)"
                : "transparent",
              color: "var(--text-primary)",
              border: "1px solid transparent",
            }}
          >
            <Palette className="w-4 h-4" />
            <span
              className="w-3 h-3 rounded-full flex-shrink-0"
              style={{
                backgroundColor: currentColor || "var(--text-primary)",
                border: "1px solid var(--border-color)",
              }}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-64 p-3 rounded-none"
          style={{
            backgroundColor: "var(--surface-bg)",
            border: "1px solid var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          <p
            className="font-montserrat text-[11px] font-bold uppercase tracking-[0.12em] mb-2.5"
            style={{ color: "var(--text-muted)" }}
          >
            Text Color
          </p>
          <div className="grid grid-cols-5 gap-2 mb-3">
            {TEXT_COLOR_SWATCHES.map((swatch) => {
              const isCurrent =
                currentColor.toUpperCase() === swatch.hex.toUpperCase()
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => applyColor(swatch.hex)}
                  title={swatch.label}
                  aria-label={swatch.label}
                  className="h-7 w-full transition-transform hover:scale-105 cursor-pointer"
                  style={{
                    backgroundColor: swatch.hex,
                    border: isCurrent
                      ? "2px solid var(--text-primary)"
                      : "1px solid var(--border-color)",
                  }}
                />
              )
            })}
          </div>
          <div className="flex items-center gap-2 mb-2.5">
            <input
              type="color"
              value={sanitizeCssColor(customHex) || "#FA4860"}
              onChange={(e) => setCustomHex(e.target.value.toUpperCase())}
              className="w-8 h-8 p-0.5 cursor-pointer bg-transparent"
              style={{ border: "1px solid var(--border-color)" }}
              aria-label="Custom color picker"
            />
            <input
              type="text"
              value={customHex}
              onChange={(e) => setCustomHex(e.target.value)}
              placeholder="#FA4860"
              maxLength={7}
              className="flex-1 px-2.5 py-1.5 font-mono text-xs focus:outline-none"
              style={{
                backgroundColor: "var(--global-bg)",
                border: "1px solid var(--border-color)",
                color: "var(--text-primary)",
              }}
            />
            <button
              type="button"
              onClick={() => applyColor(customHex)}
              className="px-2.5 py-1.5 font-montserrat text-xs font-semibold cursor-pointer hover:opacity-90"
              style={{
                backgroundColor: "var(--brand-color)",
                color: "#FFFFFF",
              }}
            >
              Apply
            </button>
          </div>
          <button
            type="button"
            onClick={clearColor}
            className="w-full py-1.5 font-montserrat text-xs font-medium transition-opacity hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: "var(--global-bg)",
              border: "1px solid var(--border-color)",
              color: "var(--text-secondary)",
            }}
          >
            Reset to default color
          </button>
        </PopoverContent>
      </Popover>

      <ToolbarDivider />

      {/* Alignment */}
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign("left").run()}
        isActive={editor.isActive({ textAlign: "left" })}
        disabled={disabled}
        title="Align left"
      >
        <AlignLeft className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign("center").run()}
        isActive={editor.isActive({ textAlign: "center" })}
        disabled={disabled}
        title="Align center"
      >
        <AlignCenter className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign("right").run()}
        isActive={editor.isActive({ textAlign: "right" })}
        disabled={disabled}
        title="Align right"
      >
        <AlignRight className="w-4 h-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Lists & Blocks */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        isActive={editor.isActive("bulletList")}
        disabled={disabled}
        title="Bullet list"
      >
        <List className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        isActive={editor.isActive("orderedList")}
        disabled={disabled}
        title="Numbered list"
      >
        <ListOrdered className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        isActive={editor.isActive("blockquote")}
        disabled={disabled}
        title="Quote"
      >
        <Quote className="w-4 h-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
        disabled={disabled}
        title="Horizontal divider"
      >
        <Minus className="w-4 h-4" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Link */}
      <Popover open={linkOpen} onOpenChange={handleOpenLinkPopover}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            title="Insert link"
            aria-label="Insert link"
            className="h-8 min-w-8 px-1.5 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 hover:opacity-80"
            style={{
              backgroundColor: editor.isActive("link")
                ? "color-mix(in srgb, var(--brand-color) 16%, transparent)"
                : "transparent",
              color: editor.isActive("link")
                ? "var(--brand-color)"
                : "var(--text-primary)",
              border: editor.isActive("link")
                ? "1px solid color-mix(in srgb, var(--brand-color) 45%, transparent)"
                : "1px solid transparent",
            }}
          >
            <Link2 className="w-4 h-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-80 p-3 rounded-none"
          style={{
            backgroundColor: "var(--surface-bg)",
            border: "1px solid var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          <p
            className="font-montserrat text-[11px] font-bold uppercase tracking-[0.12em] mb-2"
            style={{ color: "var(--text-muted)" }}
          >
            Link URL
          </p>
          <div className="flex gap-2">
            <input
              type="url"
              placeholder="https://..."
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value)
                setLinkError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  applyLink()
                }
              }}
              className="flex-1 px-2.5 py-1.5 font-montserrat text-xs focus:outline-none"
              style={{
                backgroundColor: "var(--global-bg)",
                border: "1px solid var(--border-color)",
                color: "var(--text-primary)",
              }}
            />
            <button
              type="button"
              onClick={applyLink}
              className="px-3 py-1.5 font-montserrat text-xs font-semibold cursor-pointer hover:opacity-90"
              style={{
                backgroundColor: "var(--brand-color)",
                color: "#FFFFFF",
              }}
            >
              Apply
            </button>
          </div>
          {linkError && (
            <p
              className="mt-1.5 font-montserrat text-[11px]"
              style={{ color: "var(--error-color)" }}
            >
              {linkError}
            </p>
          )}
          {editor.isActive("link") && (
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().unsetLink().run()
                setLinkOpen(false)
              }}
              className="mt-2 w-full py-1.5 inline-flex items-center justify-center gap-1.5 font-montserrat text-xs font-medium cursor-pointer hover:opacity-80"
              style={{
                backgroundColor: "var(--global-bg)",
                border: "1px solid var(--border-color)",
                color: "var(--text-secondary)",
              }}
            >
              <Unlink className="w-3.5 h-3.5" />
              Remove link
            </button>
          )}
        </PopoverContent>
      </Popover>

      {/* Clear Formatting */}
      <ToolbarButton
        onClick={() =>
          editor.chain().focus().clearNodes().unsetAllMarks().run()
        }
        disabled={disabled}
        title="Clear formatting"
      >
        <RemoveFormatting className="w-4 h-4" />
      </ToolbarButton>
    </div>
  )
}

export function ForumRichTextEditor({
  content,
  onChange,
  placeholder = "Write your topic content. Use headings, colors, lists, and formatting for a clear post...",
  disabled = false,
}: ForumRichTextEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
      }),
      TextStyle,
      Color,
      Underline,
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        protocols: ["http", "https"],
        HTMLAttributes: {
          rel: "noopener noreferrer nofollow",
          target: "_blank",
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content,
    onUpdate: ({ editor: current }) => {
      onChange(current.getHTML())
    },
    editorProps: {
      attributes: {
        class:
          "forum-editor-prose min-h-[260px] px-4 py-3.5 font-montserrat text-[14px] md:text-[15px] leading-[25px] focus:outline-none",
      },
    },
  })

  React.useEffect(() => {
    if (editor) {
      editor.setEditable(!disabled)
    }
  }, [editor, disabled])

  return (
    <div
      className="w-full transition-colors"
      style={{
        backgroundColor: "var(--form-input-bg, var(--global-bg))",
        border: "1px solid var(--form-input-border, var(--border-color))",
        color: "var(--form-input-text, var(--text-primary))",
      }}
    >
      <ForumEditorToolbar editor={editor} disabled={disabled} />
      <EditorContent editor={editor} />
    </div>
  )
}
