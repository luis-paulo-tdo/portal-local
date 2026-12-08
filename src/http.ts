import { createReadStream, statSync } from 'node:fs';
import { request, createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { createGzip } from 'node:zlib';
import { appDoHost, type App } from './config.ts';

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
const COMPACTAVEIS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.webmanifest']);

const escapar = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function pagina(res: ServerResponse, status: number, titulo: string, corpo: string) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
  res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${escapar(titulo)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 20px;line-height:1.5}
a{display:block;padding:14px 16px;margin:10px 0;border:1px solid #8884;border-radius:12px;text-decoration:none;color:inherit}
a:hover{border-color:#c4562f}small{opacity:.7}</style></head><body><h1>${escapar(titulo)}</h1>${corpo}</body></html>`);
}

/** Caminho do arquivo pedido dentro da pasta; undefined se tentar sair dela (../). */
export function caminhoSeguro(pasta: string, url: string): string | undefined {
  let caminho: string;
  try {
    caminho = decodeURIComponent(new URL(url, 'http://x').pathname);
  } catch {
    return undefined;
  }
  if (caminho.includes('\0')) return undefined;
  const raiz = normalize(pasta + sep);
  const alvo = normalize(join(raiz, caminho));
  return alvo.startsWith(raiz) || alvo + sep === raiz ? alvo : undefined;
}

const arquivo = (p: string) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

function servirArquivos(app: Extract<App, { tipo: 'arquivos' }>, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' }).end();
    return;
  }
  const pedido = caminhoSeguro(app.pasta, req.url ?? '/');
  if (!pedido) {
    res.writeHead(400).end();
    return;
  }
  let alvo = arquivo(pedido) ? pedido : join(pedido, 'index.html');
  if (!arquivo(alvo)) {
    // App de página única: rotas sem extensão caem no index.html; arquivo inexistente com extensão é 404.
    alvo = extname(pedido) ? '' : join(app.pasta, 'index.html');
  }
  if (!alvo || !arquivo(alvo)) {
    pagina(res, 404, 'Não encontrado', `<p>${escapar(app.titulo)}: arquivo não encontrado. O build foi gerado (<code>npm run build</code>)?</p>`);
    return;
  }
  const ext = extname(alvo).toLowerCase();
  const imutavel = /[\\/]assets[\\/]/.test(alvo); // arquivos com hash no nome (Vite)
  const cabecalhos: Record<string, string> = {
    'content-type': TIPOS[ext] ?? 'application/octet-stream',
    'cache-control': imutavel ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
    vary: 'accept-encoding',
  };
  const gzip = COMPACTAVEIS.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
  if (gzip) cabecalhos['content-encoding'] = 'gzip';
  else cabecalhos['content-length'] = String(statSync(alvo).size);
  res.writeHead(200, cabecalhos);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const fluxo = createReadStream(alvo);
  fluxo.on('error', () => res.destroy());
  (gzip ? fluxo.pipe(createGzip()) : fluxo).pipe(res);
}

function encaminhar(app: Extract<App, { tipo: 'proxy' }>, req: IncomingMessage, res: ServerResponse) {
  const destino = request(
    {
      host: '127.0.0.1',
      port: app.porta,
      method: req.method,
      path: req.url,
      headers: {
        ...req.headers,
        'x-forwarded-for': req.socket.remoteAddress ?? '',
        'x-forwarded-host': req.headers.host ?? '',
        'x-forwarded-proto': 'http',
      },
    },
    (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    },
  );
  destino.on('error', () => {
    if (res.headersSent) return void res.destroy();
    pagina(res, 502, app.titulo, `<p><strong>${escapar(app.titulo)}</strong> não está respondendo no PC (porta ${app.porta}).</p><p><small>Confira se o app está rodando.</small></p>`);
  });
  req.pipe(destino);
}

function listaDeApps(apps: App[], res: ServerResponse) {
  const itens = apps.map((a) => `<a href="http://${a.nome}.local/"><strong>${escapar(a.titulo)}</strong><br><small>http://${a.nome}.local</small></a>`).join('');
  pagina(res, 200, 'Aplicativos da casa', itens);
}

export function criarServidor(apps: App[]) {
  return createServer((req, res) => {
    const app = appDoHost(apps, req.headers.host);
    if (!app) return listaDeApps(apps, res);
    if (app.tipo === 'arquivos') return servirArquivos(app, req, res);
    return encaminhar(app, req, res);
  });
}
