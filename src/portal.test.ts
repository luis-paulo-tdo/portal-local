import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { appDoHost, validarApps, type App } from './config.ts';
import { caminhoSeguro, criarServidor } from './http.ts';
import { ipParaRemetente, mesmaRede } from './rede.ts';

describe('config', () => {
  const apps = validarApps(
    [
      { nome: 'contadortokens', tipo: 'arquivos', pasta: 'dist' },
      { nome: 'impostopago', titulo: 'Imposto Pago', tipo: 'proxy', porta: 8080 },
    ],
    '/base',
  );

  it('reconhece o app pelo host, sem diferenciar maiúsculas e ignorando a porta', () => {
    assert.equal(appDoHost(apps, 'ContadorTokens.local')?.nome, 'contadortokens');
    assert.equal(appDoHost(apps, 'impostopago.local:80')?.nome, 'impostopago');
    assert.equal(appDoHost(apps, '192.168.0.101'), undefined);
    assert.equal(appDoHost(apps, 'outro.local'), undefined);
  });

  it('rejeita nome inválido, repetido ou porta fora do intervalo', () => {
    assert.throws(() => validarApps([{ nome: 'Com Espaço', tipo: 'proxy', porta: 1 }], '/'));
    assert.throws(() => validarApps([{ nome: 'a', tipo: 'proxy', porta: 1 }, { nome: 'a', tipo: 'proxy', porta: 2 }], '/'));
    assert.throws(() => validarApps([{ nome: 'a', tipo: 'proxy', porta: 70000 }], '/'));
  });
});

describe('rede', () => {
  it('escolhe o IP local da mesma rede de quem perguntou', () => {
    const locais = [
      { ip: '192.168.56.1', mascara: '255.255.255.0', interface: 'VirtualBox' },
      { ip: '192.168.0.101', mascara: '255.255.255.0', interface: 'Wi-Fi' },
    ];
    assert.equal(ipParaRemetente('192.168.0.105', locais, '192.168.0.101'), '192.168.0.101');
    assert.equal(ipParaRemetente('192.168.56.20', locais, '192.168.0.101'), '192.168.56.1');
    assert.equal(ipParaRemetente('10.0.0.5', locais, '192.168.0.101'), '192.168.0.101');
    assert.ok(mesmaRede('10.1.2.3', '10.1.200.1', '255.255.0.0'));
  });
});

describe('caminhoSeguro', () => {
  it('não deixa sair da pasta', () => {
    const raiz = join(tmpdir(), 'raiz');
    assert.equal(caminhoSeguro(raiz, '/assets/a.js'), join(raiz, 'assets', 'a.js'));
    assert.equal(caminhoSeguro(raiz, '/../segredo.txt'), join(raiz, 'segredo.txt')); // URL normaliza o ..
    assert.equal(caminhoSeguro(raiz, '/%2e%2e/%2e%2e/segredo.txt'), join(raiz, 'segredo.txt')); // idem, %2e%2e vira ..
    assert.equal(caminhoSeguro(raiz, '/..%5c..%5csegredo.txt'), undefined);
  });
});

describe('servidor', () => {
  let portal: Server;
  let destino: Server;
  let base: string;

  const pedir = (host: string, caminho: string, cabecalhos: Record<string, string> = {}) =>
    new Promise<{ status: number; headers: Record<string, unknown>; corpo: Buffer }>((resolve, reject) => {
      const { port } = portal.address() as AddressInfo;
      request({ host: '127.0.0.1', port, path: caminho, headers: { host, ...cabecalhos } }, (r) => {
        const partes: Buffer[] = [];
        r.on('data', (d) => partes.push(d));
        r.on('end', () => resolve({ status: r.statusCode ?? 0, headers: r.headers, corpo: Buffer.concat(partes) }));
      })
        .on('error', reject)
        .end();
    });

  before(async () => {
    base = mkdtempSync(join(tmpdir(), 'portal-'));
    mkdirSync(join(base, 'assets'));
    writeFileSync(join(base, 'index.html'), '<h1>app</h1>');
    writeFileSync(join(base, 'assets', 'app-abc.js'), 'console.log("ok");'.repeat(50));
    destino = createServer((req, res) => res.end(`proxy ${req.url} ${req.headers['x-forwarded-host']}`));
    await new Promise<void>((r) => destino.listen(0, '127.0.0.1', r));
    const apps: App[] = [
      { nome: 'estatico', titulo: 'Estático', tipo: 'arquivos', pasta: base },
      { nome: 'api', titulo: 'API', tipo: 'proxy', porta: (destino.address() as AddressInfo).port },
      { nome: 'fora', titulo: 'Fora do ar', tipo: 'proxy', porta: 1 },
    ];
    portal = criarServidor(apps);
    await new Promise<void>((r) => portal.listen(0, '127.0.0.1', r));
  });
  after(() => {
    portal.close();
    destino.close();
  });

  it('serve arquivos e cai no index.html em rotas da página', async () => {
    assert.equal((await pedir('estatico.local', '/')).corpo.toString(), '<h1>app</h1>');
    assert.equal((await pedir('estatico.local', '/turnos/3')).corpo.toString(), '<h1>app</h1>');
    assert.equal((await pedir('estatico.local', '/nao-existe.js')).status, 404);
  });

  it('compacta com gzip e usa cache longo nos assets', async () => {
    const r = await pedir('estatico.local', '/assets/app-abc.js', { 'accept-encoding': 'gzip' });
    assert.equal(r.headers['content-encoding'], 'gzip');
    assert.match(String(r.headers['cache-control']), /immutable/);
    assert.match(gunzipSync(r.corpo).toString(), /^console\.log/);
  });

  it('encaminha para a porta do app', async () => {
    const r = await pedir('api.local', '/api/health?x=1');
    assert.equal(r.corpo.toString(), 'proxy /api/health?x=1 api.local');
  });

  it('mostra aviso quando o app de destino está fora do ar', async () => {
    const r = await pedir('fora.local', '/');
    assert.equal(r.status, 502);
    assert.match(r.corpo.toString(), /não está respondendo/);
  });

  it('pelo IP, lista os aplicativos', async () => {
    const r = await pedir('192.168.0.101', '/');
    assert.match(r.corpo.toString(), /http:\/\/estatico\.local/);
  });
});
