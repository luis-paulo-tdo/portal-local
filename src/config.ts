import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

export type App =
  | { nome: string; titulo: string; tipo: 'arquivos'; pasta: string }
  | { nome: string; titulo: string; tipo: 'proxy'; porta: number };

const NOME_VALIDO = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** Lê e valida a lista de aplicações. Pastas relativas são resolvidas a partir do arquivo de configuração. */
export function carregarApps(arquivo: string): App[] {
  const bruto: unknown = JSON.parse(readFileSync(arquivo, 'utf8'));
  return validarApps(bruto, dirname(arquivo));
}

export function validarApps(bruto: unknown, base: string): App[] {
  if (!Array.isArray(bruto) || bruto.length === 0) throw new Error('apps.json deve ser uma lista com ao menos uma aplicação');
  const vistos = new Set<string>();
  return bruto.map((item, i) => {
    const onde = `apps.json, item ${i + 1}`;
    if (!item || typeof item !== 'object') throw new Error(`${onde}: esperado um objeto`);
    const { nome, titulo, tipo } = item as Record<string, unknown>;
    if (typeof nome !== 'string' || !NOME_VALIDO.test(nome)) {
      throw new Error(`${onde}: "nome" deve ter só letras minúsculas, números e hífen (ex.: contadortokens)`);
    }
    if (vistos.has(nome)) throw new Error(`${onde}: nome "${nome}" repetido`);
    vistos.add(nome);
    const t = typeof titulo === 'string' && titulo.trim() ? titulo : nome;
    if (tipo === 'arquivos') {
      const { pasta } = item as Record<string, unknown>;
      if (typeof pasta !== 'string' || !pasta) throw new Error(`${onde}: "pasta" é obrigatória para o tipo "arquivos"`);
      return { nome, titulo: t, tipo, pasta: isAbsolute(pasta) ? pasta : resolve(base, pasta) };
    }
    if (tipo === 'proxy') {
      const { porta } = item as Record<string, unknown>;
      if (typeof porta !== 'number' || !Number.isInteger(porta) || porta < 1 || porta > 65535) {
        throw new Error(`${onde}: "porta" deve ser um número entre 1 e 65535`);
      }
      return { nome, titulo: t, tipo, porta };
    }
    throw new Error(`${onde}: "tipo" deve ser "arquivos" ou "proxy"`);
  });
}

/** "ContadorTokens.local:80" → app "contadortokens"; outros hosts (IP, localhost) → undefined. */
export function appDoHost(apps: App[], host: string | undefined): App | undefined {
  if (!host) return undefined;
  const semPorta = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!semPorta.endsWith('.local')) return undefined;
  const nome = semPorta.slice(0, -'.local'.length);
  return apps.find((a) => a.nome === nome);
}
