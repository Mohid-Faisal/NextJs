import { redirect } from "next/navigation";

export default function ShipmentSettingsRedirectPage() {
  redirect("/dashboard/settings?tab=services");
}
