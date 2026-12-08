import { formatMinor } from "@/lib/money";
import { listCampaigns, type CampaignSummary } from "@/modules/account-catalog";
import { SearchableList } from "../../searchable-list";
import { AccountBadge, ErrorBox, metaErrorMessage, WizardShell } from "../../wizard-ui";
import { loadWizard, MODES, parseMode } from "../../wizard";

type Params = Promise<{ accountId: string; mode: string }>;

async function Campaigns({ params }: { params: Params }) {
  const { accountId, mode: rawMode } = await params;
  const mode = parseMode(rawMode);
  const { client, account } = await loadWizard(accountId);

  let campaigns: CampaignSummary[];
  try {
    campaigns = await listCampaigns(client, account.id);
  } catch (e) {
    const message = metaErrorMessage(e);
    if (message) return <ErrorBox>Facebook refused to list campaigns: {message}</ErrorBox>;
    throw e;
  }

  return (
    <div className="flex flex-col gap-4">
      <AccountBadge name={account.name} id={account.id} timezone={account.timezone} />
      <p className="text-sm opacity-70">{MODES[mode].description}</p>
      <SearchableList
        noun="campaigns"
        empty="This ad account has no campaigns (archived and deleted ones are hidden)."
        items={campaigns.map((c) => ({
          key: c.id,
          href: `/new/${account.id}/${mode}/${c.id}`,
          title: c.name,
          idText: c.id,
          lines: [
            `${c.objective || "unknown objective"} · ${c.effectiveStatus || c.status}`,
            c.budgetLevel === "campaign"
              ? `Campaign budget${c.budgetMinor !== null ? `: ${c.budgetType} ${formatMinor(c.budgetMinor, account.currency)}` : ""}`
              : "Budget per ad set",
          ],
        }))}
      />
    </div>
  );
}

export default function CampaignsPage({ params }: { params: Params }) {
  return (
    <WizardShell step="Step 3 of the wizard" title="Choose the source campaign" back={{ href: "./", label: "Change mode" }}>
      <Campaigns params={params} />
    </WizardShell>
  );
}
