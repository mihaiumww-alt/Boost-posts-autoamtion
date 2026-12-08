import { notFound } from "next/navigation";
import { formatMinor } from "@/lib/money";
import {
  checkCampaignMode,
  getCampaign,
  listAdSets,
  SourceMismatchError,
  type AdSetSummary,
  type CampaignSummary,
} from "@/modules/account-catalog";
import { SearchableList } from "../../../searchable-list";
import { SourceSummary } from "../../../source-summary";
import { AccountBadge, ErrorBox, metaErrorMessage, WarningBox, WizardShell } from "../../../wizard-ui";
import { formatMetaTime, loadWizard, parseMode } from "../../../wizard";

type Params = Promise<{ accountId: string; mode: string; campaignId: string }>;

async function CampaignSource({ params }: { params: Params }) {
  const { accountId, mode: rawMode, campaignId } = await params;
  const mode = parseMode(rawMode);
  if (!/^\d+$/.test(campaignId)) notFound();
  const { client, account } = await loadWizard(accountId);

  let campaign: CampaignSummary;
  let adSets: AdSetSummary[];
  try {
    campaign = await getCampaign(client, account.id, campaignId);
    adSets = await listAdSets(client, campaign.id);
  } catch (e) {
    if (e instanceof SourceMismatchError) notFound();
    const message = metaErrorMessage(e);
    if (message) return <ErrorBox>Facebook refused to read this campaign: {message}</ErrorBox>;
    throw e;
  }

  if (mode === "campaign") {
    const check = checkCampaignMode(adSets);
    if (!check.ok) {
      return (
        <div className="flex flex-col gap-4">
          <AccountBadge name={account.name} id={account.id} timezone={account.timezone} />
          <WarningBox>
            <p className="font-medium">{campaign.name} can&apos;t be used in campaign mode.</p>
            <p className="mt-1">{check.reason}</p>
          </WarningBox>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <AccountBadge name={account.name} id={account.id} timezone={account.timezone} />
        <SourceSummary account={account} mode={mode} campaign={campaign} adSet={check.adSet} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <AccountBadge name={account.name} id={account.id} timezone={account.timezone} />
      <p className="text-sm">
        Campaign: <span className="font-medium">{campaign.name}</span>
        <span className="ml-2 opacity-70">
          {campaign.budgetLevel === "campaign" ? "· campaign budget (shared)" : "· budget per ad set"}
        </span>
      </p>
      <SearchableList
        noun="ad sets"
        empty="This campaign has no ad sets (archived and deleted ones are hidden)."
        items={adSets.map((s) => ({
          key: s.id,
          href: `/new/${account.id}/${mode}/${campaign.id}/${s.id}`,
          title: s.name,
          idText: s.id,
          lines: [
            s.effectiveStatus || s.status,
            s.budgetMinor !== null
              ? `${s.budgetType} ${formatMinor(s.budgetMinor, account.currency)}`
              : "Uses the campaign budget",
            `${formatMetaTime(s.startTime, account.timezone) ?? "no start"} → ${formatMetaTime(s.endTime, account.timezone) ?? "no end"}`,
          ],
        }))}
      />
    </div>
  );
}

export default function CampaignSourcePage({ params }: { params: Params }) {
  return (
    <WizardShell step="Step 3 of the wizard" title="Source" back={{ href: "./", label: "Choose another campaign" }}>
      <CampaignSource params={params} />
    </WizardShell>
  );
}
