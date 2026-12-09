import MailboxManager from "@/components/mailbox-manager";
import { requireMfaSession } from "@/lib/require-mfa";

export default async function MailboxPage() {
  const session = await requireMfaSession();
  return <MailboxManager userEmail={session.user.email} userName={session.user.name} />;
}

