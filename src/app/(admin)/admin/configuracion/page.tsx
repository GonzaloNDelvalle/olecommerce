import { Suspense } from "react";
import {
  getAdminStoreAccess,
  getAdminStoreSettings,
} from "@/modules/admin/actions/admin-settings.actions";
import { StoreSettingsForm } from "@/modules/admin/components/StoreSettingsForm";
import { StoreAccessCard } from "@/modules/admin/components/StoreAccessCard";
import {
  AdminPageHeader,
  AdminSkeleton,
} from "@/modules/admin/components/AdminUi";

async function SettingsContent() {
  const [settings, access] = await Promise.all([
    getAdminStoreSettings(),
    getAdminStoreAccess(),
  ]);
  return (
    <div className="space-y-6">
      <StoreAccessCard initial={access} />
      <StoreSettingsForm initial={settings} />
    </div>
  );
}

export default function AdminSettingsPage() {
  return (
    <div className="max-w-4xl">
      <AdminPageHeader
        title="Configuración de la tienda"
        description="Datos de contacto y de transferencia bancaria que se muestran en el checkout y en los emails."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}
