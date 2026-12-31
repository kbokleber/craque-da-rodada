import Link from "next/link";

/** Chamada para assinar o PRO. Só aparece para quem ainda não é PRO. */
export function BotaoPro({ pro, className = "" }: { pro: boolean; className?: string }) {
  if (pro) return null;
  return (
    <Link href="/pro" className={`botao shrink-0 whitespace-nowrap bg-sky-400! px-3 py-1.5 text-sm ${className}`}>
      ⭐ Seja PRO
    </Link>
  );
}
