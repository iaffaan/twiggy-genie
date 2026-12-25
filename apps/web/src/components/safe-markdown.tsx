"use client";
import { Fragment } from "react";
import { parseSafeMarkdown, type SafeInlineNode } from "../lib/markdown-parser";

function renderInline(nodes: SafeInlineNode[], keyPrefix: string) {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text": {
        const lines = node.value.split("\n");
        if (lines.length === 1) return <Fragment key={key}>{node.value}</Fragment>;
        return (
          <Fragment key={key}>
            {lines.map((line, i) => (
              <Fragment key={`${key}-l${i}`}>
                {i > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </Fragment>
        );
      }
      case "strong":
        return (
          <strong key={key} className="font-bold text-[#141414]">
            {renderInline(node.children, key)}
          </strong>
        );
      case "em":
        return (
          <em key={key} className="italic">
            {renderInline(node.children, key)}
          </em>
        );
      case "code":
        return (
          <code
            key={key}
            className="rounded-md border border-[#E5E4DA] bg-[#FCFBF2] px-1.5 py-0.5 font-mono text-[0.88em] text-[#141414]"
          >
            {node.value}
          </code>
        );
      case "link": {
        const isExternal = node.href.startsWith("http://") || node.href.startsWith("https://");
        return (
          <a
            key={key}
            href={node.href}
            className="font-semibold text-[#1652F0] underline decoration-[#1652F0]/40 underline-offset-2 hover:decoration-[#1652F0]"
            {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {node.label}
          </a>
        );
      }
    }
  });
}

export function SafeMarkdown({ content }: { content: string }) {
  const blocks = parseSafeMarkdown(content);
  if (blocks.length === 0) return null;

  return (
    <div className="space-y-2.5 text-[0.95rem] leading-relaxed text-[#141414]">
      {blocks.map((block, index) => {
        const key = `b-${index}`;
        switch (block.type) {
          case "heading": {
            const cls =
              block.level <= 2
                ? "text-base font-bold tracking-tight text-[#141414]"
                : "text-[0.95rem] font-bold text-[#141414]";
            if (block.level === 1)
              return (
                <h3 key={key} className={cls}>
                  {renderInline(block.children, key)}
                </h3>
              );
            if (block.level === 2)
              return (
                <h4 key={key} className={cls}>
                  {renderInline(block.children, key)}
                </h4>
              );
            return (
              <h5 key={key} className={cls}>
                {renderInline(block.children, key)}
              </h5>
            );
          }
          case "paragraph":
            return <p key={key}>{renderInline(block.children, key)}</p>;
          case "ul":
            return (
              <ul key={key} className="list-disc space-y-1.5 pl-5 marker:text-[#1652F0]">
                {block.items.map((item, i) => (
                  <li key={`${key}-i${i}`}>{renderInline(item, `${key}-i${i}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol
                key={key}
                start={block.start}
                className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-[#141414]"
              >
                {block.items.map((item, i) => (
                  <li key={`${key}-i${i}`}>
                    {renderInline(item.children, `${key}-i${i}`)}
                    {item.subItems && item.subItems.length > 0 && (
                      <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-[#1652F0]">
                        {item.subItems.map((sub, j) => (
                          <li key={`${key}-i${i}-s${j}`}>
                            {renderInline(sub, `${key}-i${i}-s${j}`)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            );
        }
      })}
    </div>
  );
}
