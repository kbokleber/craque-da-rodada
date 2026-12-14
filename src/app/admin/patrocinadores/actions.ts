"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/sessao";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Resultado } from "../actions";

const BUCKET = "patrocinadores";
const TIPOS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
const TAMANHO_MAX = 900 * 1024;

const ok = (mensagem: string): Resultado => ({ ok: true, mensagem });
const erro = (mensagem: string): Resultado => ({ ok: false, mensagem });

/** Endereço do site do patrocinador: só http(s). */
function limparLink(v: FormDataEntryValue | null) {
  const texto = String(v ?? "").trim();
  if (!texto) return "";
  const comEsquema = /^https?:\/\//i.test(texto) ? texto : `https://${texto}`;
  try {
    const url = new URL(comEsquema);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function criarPatrocinador(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const nome = String(form.get("nome") ?? "").trim().slice(0, 60);
  const link = limparLink(form.get("link"));
  const ligaId = Number(form.get("liga")) || null;
  const logo = form.get("logo");

  if (!nome) return erro("Digite o nome do patrocinador.");
  if (link === null) return erro("Confira o site (ex.: www.empresa.com.br).");
  if (!(logo instanceof File) || logo.size === 0) return erro("Envie a logo.");
  const ext = TIPOS[logo.type];
  if (!ext) return erro("A logo precisa ser PNG, JPG, WEBP ou SVG.");
  if (logo.size > TAMANHO_MAX) return erro("A logo pode ter até 900 KB.");

  // grava com a chave de serviço: o bucket é só leitura para os usuários
  const db = createAdminClient();
  const caminho = `${crypto.randomUUID()}.${ext}`;
  const { error: erroUpload } = await db.storage
    .from(BUCKET)
    .upload(caminho, logo, { contentType: logo.type, cacheControl: "31536000", upsert: false });
  if (erroUpload) {
    return erro(
      /bucket/i.test(erroUpload.message) ? "Falta rodar a migração 0035_patrocinios.sql no Supabase." : erroUpload.message,
    );
  }
  const logo_url = db.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;

  const { error } = await supabase.from("patrocinadores").insert({ nome, link, logo_url, liga_id: ligaId });
  if (error) {
    await db.storage.from(BUCKET).remove([caminho]);
    return erro(error.message);
  }
  revalidatePath("/admin/patrocinadores");
  return ok(`${nome} cadastrado. Já aparece para quem entrar nas ligas.`);
}

export async function alternarPatrocinador(id: number, ativo: boolean): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const { error } = await supabase.from("patrocinadores").update({ ativo }).eq("id", id).eq("padrao", false);
  if (error) return erro(error.message);
  revalidatePath("/admin/patrocinadores");
  return null;
}

export async function excluirPatrocinador(id: number): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const { data, error } = await supabase
    .from("patrocinadores")
    .delete()
    .eq("id", id)
    .eq("padrao", false)
    .select("logo_url")
    .maybeSingle<{ logo_url: string }>();
  if (error) return erro(error.message);
  const caminho = data?.logo_url.split(`/${BUCKET}/`)[1];
  if (caminho) await createAdminClient().storage.from(BUCKET).remove([caminho]);
  revalidatePath("/admin/patrocinadores");
  return null;
}
