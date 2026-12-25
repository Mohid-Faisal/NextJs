"use client";

import { useRouter } from "next/navigation";
import { SuperAdminGuard } from "@/components/dashboard";
import { PlanForm } from "@/components/dashboard/saas/PlanForm";

export default function CreatePlanPage() {
  const router = useRouter();

  return (
    <SuperAdminGuard
      showBackLink
      backHref="/dashboard/saas/plans"
      backLabel="Back to Plans"
      title="Create Plan"
      description="Manage subscription plans available to organizations."
    >
      <PlanForm
        mode="create"
        onCancel={() => router.push("/dashboard/saas/plans")}
        onSuccess={() => router.push("/dashboard/saas/plans")}
      />
    </SuperAdminGuard>
  );
}
