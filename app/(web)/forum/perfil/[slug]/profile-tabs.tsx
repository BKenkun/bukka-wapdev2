"use client"

import { useState } from "react"
import Link from "next/link"
import { Heart, MessageSquare } from "lucide-react"

interface Post {
  id: string
  title: string
  description: string
  likes: number
  responses: number
  timeAgo: string
}

interface Reply {
  id: string
  postId: string
  postTitle: string
  content: string
  timeAgo: string
}

interface ProfileTabsProps {
  posts: Post[]
  replies: Reply[]
}

const tabs = ["Topics Created", "Replies"] as const

export function ProfileTabs({ posts, replies }: ProfileTabsProps) {
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Topics Created")

  return (
    <div
      className="p-5 md:p-6"
      style={{
        backgroundColor: "var(--surface-bg)",
        border: "1px solid var(--border-color)",
      }}
    >
      {/* Tabs */}
      <div
        className="flex items-center gap-6 mb-5"
        style={{ borderBottom: "1px solid var(--border-color)" }}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab
          const count = tab === "Topics Created" ? posts.length : replies.length
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className="pb-3 font-montserrat text-[14px] font-semibold transition-colors cursor-pointer -mb-px tabular-nums"
              style={{
                color: isActive ? "var(--brand-color)" : "var(--text-muted)",
                borderBottom: isActive
                  ? "2px solid var(--brand-color)"
                  : "2px solid transparent",
              }}
            >
              {tab} ({count})
            </button>
          )
        })}
      </div>

      {/* Posts List */}
      {activeTab === "Topics Created" && (
        <div className="flex flex-col divide-y" style={{ borderColor: "var(--border-color)" }}>
          {posts.length === 0 ? (
            <p
              className="font-montserrat text-[14px] text-center py-10"
              style={{ color: "var(--text-muted)" }}
            >
              This member has not created any topics yet.
            </p>
          ) : (
            posts.map((post) => (
              <Link
                key={post.id}
                href={`/forum/${post.id}`}
                className="group block py-4 first:pt-0 last:pb-0 transition-opacity hover:opacity-80"
                style={{ borderColor: "var(--border-color)" }}
              >
                <h3
                  className="font-montserrat text-[15px] md:text-[16px] font-semibold leading-[24px] mb-1"
                  style={{ color: "var(--text-primary)" }}
                >
                  {post.title}
                </h3>
                <p
                  className="font-montserrat text-[13px] md:text-[14px] leading-[21px] mb-2.5 line-clamp-2"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {post.description}
                </p>
                <div
                  className="flex items-center gap-4 font-montserrat text-[12px] tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span
                    className="inline-flex items-center gap-1 font-medium"
                    style={{ color: post.likes > 0 ? "var(--brand-color)" : "var(--text-muted)" }}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    {post.likes} {post.likes === 1 ? "like" : "likes"}
                  </span>
                  <span
                    className="inline-flex items-center gap-1"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {post.responses} {post.responses === 1 ? "reply" : "replies"}
                  </span>
                  <span>{post.timeAgo}</span>
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {/* Replies List */}
      {activeTab === "Replies" && (
        <div className="flex flex-col divide-y" style={{ borderColor: "var(--border-color)" }}>
          {replies.length === 0 ? (
            <p
              className="font-montserrat text-[14px] text-center py-10"
              style={{ color: "var(--text-muted)" }}
            >
              This member has not replied to any topics yet.
            </p>
          ) : (
            replies.map((reply) => (
              <Link
                key={reply.id}
                href={`/forum/${reply.postId}`}
                className="group block py-4 first:pt-0 last:pb-0 transition-opacity hover:opacity-80"
                style={{ borderColor: "var(--border-color)" }}
              >
                <p
                  className="font-montserrat text-[11px] uppercase tracking-[0.1em] mb-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  In reply to:{" "}
                  <span className="font-semibold" style={{ color: "var(--brand-color)" }}>
                    {reply.postTitle}
                  </span>
                </p>
                <p
                  className="font-montserrat text-[14px] leading-[22px] mb-2 line-clamp-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  {reply.content}
                </p>
                <span
                  className="font-montserrat text-[12px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {reply.timeAgo}
                </span>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  )
}
