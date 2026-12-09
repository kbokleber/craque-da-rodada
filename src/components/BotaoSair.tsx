import { redirect } from "next/navigation";
import { sair } from "@/app/login/actions";

export function BotaoSair() {
  return (
    <form
      action={async () => {
        "use server";
        await sair();
        redirect("/login");
      }}
    >
      <button className="botao-sec w-full">Sair</button>
    </form>
  );
}
