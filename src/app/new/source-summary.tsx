import type { AdAccountSummary, AdSetSummary, CampaignSummary } from "@/modules/account-catalog";
import { formatMinor } from "@/lib/money";
import { formatMetaTime, MODES, type Mode } from "./wizard";

const budgetText = (type: string | null, minor: number | null, currency: string) =>
  type && minor !== null ? `${type === "daily" ? "Daily" : "Lifetime"} ${formatMinor(minor, currency)}` : null;

/** What the copies will be based on, and what the person sets next. */
export function SourceSummary({
  account,
  mode,
  campaign,
  adSet,
}: {
  account: AdAccountSummary;
  mode: Mode;
  campaign: CampaignSummary;
  adSet: AdSetSummary;
}) {
  const campaignBudget = budgetText(campaign.budgetType, campaign.budgetMinor, account.currency);
  const adSetBudget = budgetText(adSet.budgetType, adSet.budgetMinor, account.currency);
  const start = formatMetaTime(adSet.startTime, account.timezone);
  const end = formatMetaTime(adSet.endTime, account.timezone);
  const datesOnly = mode === "ad-set" && campaign.budgetLevel === "campaign";

  const rows: [string, string][] = [
    ["Mode", MODES[mode].title],
    ["Campaign", `${campaign.name} (${campaign.id})`],
    ["Objective", campaign.objective || "unknown"],
    ["Campaign status", campaign.effectiveStatus || campaign.status],
    [
      "Budget level",
      campaign.budgetLevel === "campaign"
        ? `Campaign budget${campaignBudget ? `: ${campaignBudget}` : ""}`
        : "Each ad set has its own budget",
    ],
    ["Ad set", `${adSet.name} (${adSet.id})`],
    ["Ad set status", adSet.effectiveStatus || adSet.status],
  ];
  if (adSetBudget) rows.push(["Ad set budget", adSetBudget]);
  rows.push(["Ad set schedule", `${start ?? "no start set"} → ${end ?? "no end date"}`]);

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border border-current/20 p-4 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="opacity-60">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="rounded-md border border-current/20 p-4 text-sm">
        <p className="font-medium">What you&apos;ll set for each copy</p>
        {datesOnly ? (
          <p className="mt-1 opacity-80">
            <strong>Dates only.</strong> This campaign shares one budget across its ad sets, and the app never changes
            an existing campaign&apos;s budget.
          </p>
        ) : (
          <p className="mt-1 opacity-80">Budget type (daily or lifetime), amount, and start and end dates.</p>
        )}
        <p className="mt-1 opacity-60">
          Everything else is copied from this {mode === "campaign" ? "campaign and its ad set" : "ad set"}. Times are in{" "}
          {account.timezone}.
        </p>
      </div>

      <p className="text-sm opacity-70">Next: paste post links (built in Step 11).</p>
    </div>
  );
}
