"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  formatCustomerTime,
  pendingApprovalResponseSchema,
  type AgentConversationSummary,
  type AgentPendingCancellation,
  type AgentTimings,
  type AgentUsage,
  type PendingApprovalResponse,
  type Profile,
} from "@twiggy/shared";
import { AccountError, call, feedback, profile as loadProfile } from "../../lib/account";
import {
  clearCart,
  createConversation,
  deleteConversation,
  fetchCart,
  getConversation,
  listConversations,
  removeCartItem,
  streamChat,
  updateCartItemQuantity,
} from "../../lib/agent-api";
import {
  attachRecommendationsToMessages,
  createInitialStreamTurnState,
  reduceAgentStreamEvent,
  setMessageRecommendations,
  type ActiveToolState,
  type CartSnapshot,
  type PublicPendingCheckout,
  type UiMessage,
} from "../../lib/agent-stream";
import { SafeMarkdown } from "../safe-markdown";
import { ApprovalsDrawer } from "./approvals-drawer";
import { CartPanel } from "./cart-panel";
import { CancellationConfirmCard, CheckoutPreviewCard } from "./checkout-preview-card";
import { ConversationSidebar } from "./conversation-sidebar";
import { EditorialLoader } from "./editorial-loader";
import { OrdersDrawer } from "./orders-drawer";
import { RecommendationCards } from "./recommendation-cards";
import { ToolStatusPill } from "./tool-status-pill";

const QUICK_PROMPTS = [
  "Bhai spicy veg suggest karo under 300, 30 min mein",
  "Show my cart",
  "Pehla wala cart mein add kar do",
];

