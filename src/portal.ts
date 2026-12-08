import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { carregarApps } from './config.ts';
import { criarServidor } from './http.ts';
import { anunciarNomes } from './mdns.ts';
import { enderecosIPv4, ipDaRotaPadrao } from './rede.ts';

const PORTA = Number(process.env.PORTAL_PORTA ?? 80);
const ARQUIVO_LOG = process.env.PORTAL_LOG;
const log = (msg: string) => {
  const linha = `${new Date().toISOString()}  ${msg}`;
  console.log(linha);
  if (ARQUIVO_LOG) {
    try {
      appendFileSync(ARQUIVO_LOG, linha + '\n', 'utf8');
    } catch {
      // Sem acesso ao log: segue rodando.
    }
  }
};
process.on('uncaughtException', (e) => {
  log(`Erro inesperado: ${e.stack ?? e.message}`);
  process.exit(1);
});

const apps = carregarApps(fileURLToPath(new URL('../apps.json', import.meta.url)));
const ip = process.env.PORTAL_IP ?? (await ipDaRotaPadrao()) ?? enderecosIPv4()[0]?.ip;
if (!ip) {
  log('Nenhuma rede encontrada. Conecte o PC ao Wi-Fi/cabo e rode de novo.');
  process.exit(1);
}

const servidor = criarServidor(apps);
servidor.on('error', (e: NodeJS.ErrnoException) => {
  log(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso por outro programa.` : `Erro no servidor: ${e.message}`);
  process.exit(1);
});
servidor.listen(PORTA, '0.0.0.0', () => {
  const sufixo = PORTA === 80 ? '' : `:${PORTA}`;
  log(`Portal no ar na porta ${PORTA} (IP ${ip})`);
  for (const a of apps) log(`  http://${a.nome}.local${sufixo}  ->  ${a.tipo === 'proxy' ? `localhost:${a.porta}` : a.pasta}`);
});

const pararMdns = anunciarNomes(apps.map((a) => a.nome), ip, log);

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sinal, () => {
    pararMdns();
    servidor.close(() => process.exit(0));
  });
}
