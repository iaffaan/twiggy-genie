"use client";
import type { ActiveToolState } from "../../lib/agent-stream";

function humanizeToolName(tool: string): string {
  switch (tool) {
    case "search_restaurants":
      return "Searching restaurants";
    case "get_menu":
      return "Checking menu";
    case "add_to_cart":
      return "Updating cart";
    case "view_cart":
      return "Viewing cart";
    case "preview_order":
      return "Preparing order preview";
    case "place_order":
      return "Verifying order confirmation";
    case "track_order":
      return "Tracking order";
    case "cancel_order":
      return "Verifying cancellation";
    default:
      return "Processing";
  }
}

export function ToolStatusPill({
  tool,
  streaming,
}: {
  tool: ActiveToolState | null;
  streaming: boolean;
}) {
  if (!tool && !streaming) return null;

  const isRunning = tool ? tool.status === "running" : streaming;
  const isFailed = tool?.status === "failed";
  const dotColor = isFailed ? "bg-[#F9A83B]" : isRunning ? "bg-[#EED8FF]" : "bg-[#F9A83B]";
  const text = tool
    ? tool.status === "running"
      ? `${humanizeToolName(tool.tool)}…`
      : tool.summary || humanizeToolName(tool.tool)
    : "Thinking…";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="genie-pill-dark genie-enter inline-flex max-w-full items-center gap-2.5 px-3.5 py-2 shadow-none"
    >
      <span
        aria-hidden="true"
        className={`size-2 shrink-0 rounded-full ${dotColor} ${isRunning ? "genie-dot-pulse" : ""}`}
      />
      <span className="genie-micro truncate text-[#FCFBF2]">{text}</span>
      {tool?.durationMs !== undefined && !isRunning && (
        <span className="shrink-0 font-mono text-[11px] text-[#E5E4DA]">
          {(tool.durationMs / 1000).toFixed(1)}s
        </span>
      )}
    </div>
  );
}
