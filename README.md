# Portal Local

Dá um nome fácil a cada aplicativo da casa. Em vez de `http://192.168.0.101:8080`, qualquer aparelho do
Wi-Fi de casa abre:

| Endereço | Aplicativo |
|---|---|
| http://contadortokens.local | Contador de Tokens |
| http://impostopago.local | Imposto Pago |

Funciona só dentro da rede de casa. Nada fica exposto na internet.

## Como funciona

```
celular ──► http://contadortokens.local ─┐
celular ──► http://impostopago.local ────┤──► Portal (porta 80) ──► contador-tokens/dist (arquivos)
                                         │                      └─► localhost:8080 (imposto-pago)
                                         └── o Portal responde "esse nome é o PC 192.168.0.101" (mDNS)
```

O Portal não é o DNS da casa: ele só responde pelos próprios nomes. Se o PC desligar, os apps saem do ar,
mas a internet dos outros aparelhos continua normal.

## Instalar (uma vez)

Requer [Node.js](https://nodejs.org/) 24 ou mais recente. No **PowerShell como administrador**:

```powershell
cd C:\Aplicativos\portal-local
npm install
powershell -ExecutionPolicy Bypass -File scripts\instalar.ps1
```

O script:
1. libera no firewall a porta 80 (páginas) e a 5353 (nomes), **só em rede Privada**;
2. cria a tarefa "Portal Local", que sobe o portal sempre que você entra no Windows;
3. inicia o portal.

Recomendado: no roteador, reserve o IP do PC (procure "Reserva de DHCP" ou "IP fixo").

## Incluir um aplicativo

Acrescente uma linha em [`apps.json`](apps.json) e reinicie o portal:

```json
{ "nome": "meuapp", "titulo": "Meu App", "tipo": "proxy", "porta": 3000 }
```

- `"tipo": "proxy"` — app que já roda numa porta do PC.
- `"tipo": "arquivos"` com `"pasta": "../meuapp/dist"` — app só de página (build do Vite, por exemplo).

```powershell
Stop-ScheduledTask -TaskName "Portal Local"; Start-ScheduledTask -TaskName "Portal Local"
```

## Quando o nome não abre

| Sintoma | O que fazer |
|---|---|
| Nenhum endereço abre, nem `http://<IP-do-PC>` | Confira se o PC está ligado e se a rede do Windows está como **Privada**. |
| `http://<IP-do-PC>` abre a lista, mas o nome não | O aparelho não entende nomes `.local` (alguns Android antigos). Use a lista pelo IP. |
| Abre a página "não está respondendo" | O app de destino está parado (ex.: Docker do imposto-pago). |
| Carrega devagar ou fica "carregando" no celular | Sinal de Wi-Fi fraco: aproxime-se do roteador. |

Log: `logs\portal.log`. Para remover tudo: `scripts\desinstalar.ps1` (como administrador).

## Desenvolvimento

```powershell
npm test            # testes (node:test)
npm run typecheck   # checagem de tipos
npm start           # roda na porta 80 (PORTAL_PORTA=8090 para outra porta)
```
