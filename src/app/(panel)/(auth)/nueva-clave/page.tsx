import type { Metadata } from "next";
import Link from "next/link";
import { updatePassword } from "../actions";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Nueva contraseña" };

export default function NewPasswordPage() {
  return (
    <AuthForm
      title="Crea una nueva contraseña"
      action={updatePassword}
      submitLabel="Guardar contraseña"
      fields={[
        { name: "password", label: "Nueva contraseña", type: "password", autoComplete: "new-password" },
        { name: "confirm", label: "Repite la contraseña", type: "password", autoComplete: "new-password" },
      ]}
      footer={
        <Link href="/dashboard" className="underline underline-offset-4">
          Volver al panel
        </Link>
      }
    />
  );
}
