"use client";

/** Tamanho máximo da logo enviada (a imagem é reduzida para 600px no servidor). */
export const LOGO_MAX_MB = 5;

/** Bloqueia, ainda no navegador, arquivos acima do limite: o envio nem sai, e aparece o aviso do campo. */
export function validarTamanhoLogo(input: HTMLInputElement) {
  const arquivo = input.files?.[0];
  const grande = !!arquivo && arquivo.size > LOGO_MAX_MB * 1024 * 1024;
  input.setCustomValidity(grande ? `A logo pode ter até ${LOGO_MAX_MB} MB. Diminua a imagem e tente de novo.` : "");
  if (grande) input.reportValidity();
  return !grande;
}

export function CampoLogo({ accept, required }: { accept: string; required?: boolean }) {
  return (
    <input
      name="logo"
      type="file"
      accept={accept}
      className="campo mt-1"
      required={required}
      onChange={(e) => validarTamanhoLogo(e.currentTarget)}
    />
  );
}
