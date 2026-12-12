import Link from "next/link";

/** Quem não é PRO joga em 1 liga por campeonato (regra no banco: limite_ligas_sem_pro). */
export function AvisoLimiteLigas({ campeonato }: { campeonato?: string | null }) {
  return (
    <div className="space-y-2 text-sm">
      <p>
        Sem o PRO você joga em <strong>1 liga{campeonato ? ` no ${campeonato}` : " por campeonato"}</strong>, e você
        já está em uma.
      </p>
      <p className="text-sky-400">
        ⭐ Vire PRO para participar de quantas ligas quiser. Fale com o admin para liberar o seu PRO.
      </p>
      <Link href="/ligas" className="botao-sec block w-full text-center">
        Ver minhas ligas
      </Link>
    </div>
  );
}
