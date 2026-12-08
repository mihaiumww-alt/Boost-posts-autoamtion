import Link from "next/link";
import { AccountBadge, WizardShell } from "../wizard-ui";
import { loadWizard, MODES, type Mode } from "../wizard";

type Params = Promise<{ accountId: string }>;

async function ModeChoice({ params }: { params: Params }) {
  const { accountId } = await params;
  const { account } = await loadWizard(accountId);
  return (
    <div className="flex flex-col gap-4">
      <AccountBadge name={account.name} id={account.id} timezone={account.timezone} />
      {(Object.keys(MODES) as Mode[]).map((mode) => (
        <Link
          key={mode}
          href={`/new/${account.id}/${mode}`}
          className="rounded-md border border-current/20 p-4 hover:bg-current/5"
        >
          <span className="block font-medium">{MODES[mode].title}</span>
          <span className="mt-1 block text-sm opacity-70">{MODES[mode].description}</span>
        </Link>
      ))}
    </div>
  );
}

export default function ModePage({ params }: { params: Params }) {
  return (
    <WizardShell step="Step 2 of the wizard" title="Separate ad set or separate campaign?" back={{ href: "/new", label: "Choose another account" }}>
      <ModeChoice params={params} />
    </WizardShell>
  );
}
