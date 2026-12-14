"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/sessao";
import { createAdminClient } from "@/lib/supabase/admin";
import { prepararLogo } from "@/lib/logo";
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
  // PNG/JPG/WEBP: tira o fundo liso para a logo ficar estampada direto na camisa (SVG vai como está)
  let arquivo: Blob | Buffer = logo;
  let tipo = logo.type;
  let extensao = ext;
  if (ext !== "svg") {
    try {
      arquivo = (await prepararLogo(await logo.arrayBuffer())).png;
      tipo = "image/png";
      extensao = "png";
    } catch {
      return erro("Não deu para ler a imagem da logo.");
    }
  }

  const db = createAdminClient();
  const caminho = `${crypto.randomUUID()}.${extensao}`;
  const { error: erroUpload } = await db.storage
    .from(BUCKET)
    .upload(caminho, arquivo, { contentType: tipo, cacheControl: "31536000", upsert: false });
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

/** Tira o fundo liso de uma logo já cadastrada (PNG/JPG/WEBP guardada no nosso Storage). */
export async function tirarFundoDaLogo(id: number): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const { data: p } = await supabase.from("patrocinadores").select("logo_url").eq("id", id).maybeSingle<{ logo_url: string }>();
  const antigo = p?.logo_url.split(`/${BUCKET}/`)[1];
  if (!p || !antigo || antigo.endsWith(".svg")) return erro("Essa logo não pode ser tratada aqui.");

  const db = createAdminClient();
  const { data: blob, error: erroBaixar } = await db.storage.from(BUCKET).download(antigo);
  if (erroBaixar || !blob) return erro("Não deu para baixar a logo.");
  let resultado: Awaited<ReturnType<typeof prepararLogo>>;
  try {
    resultado = await prepararLogo(await blob.arrayBuffer());
  } catch {
    return erro("Não deu para ler a imagem da logo.");
  }
  if (!resultado.semFundo) {
    return erro("O fundo dessa logo não é de uma cor só (foto ou textura). Peça a logo em PNG sem fundo e cadastre de novo.");
  }
  const caminho = `${crypto.randomUUID()}.png`;
  const { error } = await db.storage
    .from(BUCKET)
    .upload(caminho, resultado.png, { contentType: "image/png", cacheControl: "31536000", upsert: false });
  if (error) return erro(error.message);
  const logo_url = db.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
  await supabase.from("patrocinadores").update({ logo_url }).eq("id", id);
  await db.storage.from(BUCKET).remove([antigo]);
  revalidatePath("/", "layout");
  return ok("Fundo removido.");
}
