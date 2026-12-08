import makeMdns from 'multicast-dns';
import { enderecosIPv4, ipParaRemetente } from './rede.ts';

const TTL = 120;

/**
 * Responde às perguntas mDNS "quem é <nome>.local?" com o IP deste PC na rede de quem perguntou.
 * Só registros A (IPv4). Não é um servidor de DNS da casa: se o PC desligar, só os nomes param.
 */
export function anunciarNomes(nomes: string[], ipPadrao: string, log: (msg: string) => void) {
  const alvo = new Set(nomes.map((n) => `${n}.local`));
  const mdns = makeMdns({ interface: ipPadrao, bind: '0.0.0.0', reuseAddr: true, loopback: true });

  const resposta = (nome: string, ip: string, ttl = TTL) => ({ name: nome, type: 'A' as const, ttl, class: 'IN' as const, flush: true, data: ip });

  mdns.on('query', (q, rinfo) => {
    const perguntas = q.questions.filter((p) => (p.type === 'A' || (p.type as string) === 'ANY') && alvo.has(p.name.toLowerCase()));
    if (perguntas.length === 0) return;
    const ip = ipParaRemetente(rinfo.address, enderecosIPv4(), ipPadrao);
    if (rinfo.port !== 5353) {
      // Consulta "legada" (porta aleatória, ex.: alguns resolvedores): responde direto, repetindo id e perguntas.
      mdns.respond({ id: q.id, questions: perguntas, answers: perguntas.map((p) => resposta(p.name, ip, 10)) }, { port: rinfo.port, address: rinfo.address });
      return;
    }
    mdns.respond({ answers: perguntas.map((p) => resposta(p.name, ip)) });
  });

  mdns.on('error', (e) => log(`mDNS: ${e.message}`));
  mdns.on('ready', () => {
    // Anúncio espontâneo ao subir, para aparelhos que já tinham o nome em cache.
    const anuncio = () => mdns.respond({ answers: [...alvo].map((n) => resposta(n, ipPadrao)) });
    anuncio();
    setTimeout(anuncio, 1000);
    log(`mDNS: anunciando ${[...alvo].join(', ')} -> ${ipPadrao}`);
  });

  return () => mdns.destroy();
}
