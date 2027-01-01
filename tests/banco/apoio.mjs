import { execFileSync } from "node:child_process";

const BASE = ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", process.env.PORTA_BANCO_TESTE ?? "54329", "-U", "postgres"];
const psql = (banco, sql) => execFileSync("psql", [...BASE, "-d", banco], { input: sql, encoding: "utf8", stdio: "pipe" }).trim();

const id = (letra) => `00000000-0000-0000-0000-00000000000${letra}`;
export const ADMIN = id("a"), ANA = id("b"), BETO = id("c"), CAIO = id("d");

/** 4-3-3 só com o clube 1 (ids em dados.sql); custa 96. */
export const TITULARES = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112];

let n = 0;
/** Cópia nova do banco, só deste teste: nada do que um teste grava aparece no outro. */
export function bancoNovo(t) {
  const nome = `t${process.pid}_${n++}`;
  psql("postgres", `create database ${nome} template craque`);
  t.after(() => psql("postgres", `drop database ${nome} with (force)`));
  return {
    /** Roda como o sistema, sem RLS. Para preparar e conferir. */
    sistema: (sql) => psql(nome, sql),
    /** Roda como o site roda para essa pessoa logada, com RLS e permissões. */
    como: (usuario, sql) =>
      psql(nome, `begin; set local role authenticated;
        set local request.jwt.claims = '${JSON.stringify({ sub: usuario, role: "authenticated" })}';
        ${sql}; commit;`),
  };
}

export const escalar = ({ formacao = "4-3-3", jogadores = TITULARES, capitao = 109, reservas = [], luxo = null } = {}) =>
  `select salvar_escalacao('${formacao}', '{${jogadores}}', ${capitao}, '{${reservas}}', ${luxo ?? "null"}, 1)`;
