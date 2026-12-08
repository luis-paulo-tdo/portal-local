# Spec 001 — Portal Local (nomes .local para os apps da casa)

| Campo | Valor |
|---|---|
| Status | Em implementação |
| Depende de | — |
| Última atualização | 2026-12-08 |

## Contexto
Os apps da suíte rodam no PC de casa e são abertos de outros aparelhos pelo IP e pela porta
(`http://192.168.0.101:5173`, `http://192.168.0.101:8080`), endereços difíceis de lembrar. A ideia é ter
vários apps na rede, cada um com um nome próprio, sem porta.

## Objetivo
Abrir cada app da casa por um nome fixo — `http://contadortokens.local`, `http://impostopago.local` —
em qualquer aparelho da rede de casa, com um único programa que serve todos.

## Histórias de usuário
- **H1.** Como usuário, quero abrir cada app digitando `http://<nome>.local`, sem IP nem porta.
- **H2.** Como usuário, quero incluir um app novo acrescentando uma linha num arquivo de configuração.
- **H3.** Como usuário, quero que o portal suba sozinho quando eu entrar no Windows.
- **H4.** Como usuário de um aparelho que não entende nomes `.local`, quero ainda conseguir ver a lista de
  apps pelo IP do PC.

## Regras de negócio
- **R1. Nomes:** cada app tem um nome em `apps.json` (minúsculas, números, hífen) e é anunciado na rede
  como `<nome>.local` por mDNS. Nomes iniciais: `contadortokens` e `impostopago`.
  Perguntas "legadas" (porta de origem ≠ 5353, como as do Android) recebem resposta direta no formato de
  DNS comum (RFC 6762 §6.7): mesmo id e pergunta, sem o bit cache-flush; pergunta AAAA recebe resposta
  vazia, para o aparelho não esperar o tempo-limite.
- **R2. Só na rede de casa:** mDNS só funciona na rede local; nenhuma porta aberta no roteador; regras de
  firewall só no perfil Privado (TCP 80 e UDP 5353).
- **R3. Não é o DNS da casa:** o portal só responde pelos próprios nomes. Com o PC desligado, os apps ficam
  fora do ar, mas a internet dos outros aparelhos não é afetada.
- **R4. Um programa, porta 80:** o portal escuta na porta 80 e escolhe o app pelo nome digitado (cabeçalho
  `Host`). Tipos de app:
  - `arquivos` — o portal serve a pasta do build (ex.: `contador-tokens/dist`), com página única
    (rotas sem extensão caem no `index.html`), gzip e cache longo nos arquivos com hash;
  - `proxy` — o portal encaminha para `localhost:<porta>` (ex.: imposto-pago na 8080).
- **R5. IP anunciado:** o da placa de rede da casa (rota padrão), ou o da mesma sub-rede de quem perguntou;
  nunca o de placas virtuais (Hyper-V, WSL, VirtualBox).
- **R6. Acesso pelo IP:** `http://<IP-do-PC>` mostra a lista de apps; os endereços antigos de cada app
  (ex.: `:8080`) continuam valendo.
- **R7. App fora do ar:** se o destino de um `proxy` não responde, o portal mostra uma página clara
  ("não está respondendo no PC"), sem travar.
