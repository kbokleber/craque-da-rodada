import { BotaoSair } from "@/components/BotaoSair";
import { FormConvite } from "./FormConvite";

export default function SemConvite() {
  return (
    <div className="cartao mt-10 space-y-4 text-center">
      <div className="text-4xl">🔒</div>
      <h1 className="text-xl font-bold">Você precisa do link de convite</h1>
      <p className="text-sm opacity-80">
        O Craque da Rodada é uma liga fechada. Abra o link de convite que o admin mandou no grupo (você já está
        logado, então entra direto) ou cole o link aqui embaixo. Se o link não funcionar, peça um novo ao admin.
      </p>
      <FormConvite />
      <BotaoSair />
    </div>
  );
}
