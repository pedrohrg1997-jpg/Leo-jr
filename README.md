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

## Dados
`publico/dados/goinfra.json` vem das planilhas oficiais baixadas do site da GOINFRA (cdn.goinfra.go.gov.br, "Obras Civis"):
- T348: agosto/2026, com desoneração (data base 01/08/2026);
- T349: agosto/2026, sem desoneração (data base 01/08/2026).

Para atualizar quando sair tabela nova: baixe o "Custo Referencial de Serviços.xls" e o "Relatório de Composição do Serviço.xls" das duas tabelas e rode
`npx -y -p xlsx@0.18.5 node ferramentas/converter.cjs <precos_com.xls> <comp_com.xls> <precos_sem.xls> <comp_sem.xls> publico/dados/goinfra.json`
(se o `require('xlsx')` não achar o pacote, instale-o numa pasta temporária). Depois rode `npm test`.

## Rodar
`node servidor.js` (porta 4140, ou a variável PORT). Sem dependências. Testes: `npm test`.

## Privacidade
Nada é enviado ao servidor: o orçamento fica salvo só no navegador (localStorage). A voz usa o reconhecimento do próprio navegador (no Chrome, o áudio vai para o serviço de voz do Google, não para este servidor).
