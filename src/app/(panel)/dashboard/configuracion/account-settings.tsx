"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { changePassword } from "@/app/(panel)/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Pestaña «Mi cuenta» de Configuración: el correo de ingreso y el cambio de contraseña. */
export function AccountSettings({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changePassword, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.message) {
      toast.success(state.message);
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Contraseña</CardTitle>
        <CardDescription>
          Ingresas con <span className="font-medium text-foreground">{email}</span>. Usa al menos 8 caracteres combinando letras y números.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} action={action} className="flex max-w-sm flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-password">Nueva contraseña</Label>
            <Input id="new-password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirm-password">Repite la contraseña</Label>
            <Input id="confirm-password" name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
          </div>
          {state?.error ? (
            <p className="text-sm text-destructive" role="alert">
              {state.error}
            </p>
          ) : null}
          <Button type="submit" disabled={pending} className="self-start">
            {pending ? "Guardando…" : "Cambiar contraseña"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
