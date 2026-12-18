import Link from "next/link";

/**
 * Quem não é PRO participa de 1 liga no total, contando a que criou e as que entrou por convite
 * (regra no banco: limite_ligas_sem_pro e o gatilho limitar_ligas_por_usuario).
 */
export function AvisoLimiteLigas({ acao, jaCriou = false }: { acao: "criar" | "entrar"; jaCriou?: boolean }) {
  return (
    <div className="space-y-2 text-sm">
      <p>
        Sem o PRO você participa de <strong>1 liga</strong>, e você já {jaCriou ? "criou a sua" : "está em uma"}.{" "}
        {acao === "criar" ? "Por isso não dá para criar outra liga." : "Por isso não dá para entrar nesta liga."}
      </p>
      <p className="text-sky-400">⭐ Vire PRO para criar e participar de quantas ligas quiser.</p>
      <Link href="/pro" className="botao block w-full text-center">
        Contratar o PRO
      </Link>
      <Link href="/ligas" className="botao-sec block w-full text-center">
        Ver minhas ligas
      </Link>
    </div>
  );
}
