"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { campeonatosPatrocinaveis, configPagamentos } from "@/lib/pagamentos";
import { prepararLogo } from "@/lib/logo";
import { conferirPagamentoMP } from "@/lib/mercadopago";

const BUCKET = "patrocinadores";
// SVG não: a logo vem de qualquer pessoa (página pública)
const TIPOS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const TAMANHO_MAX = 5 * 1024 * 1024;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function limparLink(v: FormDataEntryValue | null) {
  const texto = String(v ?? "").trim();
  if (!texto) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** A empresa preenche os dados e envia a logo. A logo só aparece depois que o admin confirmar o PIX. */
export async function pedirPatrocinio(_: string | null, form: FormData): Promise<string | null> {
  // campo escondido: robôs preenchem, pessoas não
  if (String(form.get("site_empresa") ?? "")) return null;

  const config = await configPagamentos();
  if (!config || config.patrocinio_valor <= 0) return "Os patrocínios ainda não estão abertos.";

  const empresa = String(form.get("empresa") ?? "").trim().slice(0, 60);
  const nome = String(form.get("nome") ?? "").trim().slice(0, 60);
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 120);
  const telefone = String(form.get("telefone") ?? "").replace(/[^\d+() -]/g, "").trim().slice(0, 30);
  const link = limparLink(form.get("link"));
  const logo = form.get("logo");
  const campeonato = (await campeonatosPatrocinaveis()).find((c) => c.id === Number(form.get("campeonato")));

  if (!campeonato) return "Escolha o campeonato.";
  if (!empresa) return "Digite o nome da empresa.";
  if (!nome) return "Digite seu nome.";
  if (!EMAIL.test(email)) return "Confira o e-mail.";
  if (!telefone) return "Digite um WhatsApp para contato.";
  if (link === null) return "Confira o site (ex.: www.empresa.com.br).";
  if (!(logo instanceof File) || logo.size === 0) return "Envie a logo da empresa.";
  if (!TIPOS[logo.type]) return "A logo precisa ser PNG, JPG ou WEBP.";
  if (logo.size > TAMANHO_MAX) return "A logo pode ter até 5 MB.";

  // tira o fundo liso (branco ou de uma cor só) para a logo ficar estampada direto na camisa
  let png: Buffer;
  try {
    png = (await prepararLogo(await logo.arrayBuffer())).png;
  } catch {
    return "Não deu para ler a imagem da logo. Tente outro arquivo.";
  }

  const db = createAdminClient();
  const caminho = `${crypto.randomUUID()}.png`;
  const { error: erroUpload } = await db.storage
    .from(BUCKET)
    .upload(caminho, png, { contentType: "image/png", cacheControl: "31536000", upsert: false });
  if (erroUpload) return "Não deu para enviar a logo. Tente de novo.";
  const logo_url = db.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;

  // fica inativo (fora da lista) até o admin confirmar o pagamento
  const { data: patrocinador, error: erroPatrocinador } = await db
    .from("patrocinadores")
    .insert({ nome: empresa, link, logo_url, ativo: false })
    .select("id")
    .single<{ id: number }>();
  if (erroPatrocinador || !patrocinador) {
    await db.storage.from(BUCKET).remove([caminho]);
    return "Não deu para salvar. Tente de novo.";
  }

  const { data: pagamento, error } = await db
    .from("pagamentos")
    .insert({
      tipo: "patrocinio",
      patrocinador_id: patrocinador.id,
      nome,
      email,
      telefone,
      valor: config.patrocinio_valor,
      campeonato_id: campeonato.id,
      temporada: campeonato.temporada,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !pagamento) return "Não deu para salvar. Tente de novo.";

  redirect(`/patrocinar/${pagamento.id}`);
}

/** "Já fiz o PIX": avisa o admin para conferir. */
export async function informarPixPatrocinio(id: string) {
  if (!UUID.test(id)) return;
  await createAdminClient()
    .from("pagamentos")
    .update({ status: "informado", informado_em: new Date().toISOString() })
    .eq("id", id)
    .eq("tipo", "patrocinio")
    .eq("status", "aguardando");
  redirect(`/patrocinar/${id}`);
}

/** "Já paguei" (PIX do Mercado Pago): confere na hora se o pagamento caiu. */
export async function conferirPixPatrocinio(id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await createAdminClient()
    .from("pagamentos")
    .select("mp_id, status")
    .eq("id", id)
    .eq("tipo", "patrocinio")
    .maybeSingle<{ mp_id: string | null; status: string }>();
  if (!data?.mp_id || data.status === "confirmado") return null;
  try {
    if (await conferirPagamentoMP(data.mp_id)) return null;
  } catch {
    return { ok: false, mensagem: "Não deu para conferir agora. Tente de novo em instantes." };
  }
  return { ok: false, mensagem: "Ainda não recebemos o PIX. Se já pagou, aguarde alguns segundos." };
}
