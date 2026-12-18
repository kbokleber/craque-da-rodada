/**
 * Pix "copia e cola" (BR Code estático do Banco Central) com a chave do dono da liga e o valor já preenchido.
 * O dinheiro vai direto para a conta do dono: o app não fica sabendo do pagamento, quem confere é o dono.
 */

function campo(id: string, valor: string) {
  return id + String(valor.length).padStart(2, "0") + valor;
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como pede o padrão do Pix. */
export function crc16(texto: string) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(texto)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Só letras sem acento, números e espaço, em maiúsculas (nome e cidade do recebedor). */
function semAcento(texto: string, max: number) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, max)
    .trim();
}

function cpfValido(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(cpf[9]) && dv(10) === Number(cpf[10]);
}

/**
 * Deixa a chave no formato que o Pix aceita: e-mail em minúsculas, CPF/CNPJ só com números,
 * celular com +55, chave aleatória como está. Devolve null se não parecer uma chave Pix.
 */
export function normalizarChavePix(chave: string): string | null {
  const c = chave.trim();
  if (!c) return null;
  if (c.includes("@")) return c.toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return c.toLowerCase();
  const digitos = c.replace(/\D/g, "");
  if (c.startsWith("+")) return digitos.length >= 12 ? `+${digitos}` : null;
  if (digitos.length === 14) return digitos; // CNPJ
  if (digitos.length === 13 && digitos.startsWith("55")) return `+${digitos}`;
  if (digitos.length === 11) {
    // 11 números: CPF (se tem cara ou dígito de CPF) ou celular com DDD
    if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(c)) return digitos;
    if (/[()\s]/.test(c) || !cpfValido(digitos)) return `+55${digitos}`;
    return digitos;
  }
  if (digitos.length === 10) return `+55${digitos}`; // fixo com DDD
  return null;
}

/** Monta o Pix copia e cola. `identificador` vai no campo txid (até 25 letras e números). */
export function gerarPixCopiaECola({
  chave,
  valor,
  nome,
  cidade = "BRASIL",
  identificador = "***",
}: {
  chave: string;
  valor: number;
  nome: string;
  cidade?: string;
  identificador?: string;
}): string | null {
  const chavePix = normalizarChavePix(chave);
  if (!chavePix || !(valor > 0)) return null;
  const txid = identificador.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const corpo =
    campo("00", "01") +
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chavePix)) +
    campo("52", "0000") +
    campo("53", "986") +
    campo("54", valor.toFixed(2)) +
    campo("58", "BR") +
    campo("59", semAcento(nome, 25) || "LIGA") +
    campo("60", semAcento(cidade, 15) || "BRASIL") +
    campo("62", campo("05", txid)) +
    "6304";
  return corpo + crc16(corpo);
}
