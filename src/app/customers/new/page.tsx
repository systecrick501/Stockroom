import { CustomerForm } from "@/components/customer-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { PERMISSION_MESSAGES } from "@/lib/roles";

export default async function NewCustomerPage() {
  const viewer = await pageViewer();
  return (
    <>
      <PageHeader title="Add customer" back={{ href: "/customers", label: "Customers" }} />
      {can(viewer, "manage_customers") ? (
        <Card className="max-w-2xl"><CustomerForm /></Card>
      ) : (
        <ReadOnlyNotice message={PERMISSION_MESSAGES.manage_customers} />
      )}
    </>
  );
}
