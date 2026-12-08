# CLAUDE.md — portal-local

Programa único que dá nome aos apps da casa: anuncia `<nome>.local` na rede (mDNS) e, na porta 80,
serve ou encaminha cada nome para o app certo. Configuração em `apps.json`.

## Regras
- **Spec leve:** a fonte da verdade é `docs/spec.md`. Mudança de comportamento → atualizar a spec e o
  Histórico antes do código.
- Só rede de casa: firewall só no perfil Privado, nada no roteador, não virar servidor de DNS da casa.
- Mudanças nos apps de destino (ex.: imposto-pago) seguem as regras do projeto deles — o portal não
  altera código de outros projetos.
- Dependências só com licença permissiva (MIT, Apache-2.0, BSD, ISC). Textos em pt-BR; Windows/PowerShell.
- Scripts `.ps1`: UTF-8 com BOM, CRLF, compatíveis com Windows PowerShell 5.1.

## Comandos
- `npm install` · `npm start` (porta 80; `PORTAL_PORTA` e `PORTAL_IP` para testes) · `npm test` (node:test) ·
  `npm run typecheck`.
- `scripts\instalar.ps1` (administrador): firewall + tarefa agendada "Portal Local" + inicia.
  `scripts\desinstalar.ps1` desfaz. Log em `logs\portal.log`.

## Incluir um app
Acrescente em `apps.json`: `{ "nome": "x", "titulo": "X", "tipo": "proxy", "porta": 1234 }` ou
`{ "nome": "x", "titulo": "X", "tipo": "arquivos", "pasta": "../x/dist" }` e reinicie a tarefa
(`Stop-ScheduledTask`/`Start-ScheduledTask -TaskName "Portal Local"`).
