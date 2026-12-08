import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

export interface EnderecoLocal {
  ip: string;
  mascara: string;
  interface: string;
}

const paraNumero = (ip: string) => ip.split('.').reduce((n, p) => (n << 8) + Number(p), 0) >>> 0;

export function mesmaRede(a: string, b: string, mascara: string): boolean {
  const m = paraNumero(mascara);
  return ((paraNumero(a) & m) >>> 0) === ((paraNumero(b) & m) >>> 0);
}

export function enderecosIPv4(): EnderecoLocal[] {
  return Object.entries(networkInterfaces()).flatMap(([nome, lista]) =>
    (lista ?? [])
      .filter((e) => e.family === 'IPv4' && !e.internal)
      .map((e) => ({ ip: e.address, mascara: e.netmask, interface: nome })),
  );
}

/**
 * IP da placa usada para sair para a rede (a do Wi-Fi/cabo da casa), ignorando placas virtuais
 * (Hyper-V, WSL, VirtualBox). Truque: "conectar" um socket UDP não envia nenhum pacote; só faz o
 * sistema escolher a rota padrão e revela o IP local dela.
 */
export function ipDaRotaPadrao(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const s = createSocket('udp4');
    const fim = (ip?: string) => {
      s.close();
      resolve(ip);
    };
    s.on('error', () => fim());
    s.connect(53, '192.0.2.1', () => {
      try {
        fim(s.address().address);
      } catch {
        fim();
      }
    });
  });
}

/** Endereço a anunciar para quem perguntou: o IP local na mesma rede do remetente; senão, o da rota padrão. */
export function ipParaRemetente(remetente: string, locais: EnderecoLocal[], padrao: string): string {
  return locais.find((e) => mesmaRede(e.ip, remetente, e.mascara))?.ip ?? padrao;
}
