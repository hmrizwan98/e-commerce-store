import React, { Suspense } from "react";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import { ADMIN_AUTH_STYLE } from "@/components/admin/adminAuthStyle";

export default function AdminResetPasswordPage() {
  return (
    <div style={ADMIN_AUTH_STYLE} className="min-h-screen flex items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-lg p-8">
        <h1 className="text-2xl font-semibold text-center text-neutral-900 mb-8">Reset your password</h1>
        <Suspense fallback={null}>
          <ResetPasswordForm loginPath="/admin/login" />
        </Suspense>
      </div>
    </div>
  );
}
