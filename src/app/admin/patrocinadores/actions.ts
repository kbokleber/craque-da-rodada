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
const TAMANHO_MAX = 5 * 1024 * 1024;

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

/**
 * Guarda a logo no Storage. PNG/JPG/WEBP: tira o fundo liso para ficar estampada direto na camisa
 * (SVG vai como está). Grava com a chave de serviço: o bucket é só leitura para os usuários.
 */
async function enviarLogo(logo: File): Promise<{ url: string; caminho: string } | string> {
  const ext = TIPOS[logo.type];
  if (!ext) return "A logo precisa ser PNG, JPG, WEBP ou SVG.";
  if (logo.size > TAMANHO_MAX) return "A logo pode ter até 5 MB.";
  let arquivo: Blob | Buffer = logo;
  let tipo = logo.type;
  let extensao = ext;
  if (ext !== "svg") {
    try {
      arquivo = (await prepararLogo(await logo.arrayBuffer())).png;
      tipo = "image/png";
      extensao = "png";
    } catch {
      return "Não deu para ler a imagem da logo.";
    }
  }
  const db = createAdminClient();
  const caminho = `${crypto.randomUUID()}.${extensao}`;
  const { error } = await db.storage
    .from(BUCKET)
    .upload(caminho, arquivo, { contentType: tipo, cacheControl: "31536000", upsert: false });
  if (error) {
    return /bucket/i.test(error.message) ? "Falta rodar a migração 0035_patrocinios.sql no Supabase." : error.message;
  }
  return { url: db.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl, caminho };
}

/** Campeonato e temporada do patrocínio (vazio = todos os campeonatos, sem prazo). Mantém a temporada se o campeonato não mudou. */
async function lerCampeonato(
  supabase: Awaited<ReturnType<typeof exigirAdmin>>["supabase"],
  v: FormDataEntryValue | null,
  atual?: { campeonato_id: number | null; temporada: number | null },
): Promise<{ campeonato_id: number | null; temporada: number | null } | string> {
  const id = Number(v) || null;
  if (!id) return { campeonato_id: null, temporada: null };
  if (atual?.campeonato_id === id && atual.temporada) return { campeonato_id: id, temporada: atual.temporada };
  const { data, error } = await supabase.rpc("temporada_do_patrocinio", { p_campeonato: id });
  if (error || typeof data !== "number") return "Campeonato não encontrado.";
  return { campeonato_id: id, temporada: data };
}

/** Caminho no nosso Storage (logos antigas fora dele, como a da KBO em /public, não são apagadas). */
function caminhoNoStorage(url: string | undefined) {
  return url?.split(`/${BUCKET}/`)[1];
}

/** Editar nome, site, onde aparece e (opcional) trocar a logo. */
export async function editarPatrocinador(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const id = Number(form.get("id"));
  const nome = String(form.get("nome") ?? "").trim().slice(0, 60);
  const link = limparLink(form.get("link"));
  const ligaId = Number(form.get("liga")) || null;
  const logo = form.get("logo");
  if (!Number.isInteger(id) || id <= 0) return erro("Patrocinador não encontrado.");
  if (!nome) return erro("Digite o nome do patrocinador.");
  if (link === null) return erro("Confira o site (ex.: www.empresa.com.br).");

  const { data: atual } = await supabase
    .from("patrocinadores")
    .select("logo_url, padrao, campeonato_id, temporada")
    .eq("id", id)
    .maybeSingle<{ logo_url: string; padrao: boolean; campeonato_id: number | null; temporada: number | null }>();
  if (!atual) return erro("Patrocinador não encontrado.");
  const camp = atual.padrao ? { campeonato_id: null, temporada: null } : await lerCampeonato(supabase, form.get("campeonato"), atual);
  if (typeof camp === "string") return erro(camp);

  const mudancas: Record<string, unknown> = { nome, link, liga_id: atual.padrao ? null : ligaId, ...camp };
  let novoCaminho: string | null = null;
  if (logo instanceof File && logo.size > 0) {
    const enviada = await enviarLogo(logo);
    if (typeof enviada === "string") return erro(enviada);
    mudancas.logo_url = enviada.url;
    novoCaminho = enviada.caminho;
  }

  const { error } = await supabase.from("patrocinadores").update(mudancas).eq("id", id);
  const db = createAdminClient();
  if (error) {
    if (novoCaminho) await db.storage.from(BUCKET).remove([novoCaminho]);
    return erro(error.message);
  }
  const antigo = caminhoNoStorage(atual.logo_url);
  if (novoCaminho && antigo) await db.storage.from(BUCKET).remove([antigo]);
  revalidatePath("/", "layout");
  return ok(novoCaminho ? "Salvo com a logo nova." : "Salvo.");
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
  const camp = await lerCampeonato(supabase, form.get("campeonato"));
  if (typeof camp === "string") return erro(camp);
  const enviada = await enviarLogo(logo);
  if (typeof enviada === "string") return erro(enviada);
  const { url: logo_url, caminho } = enviada;
  const db = createAdminClient();

  const { error } = await supabase.from("patrocinadores").insert({ nome, link, logo_url, liga_id: ligaId, ...camp });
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
