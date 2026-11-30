import { Suspense } from "react";
import { getAdminCoupons, getAdminPopup } from "@/modules/admin/actions/admin-coupons.actions";
import { CouponsManager } from "@/modules/admin/components/CouponsManager";
import { PopupForm } from "@/modules/admin/components/PopupForm";
import { AdminPageHeader, AdminSkeleton } from "@/modules/admin/components/AdminUi";

async function CouponsEditor() {
  const [coupons, popup] = await Promise.all([getAdminCoupons(), getAdminPopup()]);
  return (
    <div className="space-y-10">
      <CouponsManager coupons={coupons} />
      <PopupForm initial={popup} />
    </div>
  );
}

export default function AdminCouponsPage() {
  return (
    <div className="max-w-4xl">
      <AdminPageHeader
        title="Cupones y pop-up"
        description="Descuentos con vencimiento (bienvenida, cumpleaños y generales) y el pop-up de suscripción de la portada."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <CouponsEditor />
      </Suspense>
    </div>
  );
}
