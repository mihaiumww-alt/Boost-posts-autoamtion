import { notFound } from "next/navigation";
import {
  getAdSet,
  getCampaign,
  SourceMismatchError,
  type AdSetSummary,
  type CampaignSummary,
} from "@/modules/account-catalog";
import { SourceSummary } from "../../../../source-summary";
import { AccountBadge, ErrorBox, metaErrorMessage, WizardShell } from "../../../../wizard-ui";
import { loadWizard, parseMode } from "../../../../wizard";

type Params = Promise<{ accountId: string; mode: string; campaignId: string; adSetId: string }>;

async function AdSetSource({ params }: { params: Params }) {
  const { accountId, mode: rawMode, campaignId, adSetId } = await params;
  const mode = parseMode(rawMode);
  if (mode !== "ad-set" || !/^\d+$/.test(campaignId) || !/^\d+$/.test(adSetId)) notFound();
  const { client, account } = await loadWizard(accountId);

  let campaign: CampaignSummary;
  let adSet: AdSetSummary;
  try {
    campaign = await getCampaign(client, account.id, campaignId);
    adSet = await getAdSet(client, account.id, campaign.id, adSetId);
  } catch (e) {
    if (e instanceof SourceMismatchError) notFound();
    const message = metaErrorMessage(e);
    if (message) return <ErrorBox>Facebook refused to read this ad set: {message}</ErrorBox>;
    throw e;
  }

  return (
    <div className="flex flex-col gap-4">
      <AccountBadge name={account.name} id={account.id} timezone={account.timezone} />
      <SourceSummary account={account} mode={mode} campaign={campaign} adSet={adSet} />
    </div>
  );
}

export default function AdSetSourcePage({ params }: { params: Params }) {
  return (
    <WizardShell step="Step 3 of the wizard" title="Source" back={{ href: "./", label: "Choose another ad set" }}>
      <AdSetSource params={params} />
    </WizardShell>
  );
}