- **R8. Inicialização:** tarefa agendada do Windows, em segundo plano e **sem janela** ("executar estando
  o usuário conectado ou não", S4U, sem guardar senha), sobe o portal quando o PC liga e ao entrar no
  Windows, e reinicia até 10 vezes se cair (ex.: rede ainda não pronta). Log em `logs/portal.log`.
- **R9. Segurança:** só GET/HEAD nos apps de arquivos; nenhum arquivo fora da pasta do app é servido.

## Critérios de aceite
- **CA-001-01** — Dado o portal rodando, quando abro `http://contadortokens.local` no PC e num celular no
  mesmo Wi-Fi, então o Contador de Tokens abre.
- **CA-001-02** — Dado o imposto-pago rodando, quando abro `http://impostopago.local`, então ele abre; e
  `http://<IP-do-PC>:8080` continua abrindo.
- **CA-001-03** — Quando abro `http://<IP-do-PC>`, então vejo a lista de apps com seus nomes.
- **CA-001-04** — Dado o imposto-pago parado, quando abro `http://impostopago.local`, então vejo a página
  "não está respondendo".
- **CA-001-05** — Dado `scripts\instalar.ps1` executado como administrador, então as regras TCP 80 e UDP
  5353 existem só no perfil Privado e a tarefa "Portal Local" existe; rodar de novo não duplica nada.
- **CA-001-06** — Dado que reiniciei o PC, quando entro no Windows, então os nomes voltam a funcionar sem
  ação manual.
- **CA-001-07** — Quando executo `npm test`, então os testes passam (roteamento por nome, arquivos e
  página única, gzip, proxy, app fora do ar, lista pelo IP, proteção de caminho, escolha do IP).

## Fora de escopo
- HTTPS/certificado, acesso de fora de casa, nomes fora do `.local` (ex.: `.casa` no roteador).
- IPv6 (registros AAAA) e WebSocket no proxy (nenhum app atual usa).
- Celulares Android antigos que não resolvem `.local`: usam o IP (R6).

## Riscos e mitigações
Avaliação de 2026-12-08. Nenhuma mitigação abaixo foi aplicada ainda; as que dependem do portal estão
em "Perguntas em aberto".

| # | Risco | Novo com o portal? | Mitigação proposta |
|---|---|---|---|
| RS1 | Qualquer aparelho no Wi-Fi de casa abre os apps, inclusive os dados financeiros do imposto-pago (visitas, TVs, câmeras e outros aparelhos conectados). | Não (já valia para `:8080`, spec 006 do imposto-pago) | Rede de convidados no roteador para visitas e aparelhos conectados (usuário). Login no imposto-pago, se desejado, é spec do próprio imposto-pago (Q3). |
| RS2 | Os apps ficam mais fáceis de achar: anúncio dos nomes ao subir e lista de apps em `http://<IP-do-PC>`. | Sim | Q2: manter ou tirar a lista pelo IP. |
| RS3 | Tráfego em HTTP, sem criptografia: quem está na mesma rede, com conhecimento técnico, poderia ler. | Não | Fora de escopo (HTTPS), como no imposto-pago (D-09). |
| RS4 | Outro aparelho da rede pode se passar por `<nome>.local` (característica do mDNS). | Sim | Aceito: exige alguém mal-intencionado dentro da rede de casa. |
| RS5 | Um serviço a mais escutando no PC (porta 80). | Sim | Código pequeno, só serve a pasta de cada app (R9, testado) e roda sem privilégio de administrador. Q1: restringir as regras de firewall à sub-rede local. |
| RS6 | Exposição na internet. | Não | Portal não abre portas no roteador nem usa UPnP; firewall só no perfil Privado (R2). O usuário confere se a DMZ e o encaminhamento de portas do roteador estão desligados para o PC. |
| RS7 | `scripts\iniciar.ps1` fica numa pasta que o usuário pode editar e roda a cada login. | Sim (mínimo) | Aceito: um programa malicioso com o mesmo usuário já teria outras formas de persistência. |

## Perguntas em aberto
- [ ] **Q1.** Restringir as regras de firewall (TCP 80 e UDP 5353) a aparelhos da mesma sub-rede do PC
  (`-RemoteAddress LocalSubnet` no `instalar.ps1`)? Protege se uma rede for marcada como Privada por
  engano. Proposta: sim.
- [ ] **Q2.** Manter a lista de apps em `http://<IP-do-PC>` (ajuda aparelhos que não entendem `.local`,
  R6/H4) ou tirá-la para não facilitar a descoberta (RS2)?
- [ ] **Q3.** Os dados do imposto-pago devem ficar visíveis para todos da rede de casa? Se não, abrir uma
  spec de login no imposto-pago (o portal não muda).

## Notas de implementação
Node 24 rodando TypeScript direto (sem build). Dependência: `multicast-dns` (MIT). `src/config.ts`
(lista e validação), `src/http.ts` (arquivos/proxy/lista), `src/mdns.ts` (respostas mDNS),
`src/rede.ts` (escolha do IP), `src/portal.ts` (início). Scripts em `scripts/` (UTF-8 com BOM, Windows
PowerShell 5.1): `instalar.ps1`, `iniciar.ps1`, `desinstalar.ps1`.

## Histórico
| Data | Mudança |
|---|---|
| 2026-12-08 | Criada a pedido do usuário (nomes `contadortokens` e `impostopago`); Status → Em implementação |
| 2026-12-08 | Avaliação de riscos registrada (RS1–RS7); mitigações em aberto (Q1–Q3), nenhuma aplicada |
| 2026-12-08 | R8: tarefa S4U sem janela (a janela escondida aparecia no Windows Terminal e, ao ser fechada, derrubava o portal); sobe também ao ligar o PC |
| 2026-12-08 | R1: celulares Android não abriam os nomes (perguntavam repetidas vezes); resposta legada sem cache-flush e AAAA respondida vazia |
