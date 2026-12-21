import { redirect } from "next/navigation";

export default function RolesAndPermissionsRedirectPage() {
  redirect("/dashboard/users?tab=roles");
}