export function ChatWorkspace() {
  const router = useRouter();
  const [user, setUser] = useState<Profile | null>(null);
  const [authError, setAuthError] = useState("");
  const [conversations, setConversations] = useState<AgentConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [pendingCheckout, setPendingCheckout] = useState<PublicPendingCheckout | null>(null);
  const [pendingCancellation, setPendingCancellation] = useState<AgentPendingCancellation | null>(
    null,
  );
  const [cart, setCart] = useState<CartSnapshot | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartMutating, setCartMutating] = useState(false);
  const [cartError, setCartError] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [convLoading, setConvLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [activeTool, setActiveTool] = useState<ActiveToolState | null>(null);
  const [lastUsage, setLastUsage] = useState<AgentUsage | null>(null);
  const [lastTimings, setLastTimings] = useState<AgentTimings | null>(null);
  const [streamError, setStreamError] = useState<{
    message: string;
    retryMessage: string;
  } | null>(null);
  const [bannerError, setBannerError] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [approvalState, setApprovalState] = useState<PendingApprovalResponse | null>(null);
  const [approvalLoading, setApprovalLoading] = useState(false);

  const refreshApproval = useCallback(async () => {
    setApprovalLoading(true);
    try {
      const response = await call("orders/approvals/pending", "GET");
      setApprovalState(pendingApprovalResponseSchema.parse(await response.json()));
    } catch {
      // Quietly keep previous state if background check fails; opening drawer shows Retry/Refresh.
    } finally {
      setApprovalLoading(false);
    }
  }, []);

  const hasPendingApproval =
    approvalState?.status === "PENDING" || approvalState?.status === "CHALLENGED";

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const refreshCart = useCallback(async () => {
    setCartLoading(true);
    setCartError("");
    try {
      const next = await fetchCart();
      setCart(next);
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setCartError(feedback(error));
    } finally {
      setCartLoading(false);
    }
  }, [router]);

  const mutateCart = useCallback(
    async (action: (version: number) => Promise<CartSnapshot | null>) => {
      if (!cart || cartMutating || cartLoading) return;
      setCartMutating(true);
      setCartError("");
      try {
        const updated = await action(cart.version);
        if (updated) {
          setCart(updated);
          setPendingCheckout(null);
        }
      } catch (error) {
        if (error instanceof AccountError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setCartError(feedback(error));
        if (error instanceof AccountError && error.status === 409) {
          void refreshCart();
        }
      } finally {
        setCartMutating(false);
      }
    },
    [cart, cartLoading, cartMutating, refreshCart, router],
  );

  const handleSetCartQuantity = useCallback(
    (dishId: string, quantity: number) => {
      void mutateCart((version) => updateCartItemQuantity(dishId, quantity, version));
    },
    [mutateCart],
  );

  const handleRemoveCartItem = useCallback(
    (dishId: string) => {
      void mutateCart((version) => removeCartItem(dishId, version));
    },
    [mutateCart],
  );

  const handleClearCart = useCallback(() => {
    void mutateCart((version) => clearCart(version));
  }, [mutateCart]);

  const refreshList = useCallback(async () => {
    setListLoading(true);
    try {
      const items = await listConversations(30);
      setConversations(items);
      return items;
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) {
        router.replace("/login");
        return [];
      }
      setBannerError(feedback(error));
      return [];
    } finally {
      setListLoading(false);
    }
  }, [router]);

  const openConversation = useCallback(
    async (convId: string) => {
      if (streaming) return;
      setConvLoading(true);
      setBannerError("");
      setStreamError(null);
      setActiveTool(null);
      setLastUsage(null);
      setLastTimings(null);
      try {
        const detail = await getConversation(convId);
        setActiveConvId(detail.id);
        setMessages(
          attachRecommendationsToMessages(
            detail.messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              createdAt: m.createdAt,
            })),
            detail.recommendations ?? [],
          ),
        );
        setPendingCheckout(detail.pendingCheckout ?? null);
        setPendingCancellation(detail.pendingCancellation ?? null);
        setMobileSidebarOpen(false);
        void refreshCart();
      } catch (error) {
        if (error instanceof AccountError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setBannerError(feedback(error));
      } finally {
        setConvLoading(false);
      }
    },
    [refreshCart, router, streaming],
  );

  // Initial session check + hydrate conversations & live cart.
  useEffect(() => {
    let active = true;
    loadProfile().then(
      async (p) => {
        if (!active) return;
        setUser(p);
        const [items] = await Promise.all([refreshList(), refreshCart(), refreshApproval()]);
        if (active && items.length > 0 && items[0]) {
          await openConversation(items[0].id);
        }
      },
      (error: unknown) => {
        if (!active) return;
        if (error instanceof AccountError && error.status === 401) {
          router.replace("/login");
        } else {
          setAuthError(feedback(error));
        }
      },
    );
    return () => {
      active = false;
      abortRef.current?.abort();
    };
    // Initial hydration runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll to bottom smoothly when messages or stream text change.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streaming, activeTool]);

  // Close mobile drawers on Escape.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileSidebarOpen(false);
        setMobileCartOpen(false);
        setApprovalsOpen(false);
        setOrdersOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleNewConversation = useCallback(async () => {
    if (streaming) return;
    setBannerError("");
    setStreamError(null);
    setActiveTool(null);
    setLastUsage(null);
    setLastTimings(null);
    try {
      const created = await createConversation();
      setActiveConvId(created.id);
      setMessages([]);
      setPendingCheckout(null);
      setPendingCancellation(null);
      setMobileSidebarOpen(false);
      void refreshList();
      composerRef.current?.focus();
    } catch (error) {
      if (error instanceof AccountError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setBannerError(feedback(error));
    }
  }, [refreshList, router, streaming]);

  const handleDeleteConversation = useCallback(
    async (convId: string) => {
      if (streaming) return;
      setBannerError("");
      try {
        await deleteConversation(convId);
        const remaining = await refreshList();
        if (activeConvId === convId) {
          setActiveConvId(null);
          setMessages([]);
          setPendingCheckout(null);
          setPendingCancellation(null);
          setActiveTool(null);
          setStreamError(null);
          if (remaining[0]) {
            await openConversation(remaining[0].id);
          }
        }
      } catch (error) {
        if (error instanceof AccountError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setBannerError(feedback(error));
      }
    },
    [activeConvId, openConversation, refreshList, router, streaming],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || streaming) return;

      setBannerError("");
      setStreamError(null);
      setDraft("");
      setStreaming(true);
      setLastUsage(null);
      setLastTimings(null);

      const userMsgId = `u-${Date.now()}`;
      const assistantMsgId = `a-${Date.now()}`;
      const nowIso = new Date().toISOString();

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", content: text, createdAt: nowIso },
        { id: assistantMsgId, role: "assistant", content: "", createdAt: nowIso, streaming: true },
      ]);

      let turnState = createInitialStreamTurnState();
      setActiveTool({ tool: "agent", label: "Thinking…", status: "running" });

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const result = await streamChat({
          ...(activeConvId ? { conversationId: activeConvId } : {}),
          message: text,
          signal: controller.signal,
          onEvent: (event) => {
            turnState = reduceAgentStreamEvent(turnState, event);

            if (event.type === "conversation" && turnState.conversationId) {
              setActiveConvId(turnState.conversationId);
            }
            if (
              event.type === "tool_started" ||
              event.type === "tool_completed" ||
              event.type === "tool_failed"
            ) {
              setActiveTool(turnState.activeTool);
            }
            if (event.type === "text_delta" || event.type === "done") {
              const latestText = turnState.completedReply ?? turnState.streamText;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: latestText,
                        streaming: event.type !== "done",
                      }
                    : m,
                ),
              );
            }
            if (event.type === "recommendations" && turnState.recommendations) {
              const recs = turnState.recommendations;
              setMessages((prev) => setMessageRecommendations(prev, assistantMsgId, recs));
            }
            if (event.type === "checkout_preview" && turnState.pendingCheckout) {
              setPendingCheckout(turnState.pendingCheckout);
              if (turnState.pendingCheckout.requiresHighValueApproval) {
                void refreshApproval();
              }
            }
            if (event.type === "high_value_approval_required") {
              void refreshApproval();
            }
            if (event.type === "order_placed") {
              setPendingCheckout(null);
              void refreshCart();
            }
            if (event.type === "cancellation_confirmation" && turnState.pendingCancellation) {
              setPendingCancellation(turnState.pendingCancellation);
            }
            if (event.type === "order_cancelled") {
              setPendingCancellation(null);
            }
            if (event.type === "cart_updated" && turnState.cart) {
              setCart(turnState.cart);
            }
            if (event.type === "tool_completed" && event.tool === "add_to_cart") {
              // Cart mutations invalidate any prior pending checkout preview.
              setPendingCheckout(null);
            }
            if (event.type === "metadata") {
              setLastUsage(turnState.usage);
              setLastTimings(turnState.timings);
            }
            if (event.type === "error" && turnState.error) {
              setActiveTool(null);
              setStreamError({
                message: `${turnState.error.message} No automatic retry was sent.`,
                retryMessage: text,
              });
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: m.content || "The request stopped before completing.",
                        streaming: false,
                        interrupted: true,
                      }
                    : m,
                ),
              );
            }
          },
        });

        // Stream closed cleanly without `done` or `error` -> treat as interrupted safely.
        if (!result.sawDone && !result.sawError && !controller.signal.aborted) {
          setActiveTool(null);
          setStreamError({
            message:
              "The response stream ended unexpectedly. No automatic retry was sent—refresh your cart before retrying.",
            retryMessage: text,
          });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: m.content || "Connection ended before completion.",
                    streaming: false,
                    interrupted: true,
                  }
                : m,
            ),
          );
        } else if (result.sawDone) {
          setActiveTool((prev) => (prev?.status === "running" ? null : prev));
          // Sync pending preview/cancellation strictly from authoritative server state on decline/confirm.
          const isCancelOrDecline =
            /\b(don'?t|do\s+not|no|nahi|mat|cancel\s+preview|keep\s+order)\b/i.test(text);
          if (isCancelOrDecline) {
            if (pendingCheckout) setPendingCheckout(null);
            if (pendingCancellation) setPendingCancellation(null);
            void refreshCart();
          }
        }

        void refreshList();
      } catch (error) {
        if (controller.signal.aborted) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content:
                      m.content || "Stream stopped. Check your cart if a change was in progress.",
                    streaming: false,
                    interrupted: true,
                  }
                : m,
            ),
          );
          setStreamError({
            message: "Streaming was stopped. No automatic retry was sent.",
            retryMessage: text,
          });
        } else if (error instanceof AccountError && error.status === 401) {
          router.replace("/login");
          return;
        } else {
          const msg = feedback(error);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: m.content || "Stream interrupted. Refresh your cart before retrying.",
                    streaming: false,
                    interrupted: true,
                  }
                : m,
            ),
          );
          setStreamError({
            message: `${msg} No automatic retry was sent.`,
            retryMessage: text,
          });
        }
        setActiveTool(null);
      } finally {
        abortRef.current = null;
        setActiveTool((prev) => (prev?.status === "running" ? null : prev));
        setStreaming(false);
        composerRef.current?.focus();
      }
    },
    [
      activeConvId,
      pendingCancellation,
      pendingCheckout,
      refreshApproval,
      refreshCart,
      refreshList,
      router,
      streaming,
    ],
  );

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void sendMessage(draft);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!streaming && draft.trim()) {
        void sendMessage(draft);
      }
    }
  }

  if (!user) {
    return (
      <main className="genie-shell grid min-h-svh place-items-center px-6">
        <div className="genie-card-active max-w-md p-8 text-center" role="status">
          <h1 className="genie-serif text-3xl text-[#141414]">Twiggy Genie</h1>
          <p className="mt-2 text-sm text-[#525148]">
            {authError || "Checking your authenticated session…"}
          </p>
          {authError && (
            <div className="mt-4 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="genie-cta cursor-pointer px-4 py-2 text-sm font-bold"
              >
                Retry
              </button>
              <Link
                href="/login"
                className="rounded-xl border border-[#141414] bg-white px-4 py-2 text-sm font-semibold text-[#141414]"
              >
                Sign in
              </Link>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <div className="genie-shell flex h-svh w-full overflow-hidden">
      {/* Desktop Left Sidebar */}
      <div className="hidden w-72 shrink-0 md:block">
        <ConversationSidebar
          conversations={conversations}
          activeId={activeConvId}
          loading={listLoading}
          disabled={streaming}
          hasPendingApproval={hasPendingApproval}
          onOpenApprovals={() => {
            setApprovalsOpen(true);
            void refreshApproval();
          }}
          onOpenOrders={() => setOrdersOpen(true)}
          onSelect={(id) => void openConversation(id)}
          onCreate={() => void handleNewConversation()}
          onDelete={(id) => void handleDeleteConversation(id)}
        />
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Conversations drawer"
        >
          <button
            type="button"
            aria-label="Close conversations backdrop"
            onClick={() => setMobileSidebarOpen(false)}
            className="fixed inset-0 bg-[#141414]/40"
          />
          <div className="relative z-10 h-full w-80 max-w-[85vw] shadow-xl">
            <ConversationSidebar
              conversations={conversations}
              activeId={activeConvId}
              loading={listLoading}
              disabled={streaming}
              hasPendingApproval={hasPendingApproval}
              onOpenApprovals={() => {
                setMobileSidebarOpen(false);
                setApprovalsOpen(true);
                void refreshApproval();
              }}
              onOpenOrders={() => {
                setMobileSidebarOpen(false);
                setOrdersOpen(true);
              }}
              onSelect={(id) => void openConversation(id)}
              onCreate={() => void handleNewConversation()}
              onDelete={(id) => void handleDeleteConversation(id)}
              onCloseMobile={() => setMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Center Chat Column */}
      <main className="flex min-w-0 flex-1 flex-col bg-[#FCFBF2]">
        <header className="flex items-center justify-between gap-3 border-b border-[#E5E4DA] bg-[#FCFBF2]/95 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open conversations"
              className="genie-micro cursor-pointer rounded-lg border border-[#141414] bg-white px-2.5 py-1.5 text-[#141414] md:hidden"
            >
              Chats
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-tight text-[#141414]">
                {activeConvId
                  ? conversations.find((c) => c.id === activeConvId)?.title || "Conversation"
                  : "New conversation"}
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#525148]">
                {user.city && <span>{user.city}</span>}
                {user.diet && (
                  <span className="genie-micro rounded-full bg-[#F9A83B] px-2 py-0.5 text-[#141414]">
                    {user.diet}
                  </span>
                )}
                {user.allergens.length > 0 && (
                  <span className="genie-micro rounded-full bg-[#EED8FF] px-2 py-0.5 text-[#141414]">
                    Excl: {user.allergens.join(", ")}
                  </span>
                )}
                {user.budget !== null && <span>Default ₹{user.budget}</span>}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            aria-label="Open cart drawer"
            className="genie-pill-dark genie-micro inline-flex shrink-0 cursor-pointer items-center gap-2 px-3 py-1.5 lg:hidden"
          >
            <span className="size-2 rounded-full bg-[#F9A83B]" aria-hidden="true" />
            <span>Cart {cart ? `(${cart.itemCount}) · ₹${cart.total}` : "(0)"}</span>
          </button>
        </header>

        {bannerError && (
          <div
            role="alert"
            className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B] sm:mx-6"
          >
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError("")}
              className="cursor-pointer font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Messages Scroll Area */}
        <section
          aria-label="Chat messages"
          aria-live="polite"
          aria-busy={streaming}
          className="flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-6"
        >
          {convLoading ? (
            <div className="mx-auto flex max-w-3xl flex-col items-center py-12">
              <EditorialLoader label="Loading conversation…" />
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex max-w-2xl flex-col items-center py-10 text-center sm:py-16">
              <span className="genie-micro rounded-full bg-[#EED8FF] px-3 py-1 text-[#141414]">
                English · Hindi · Hinglish
              </span>
              <h2 className="genie-serif mt-4 text-4xl leading-tight text-[#141414] sm:text-5xl">
                What are you craving today?
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-[#525148]">
                I search menus using your saved diet, allergies, and city over authenticated MCP
                tools—and never place an order without your explicit preview confirmation.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={streaming}
                    onClick={() => void sendMessage(prompt)}
                    className="genie-card cursor-pointer px-3.5 py-2 text-xs font-semibold text-[#141414] transition-colors hover:border-[#141414] disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <article
                    key={msg.id}
                    className={`genie-enter flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div className="mb-1 flex items-center gap-2 px-1">
                      <span className="genie-micro text-[#525148]">
                        {isUser ? "You" : "Twiggy Genie"}
                      </span>
                      {msg.createdAt && (
                        <span className="text-[11px] text-[#525148]">
                          {formatCustomerTime(new Date(msg.createdAt))}
                        </span>
                      )}
                    </div>
                    <div
                      className={`max-w-[92%] px-4 py-3 sm:max-w-[85%] ${
                        isUser
                          ? "rounded-2xl rounded-tr-sm border-[1.5px] border-[#141414] bg-[#141414] text-[#FCFBF2]"
                          : msg.interrupted
                            ? "rounded-2xl rounded-tl-sm border-[1.5px] border-[#F9A83B] bg-white text-[#141414]"
                            : "genie-card rounded-tl-sm"
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap text-[0.95rem] leading-relaxed">
                          {msg.content}
                        </p>
                      ) : msg.content ? (
                        <SafeMarkdown content={msg.content} />
                      ) : (
                        <span className="text-sm text-[#525148]">Working on your request…</span>
                      )}
                      {msg.streaming && (
                        <span
                          aria-hidden="true"
                          className="genie-dot-pulse ml-1 inline-block h-3.5 w-1.5 rounded-sm bg-[#1652F0] align-middle"
                        />
                      )}
                    </div>

                    {!isUser && msg.recommendations && msg.recommendations.length > 0 && (
                      <div className="w-full" data-testid={`recommendations-${msg.id}`}>
                        <RecommendationCards items={msg.recommendations} />
                      </div>
                    )}
                  </article>
                );
              })}

              {/* Pending Checkout Preview / Cancellation Confirmation Card */}
              {pendingCheckout && (
                <CheckoutPreviewCard
                  preview={pendingCheckout}
                  disabled={streaming}
                  onConfirm={() => void sendMessage("Yes, confirm.")}
                  onCancel={() => void sendMessage("Actually don't order.")}
                />
              )}
              {pendingCancellation && !pendingCheckout && (
                <CancellationConfirmCard
                  pending={pendingCancellation}
                  disabled={streaming}
                  onConfirm={() => void sendMessage("Yes, cancel my order.")}
                  onKeep={() => void sendMessage("No, keep my order.")}
                />
              )}

              {/* Live Tool Activity Floating Capsule */}
              {(streaming || activeTool) && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <ToolStatusPill tool={activeTool} streaming={streaming} />
                </div>
              )}

              {/* Recovery banner on SSE error / interruption (NO auto-retry) */}
              {streamError && (
                <div
                  role="alert"
                  className="genie-card-active bg-[#FEF2F2] p-4 text-xs text-[#991B1B]"
                >
                  <p className="font-semibold">{streamError.message}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshCart()}
                      className="genie-micro cursor-pointer rounded-lg border border-[#141414] bg-white px-3 py-1.5 text-[#141414]"
                    >
                      Refresh cart
                    </button>
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() => void sendMessage(streamError.retryMessage)}
                      className="genie-cta genie-micro cursor-pointer px-3 py-1.5"
                    >
                      Retry message
                    </button>
                  </div>
                </div>
              )}

              {lastTimings && !streaming && (
                <p className="px-1 text-[11px] text-[#525148]">
                  {(lastTimings.totalMs / 1000).toFixed(1)}s
                  {lastUsage?.totalTokens
                    ? ` · ${lastUsage.totalTokens.toLocaleString()} tokens`
                    : " · 0 model tokens"}
                </p>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </section>

        {/* Composer */}
        <footer className="border-t border-[#E5E4DA] bg-[#FCFBF2] px-4 py-3 sm:px-6 sm:py-4">
          <form onSubmit={handleSubmit} className="mx-auto flex max-w-3xl items-end gap-2.5">
            <label htmlFor="genie-composer" className="sr-only">
              Message Twiggy Genie
            </label>
            <textarea
              id="genie-composer"
              ref={composerRef}
              rows={1}
              value={draft}
              disabled={streaming}
              maxLength={2000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask in English, Hindi, or Hinglish… (Enter to send, Shift+Enter newline)"
              className="min-h-[46px] max-h-36 flex-1 resize-y rounded-[14px] border border-[#E5E4DA] bg-white px-4 py-3 text-[0.95rem] text-[#141414] placeholder:text-[#525148]/70 focus:border-[1.5px] focus:border-[#141414] focus:shadow-[3px_3px_0_#141414] focus:outline-none disabled:opacity-60"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="genie-pill-dark genie-micro h-[46px] shrink-0 cursor-pointer px-4"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim()}
                className="genie-cta h-[46px] shrink-0 cursor-pointer px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
              >
                Send
              </button>
            )}
          </form>
        </footer>
      </main>

      {/* Desktop Persistent Right Cart Panel */}
      <div className="hidden w-80 shrink-0 border-l border-[#E5E4DA] lg:block xl:w-96">
        <CartPanel
          cart={cart}
          loading={cartLoading}
          mutating={cartMutating}
          error={cartError}
          onRefresh={() => void refreshCart()}
          onSetQuantity={handleSetCartQuantity}
          onRemoveItem={handleRemoveCartItem}
          onClearCart={handleClearCart}
        />
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div
          className="fixed inset-0 z-40 flex justify-end lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Cart drawer"
        >
          <button
            type="button"
            aria-label="Close cart backdrop"
            onClick={() => setMobileCartOpen(false)}
            className="fixed inset-0 bg-[#141414]/40"
          />
          <div className="relative z-10 h-full w-80 max-w-[90vw] border-l-[1.5px] border-[#141414] shadow-xl">
            <CartPanel
              cart={cart}
              loading={cartLoading}
              mutating={cartMutating}
              error={cartError}
              onRefresh={() => void refreshCart()}
              onSetQuantity={handleSetCartQuantity}
              onRemoveItem={handleRemoveCartItem}
              onClearCart={handleClearCart}
              onCloseMobile={() => setMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* In-chat High-Value Approvals Drawer (cookie-only /api/orders/approvals/*) */}
      {approvalsOpen && (
        <ApprovalsDrawer
          state={approvalState}
          loading={approvalLoading}
          onStateChange={(next) => setApprovalState(next)}
          onRefresh={refreshApproval}
          onClose={() => setApprovalsOpen(false)}
        />
      )}

      {/* Owner-scoped Live Order-Tracking SSE Drawer (Phase 9A) */}
      {ordersOpen && <OrdersDrawer onClose={() => setOrdersOpen(false)} />}
    </div>
  );
}
