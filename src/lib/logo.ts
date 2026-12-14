import "server-only";
import sharp from "sharp";

const LARGURA_MAX = 600;
// diferença de cor (0-441) até onde o pixel ainda conta como fundo; entre TOL e TOL_SUAVE fica semitransparente
const TOL = 38;
const TOL_SUAVE = 70;

/**
 * Prepara a logo do patrocinador para ser estampada na camisa: tira o fundo liso (branco ou de qualquer cor
 * uniforme que encosta nas bordas), corta as sobras e reduz para no máximo 600px. Devolve PNG.
 * Se as bordas não forem de uma cor só (foto, textura), o fundo fica como está: `semFundo` volta false.
 */
export async function prepararLogo(entrada: ArrayBuffer | Buffer): Promise<{ png: Buffer; semFundo: boolean }> {
  const base = sharp(Buffer.from(entrada as ArrayBuffer), { failOn: "error" })
    .rotate()
    .resize({ width: LARGURA_MAX, height: LARGURA_MAX, fit: "inside", withoutEnlargement: true })
    .ensureAlpha();
  const { data, info } = await base.raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const px = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);

  const fundo = corDoFundo(px, w, h);
  let semFundo = false;
  if (fundo) {
    apagarFundo(px, w, h, fundo);
    semFundo = true;
  }

  let img = sharp(Buffer.from(px.buffer, px.byteOffset, px.length), { raw: { width: w, height: h, channels: 4 } });
  if (semFundo) img = img.trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 });
  const png = await img.png({ compressionLevel: 9 }).toBuffer();
  return { png, semFundo };
}

/** Cor da borda, se a borda for quase toda de uma cor só (já transparente também conta). */
function corDoFundo(px: Uint8ClampedArray, w: number, h: number): [number, number, number] | null {
  const borda: number[] = [];
  for (let x = 0; x < w; x++) borda.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) borda.push(y * w, y * w + w - 1);

  const opacos = borda.filter((i) => px[i * 4 + 3] > 200);
  if (opacos.length < borda.length * 0.5) return null; // já tem fundo transparente
  // cor mais comum (agrupada em faixas de 16)
  const contagem = new Map<number, number>();
  for (const i of opacos) {
    const k = ((px[i * 4] >> 4) << 8) | ((px[i * 4 + 1] >> 4) << 4) | (px[i * 4 + 2] >> 4);
    contagem.set(k, (contagem.get(k) ?? 0) + 1);
  }
  const [chave] = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0];
  const candidatos = opacos.filter((i) => {
    const k = ((px[i * 4] >> 4) << 8) | ((px[i * 4 + 1] >> 4) << 4) | (px[i * 4 + 2] >> 4);
    return k === chave;
  });
  const media: [number, number, number] = [0, 1, 2].map(
    (c) => candidatos.reduce((s, i) => s + px[i * 4 + c], 0) / candidatos.length,
  ) as [number, number, number];
  const parecidos = opacos.filter((i) => distancia(px, i, media) < TOL).length;
  // fundo liso: pelo menos 80% da borda com a mesma cor
  return parecidos >= opacos.length * 0.8 ? media : null;
}

function distancia(px: Uint8ClampedArray, i: number, [r, g, b]: [number, number, number]) {
  const dr = px[i * 4] - r;
  const dg = px[i * 4 + 1] - g;
  const db = px[i * 4 + 2] - b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/** Apaga, a partir das bordas, os pixels da cor do fundo (preenchimento por inundação, para não furar a logo). */
function apagarFundo(px: Uint8ClampedArray, w: number, h: number, fundo: [number, number, number]) {
  const visto = new Uint8Array(w * h);
  const fila = new Int32Array(w * h);
  let ini = 0;
  let fim = 0;
  const tentar = (i: number) => {
    if (visto[i]) return;
    visto[i] = 1;
    const d = distancia(px, i, fundo);
    if (d < TOL) {
      px[i * 4 + 3] = 0;
      fila[fim++] = i;
    } else if (d < TOL_SUAVE) {
      // borda do desenho: semitransparente, sem espalhar
      px[i * 4 + 3] = Math.min(px[i * 4 + 3], Math.round((255 * (d - TOL)) / (TOL_SUAVE - TOL)));
    }
  };
  for (let x = 0; x < w; x++) {
    tentar(x);
    tentar((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    tentar(y * w);
    tentar(y * w + w - 1);
  }
  while (ini < fim) {
    const i = fila[ini++];
    const x = i % w;
    if (x > 0) tentar(i - 1);
    if (x < w - 1) tentar(i + 1);
    if (i >= w) tentar(i - w);
    if (i < w * (h - 1)) tentar(i + w);
  }
}
