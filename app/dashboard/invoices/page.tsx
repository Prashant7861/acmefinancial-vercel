import InvoiceManager from "@/components/invoice-manager";
import { requireMfaSession } from "@/lib/require-mfa";

export default async function InvoicesPage() {
  await requireMfaSession();
  return <InvoiceManager />;
}

