import CustomerManager from "@/components/customer-manager";
import { requireMfaSession } from "@/lib/require-mfa";

export default async function CustomersPage() {
  await requireMfaSession();
  return <CustomerManager />;
}

