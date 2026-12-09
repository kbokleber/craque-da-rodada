import { FormLogin } from "./FormLogin";

export default function LoginPage() {
  return (
    <div className="flex min-h-[70vh] flex-col justify-center">
      <div className="mb-8 text-center">
        <div className="text-5xl">⚽</div>
        <h1 className="mt-2 text-3xl font-extrabold">
          Craque <span className="text-destaque">da Rodada</span>
        </h1>
        <p className="mt-2 text-sm opacity-80">
          O fantasy de futebol da nossa turma. Só entra quem tem o link de convite do grupo.
        </p>
      </div>
      <div className="cartao">
        <FormLogin />
      </div>
    </div>
  );
}
