import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Un enlace de correo que no se pudo validar (ya usado, vencido, abierto en otro navegador o «revisado»
 * antes por el correo). Si era para cambiar la contraseña y la persona ya tiene la sesión abierta,
 * se la lleva igual a «Nueva contraseña»: si no, el ingreso la mandaba al panel sin ningún aviso.
 */
export async function linkFailed(origin: string, next: string): Promise<NextResponse> {
  if (next === "/nueva-clave") {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) return NextResponse.redirect(`${origin}/nueva-clave`);
  }
  return NextResponse.redirect(`${origin}/login?error=enlace`);
}
