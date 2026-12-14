import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { PreviaCamisas } from "./PreviaCamisas";

export default function AdminCamisas() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  await exigirAdmin();
  return <PreviaCamisas />;
}
