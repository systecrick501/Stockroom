import { CustomerForm } from "@/components/customer-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";

export default async function NewCustomerPage() {
  const viewer = await pageViewer();
  return (
    <>
      <PageHeader title="Add customer" back={{ href: "/customers", label: "Customers" }} />
      {hasRole(viewer, "staff") ? <Card className="max-w-2xl"><CustomerForm /></Card> : <ReadOnlyNotice />}
    </>
  );
}
