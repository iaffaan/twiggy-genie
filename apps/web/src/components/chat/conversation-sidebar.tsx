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

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E5E4DA] pt-3 text-xs font-semibold">
        <Link
          href="/profile"
          className="text-[#141414] underline decoration-[#E5E4DA] underline-offset-2 hover:decoration-[#141414]"
        >
          Profile
        </Link>
        {onOpenApprovals ? (
          <button
            type="button"
            onClick={onOpenApprovals}
            className="inline-flex cursor-pointer items-center gap-1.5 text-[#141414] underline decoration-[#E5E4DA] underline-offset-2 hover:decoration-[#141414]"
          >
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
            className="text-[#141414] underline decoration-[#E5E4DA] underline-offset-2 hover:decoration-[#141414]"
          >
            Approvals
          </Link>
        )}
        <Link href="/" className="text-[#525148] hover:text-[#141414]">
          Home
        </Link>
      </div>
    </aside>
  );
}
