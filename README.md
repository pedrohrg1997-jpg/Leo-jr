# Leo jr · Orçamento de obra com a tabela GOINFRA

Versão prévia de um sistema para orçar serviços de obra com a **tabela oficial de custos de Obras Civis da GOINFRA** (Goiás).

Na obra, você descreve o serviço por texto ou pela voz (ex.: "construir uma parede de 5 m2"). O sistema:
1. lê a quantidade do texto;
2. sugere os serviços da tabela que costumam ir juntos (parede: alvenaria + chapisco + reboco);
3. mostra a composição oficial de cada serviço (mão de obra e materiais com consumo);
4. monta o orçamento com material, mão de obra, BDI e total, e a lista de materiais e horas.

## O que é dado e o que é sugestão
- **Planilha GOINFRA** (dado oficial, sem alteração): código, descrição, unidade, preço de material, de mão de obra e total, e a composição de cada serviço.
- **Sugestão do sistema** (sempre confira): quais serviços combinam com o seu texto, a quantidade lida do texto e o fator de cada etapa (por exemplo, chapisco e reboco nos 2 lados da parede).

## Plano de reforma (v0.3)
Quando o texto pede mais de um serviço (ou uma troca com as medidas do ambiente), o sistema monta um **plano** em vez de um pacote só. Exemplo: "Banheiro de 1.5 por 4 quero trocar o revestimento de piso e parede, vaso e lavatório e seus complementares".
- **Medidas** lidas do texto (comprimento × largura; altura e desconto de portas editáveis): piso = C × L; paredes = perímetro × altura − portas e janelas.
- **Itens** (Piso, Parede, Vaso, Lavatório, Complementares) e **subitens** (serviços da planilha GOINFRA, com a composição oficial de cada um).
- Cada subitem tem origem: **Pedido** (está no texto), **Necessário** (vai junto para executar, por exemplo a retirada do antigo ou o sifão do lavatório, que não vem na composição) e **Opção** (o sistema acha que pode entrar: começa negada, a pessoa aprova ou nega).
- O orçamento sai agrupado e numerado (1, 1.1, 1.2…), também no texto copiado, no CSV e na impressão.
- As regras ficam em `publico/plano.js` (lista `FRENTES`): para acrescentar um serviço ao plano, acrescente um subitem com os códigos da planilha.

## Dados
`publico/dados/goinfra.json` vem das planilhas oficiais baixadas do site da GOINFRA (cdn.goinfra.go.gov.br, "Obras Civis"):
- T348: agosto/2026, com desoneração (data base 01/08/2026);
- T349: agosto/2026, sem desoneração (data base 01/08/2026).

Para atualizar quando sair tabela nova: baixe o "Custo Referencial de Serviços.xls" e o "Relatório de Composição do Serviço.xls" das duas tabelas e rode
`npx -y -p xlsx@0.18.5 node ferramentas/converter.cjs <precos_com.xls> <comp_com.xls> <precos_sem.xls> <comp_sem.xls> publico/dados/goinfra.json`
(se o `require('xlsx')` não achar o pacote, instale-o numa pasta temporária). Depois rode `npm test`.

## Rodar
`node servidor.js` (porta 4140, ou a variável PORT). Sem dependências. Testes: `npm test`.
Para testar só na própria máquina: `HOST=127.0.0.1 PORT=4190 node servidor.js`.

## Tela (v0.2)
Celular primeiro (uso na obra): seletor de tabela em 2 botões no topo, exemplos numa faixa que rola de lado, quantidade com + e −, barra fixa embaixo com o total (some com o teclado aberto) e desfazer ao tirar um item ou limpar. No computador o orçamento fica numa coluna fixa à direita. Imprimir/PDF sai como tabela (código, serviço, unidade, quantidade, material, mão de obra, unitário, subtotal) e totais.

Conferência de ponta a ponta no navegador (Pixel 7, iPhone 13 e computador), fora do `npm test` porque precisa do Playwright:
`node ferramentas/conferir-tela.cjs http://127.0.0.1:4190 /pasta/dos/prints` (use `PW=/caminho/node_modules/playwright` se ele não estiver no projeto).

## Privacidade
Nada é enviado ao servidor: o orçamento fica salvo só no navegador (localStorage). A voz usa o reconhecimento do próprio navegador (no Chrome, o áudio vai para o serviço de voz do Google, não para este servidor).
