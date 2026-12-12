"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { codigoDoTexto } from "@/lib/convite";

/** "Tenho um convite": a pessoa cola o link ou o código e vai para a página do convite, que mostra a liga. */
export async function abrirConvite(_: string | null, form: FormData): Promise<string | null> {
  const codigo = codigoDoTexto(form.get("convite"));
  if (!codigo) return "Cole o link ou o código do convite que você recebeu.";
  const supabase = await createClient();
  const { data: valido } = await supabase.rpc("convite_valido", { p_codigo: codigo });
  if (!valido) return "Esse convite não existe mais. Peça um novo a quem te convidou.";
  redirect(`/convite/${encodeURIComponent(codigo)}`);
}
