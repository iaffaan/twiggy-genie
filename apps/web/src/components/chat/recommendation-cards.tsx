"use client";
import type { AgentRecommendationRef } from "@twiggy/shared";
import { formatRank } from "../../lib/agent-stream";

function dietLabel(rec: AgentRecommendationRef): string | null {
  if (rec.jainFriendly) return "Jain";
  if (rec.vegType === "veg") return "Veg";
  if (rec.vegType === "egg") return "Egg";
  if (rec.vegType === "nonveg") return "Non-veg";
  return null;
}

export function RecommendationCards({ items }: { items: readonly AgentRecommendationRef[] }) {
  if (items.length === 0) return null;

  return (
    <section aria-label="Ranked recommendations" className="genie-enter mt-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="genie-micro text-[#525148]">Ranked options · Reply “Pehla wala” or “#1”</h3>
        <span className="rounded-full bg-[#EED8FF] px-2.5 py-0.5 text-[11px] font-bold text-[#141414]">
          {items.length} shown
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((rec) => {
          const isTop = rec.rank === 1;
          const diet = dietLabel(rec);
          const hasAllergens = Array.isArray(rec.allergens) && rec.allergens.length > 0;

          return (
            <article
              key={`${rec.rank}-${rec.dishId}`}
              data-testid={`rec-card-${rec.rank}`}
              data-rank={rec.rank}
              data-dish-id={rec.dishId}
              className={`flex flex-col justify-between p-4 ${isTop ? "genie-card-active" : "genie-card"}`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`genie-micro inline-flex items-center rounded-md px-2 py-0.5 ${
                        isTop
                          ? "bg-[#1652F0] text-white"
                          : "border border-[#E5E4DA] bg-[#FCFBF2] text-[#141414]"
                      }`}
                    >
                      {formatRank(rec.rank)}
                    </span>
                    {isTop && (
                      <span className="genie-micro rounded-md bg-[#EED8FF] px-2 py-0.5 text-[#141414]">
                        Top match
                      </span>
                    )}
                  </div>
                  <span className="text-right text-base font-extrabold tracking-tight text-[#141414]">
                    ₹{rec.estimatedTotal}
                  </span>
                </div>

                <h4 className="mt-2.5 text-[0.98rem] font-bold leading-snug text-[#141414]">
                  {rec.dishName}
                </h4>
                <p className="mt-0.5 text-xs text-[#525148]">
                  {rec.restaurantName} ·{" "}
                  <span className="font-mono text-[#141414]">{rec.dishId}</span>
                  {" · "}
                  <span className="font-mono">{rec.restaurantId}</span>
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="genie-micro rounded-full border border-[#E5E4DA] bg-[#FCFBF2] px-2.5 py-0.5 text-[#141414]">
                    {rec.etaMinutes} min
                  </span>
                  {diet && (
                    <span className="genie-micro rounded-full bg-[#F9A83B] px-2.5 py-0.5 text-[#141414]">
                      {diet}
                    </span>
                  )}
                  {rec.spiceLevel !== undefined && (
                    <span className="genie-micro rounded-full border border-[#E5E4DA] bg-[#FFFFFF] px-2.5 py-0.5 text-[#141414]">
                      Spice {rec.spiceLevel}/5
                    </span>
                  )}
                </div>
              </div>

              <p className="mt-3 border-t border-[#E5E4DA] pt-2 text-[11px] leading-snug text-[#525148]">
                {hasAllergens
                  ? `Listed allergens: ${rec.allergens!.join(", ")}. Cross-contact cannot be ruled out.`
                  : "No allergens listed in supplied info. Cross-contact cannot be ruled out."}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
