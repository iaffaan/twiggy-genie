"use client";
import Link from "next/link";
import { useState } from "react";
import { formatCustomerTime, type AgentConversationSummary } from "@twiggy/shared";

export function ConversationSidebar({
  conversations,
  activeId,
  loading,
  disabled,
  hasPendingApproval,
  onOpenApprovals,
  onOpenOrders,
  onSelect,
  onCreate,
  onDelete,
  onCloseMobile,
}: {
  conversations: readonly AgentConversationSummary[];
  activeId: string | null;
  loading: boolean;
  disabled: boolean;
  hasPendingApproval?: boolean;
  onOpenApprovals?: () => void;
  onOpenOrders?: () => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDelete: (id: string) => void;
  onCloseMobile?: () => void;
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <aside
      aria-label="Conversations"
      className="flex h-full flex-col border-r border-[#E5E4DA] bg-[#FCFBF2] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#141414]"
        >
          <span
            aria-hidden="true"
            className="grid size-7 place-items-center rounded-lg border-[1.5px] border-[#141414] bg-[#1652F0] text-sm text-white shadow-[2px_2px_0_#141414]"
          >
            ✦
          </span>
          <span>Twiggy Genie</span>
        </Link>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close conversations menu"
            className="genie-micro cursor-pointer rounded-lg border border-[#141414] bg-white px-2.5 py-1.5 text-[#141414] md:hidden"
          >
            Close
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onCreate}
        disabled={disabled}
        className="genie-cta mt-4 w-full cursor-pointer px-3.5 py-2.5 text-sm font-bold disabled:opacity-50"
      >
        + New conversation
      </button>

      <div className="mt-5 flex items-center justify-between">
        <span className="genie-micro text-[#525148]">History</span>
        <span className="rounded-full bg-[#EED8FF] px-2 py-0.5 text-[11px] font-bold text-[#141414]">
          {conversations.length}
        </span>
      </div>

      <nav
        aria-label="Conversation history"
        className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-0.5"
      >
        {loading && conversations.length === 0 ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading conversations">
            <div className="h-14 animate-pulse rounded-xl border border-[#E5E4DA] bg-white" />
            <div className="h-14 animate-pulse rounded-xl border border-[#E5E4DA] bg-white" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="genie-card p-3.5 text-xs text-[#525148]">
            No conversations yet. Start a new chat or send a message below.
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeId;
            const confirming = confirmDeleteId === conv.id;
            return (
              <div
                key={conv.id}
                className={`p-3 transition-colors ${isActive ? "genie-card-active" : "genie-card hover:border-[#141414]/40"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelect(conv.id)}
                    aria-current={isActive ? "page" : undefined}
                    className="min-w-0 flex-1 cursor-pointer text-left disabled:opacity-50"
                  >
                    <p className="truncate text-sm font-semibold text-[#141414]">
                      {conv.title || "Untitled conversation"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#525148]">
                      {conv.messageCount} msg · {formatCustomerTime(new Date(conv.updatedAt))}
                    </p>
                  </button>
                  {!confirming ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setConfirmDeleteId(conv.id)}
                      aria-label={`Delete conversation ${conv.title || "Untitled"}`}
                      className="shrink-0 cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-semibold text-[#525148] hover:bg-[#FEF2F2] hover:text-[#991B1B] disabled:opacity-50"
                    >
                      ×
                    </button>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDelete(conv.id);
                        }}
                        className="genie-micro cursor-pointer rounded bg-[#991B1B] px-1.5 py-0.5 text-white"
                      >
                        Del
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="genie-micro cursor-pointer rounded border border-[#E5E4DA] bg-white px-1.5 py-0.5 text-[#141414]"
                      >
                        No
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </nav>

      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#E5E4DA] pt-3">
        {onOpenOrders && (
          <button
            type="button"
            onClick={onOpenOrders}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#141414]/25 bg-white px-2.5 py-2 text-xs font-bold text-[#141414] transition-colors hover:border-[#141414] hover:bg-[#EED8FF]/45 hover:shadow-[2px_2px_0_#141414]"
          >
            <svg
              viewBox="0 0 16 16"
              className="size-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 2.5h10v11l-2-1.2-1.5 1.2-1.5-1.2-1.5 1.2-1.5-1.2L3 13.5z" />
              <path d="M5.5 6h5M5.5 8.5h3.5" />
            </svg>
            <span>Orders</span>
          </button>
        )}
        <Link
          href="/profile"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#141414]/25 bg-white px-2.5 py-2 text-xs font-bold text-[#141414] transition-colors hover:border-[#141414] hover:bg-[#EED8FF]/45 hover:shadow-[2px_2px_0_#141414]"
        >
          <svg
            viewBox="0 0 16 16"
            className="size-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="8" cy="5.5" r="2.5" />
            <path d="M3 13.5c.8-2.6 2.6-4 5-4s4.2 1.4 5 4" />
          </svg>
          <span>Profile</span>
        </Link>
        {onOpenApprovals ? (
          <button
            type="button"
            onClick={onOpenApprovals}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#141414]/25 bg-white px-2.5 py-2 text-xs font-bold text-[#141414] transition-colors hover:border-[#141414] hover:bg-[#F9A83B]/25 hover:shadow-[2px_2px_0_#141414]"
          >
            <svg
              viewBox="0 0 16 16"
              className="size-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8 2l5 2v4c0 3.2-2.2 5.4-5 6-2.8-.6-5-2.8-5-6V4z" />
              <path d="M6 8l1.4 1.4L10.3 6.5" />
            </svg>
            <span>Approvals</span>
            {hasPendingApproval && (
              <span
                aria-label="Pending approval"
                className="inline-block size-2 rounded-full border border-[#141414] bg-[#F9A83B]"
              />
            )}
          </button>
        ) : (
          <Link
            href="/approve"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#141414]/25 bg-white px-2.5 py-2 text-xs font-bold text-[#141414] transition-colors hover:border-[#141414] hover:bg-[#F9A83B]/25 hover:shadow-[2px_2px_0_#141414]"
          >
            <span>Approvals</span>
          </Link>
        )}
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5E4DA] bg-[#FCFBF2] px-2.5 py-2 text-xs font-bold text-[#525148] transition-colors hover:border-[#141414] hover:bg-white hover:text-[#141414] hover:shadow-[2px_2px_0_#141414]"
        >
          <svg
            viewBox="0 0 16 16"
            className="size-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2.5 7.5L8 2.8l5.5 4.7" />
            <path d="M4.2 6.8v6.2h7.6V6.8" />
          </svg>
          <span>Home</span>
        </Link>
      </div>
    </aside>
  );
}
