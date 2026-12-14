"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lerUniforme } from "@/lib/uniforme";

export async function salvarUniforme(_: string | null, form: FormData): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Entre de novo.";

  const ligaId = Number(form.get("liga"));
  const patrocinador = Number(form.get("patrocinador"));
  if (!Number.isInteger(patrocinador) || patrocinador <= 0) return "Escolha o patrocínio da camisa.";
  const uniforme = lerUniforme(form);
  if (typeof uniforme === "string") return uniforme;

  const { error: erroPerfil } = await supabase.from("perfis").update(uniforme).eq("id", user.id);
  if (erroPerfil) return "Não deu para salvar o uniforme.";

  const atual = Number(form.get("atual")) || null;
  // manter o mesmo não chama o banco (o atual pode ter vencido e saído da lista)
  if (patrocinador !== atual) {
    const { error } = await supabase.rpc("escolher_patrocinio", { p_liga: ligaId, p_patrocinador: patrocinador });
    if (error) return error.message || "Não deu para salvar o patrocínio.";
  }

  revalidatePath("/", "layout");
  // trocando: volta para Meu time. Na entrada: o início manda para a próxima liga que falta escolher
  redirect(atual ? "/perfil" : "/");
}
