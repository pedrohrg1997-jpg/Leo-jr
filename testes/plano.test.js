import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planejar, lerMedidas, valeAgora, FRENTES } from '../publico/plano.js';

const dados = JSON.parse(readFileSync(new URL('../publico/dados/goinfra.json', import.meta.url)));
const S = dados.tabelas.sem.servicos;
const BANHEIRO = 'Banheiro de 1.5 por 4 quero trocar o revestimento de piso e parede vaso; lavatório e seus complementares quais os itens e subitens da goinfra pra isso';
const cods = (p, item) => p.itens.find((i) => i.nome.startsWith(item)).subitens.filter((s) => valeAgora(p, s)).map((s) => s.escolhido.c);

test('lê as medidas do ambiente', () => {
  assert.deepEqual([lerMedidas('banheiro de 1.5 por 4').comprimento, lerMedidas('banheiro de 1.5 por 4').largura], [4, 1.5]);
  assert.equal(lerMedidas('cozinha 3 x 2,5 altura 2,8').altura, 2.8);
  assert.equal(lerMedidas('2x3x2.7').altura, 2.7);
  assert.equal(lerMedidas('sem medida'), null);
});

test('todo código das frentes existe nas duas tabelas', () => {
  for (const k of ['com', 'sem']) {
    const tem = new Set(dados.tabelas[k].servicos.map((s) => s.c));
    for (const f of FRENTES) for (const s of f.subitens) for (const c of s.opcoes) assert.ok(tem.has(c), `${k} ${c} (${s.nome})`);
  }
});

test('banheiro 1,5 x 4: itens, subitens e quantidades', () => {
  const p = planejar(S, BANHEIRO);
  assert.ok(p && p.troca && p.molhada);
  assert.deepEqual(p.itens.map((i) => i.nome), ['Piso', 'Parede (revestimento)', 'Vaso sanitário', 'Lavatório', 'Complementares']);
  assert.equal(p.areaPiso, 6);
  assert.equal(p.areaParede, 26.92); // 11 m × 2,60 − 1,68 da porta
  assert.deepEqual(cods(p, 'Piso'), ['020112', '121001', '220311', '220920']);
  assert.deepEqual(cods(p, 'Parede'), ['020115', '200101', '200201', '201302']);
  assert.deepEqual(cods(p, 'Vaso'), ['020137', '080504', '080526', '080532']);
  assert.deepEqual(cods(p, 'Lavatório'), ['020138', '020140', '080541', '080550', '080570', '080580', '080563', '080555']);
  const tudo = p.itens.flatMap((i) => i.subitens);
  assert.ok(tudo.filter((s) => s.origem === 'opcao').every((s) => !s.aprovado), 'opções começam negadas');
  assert.ok(tudo.filter((s) => s.origem !== 'opcao').every((s) => s.aprovado), 'pedido e necessário começam aprovados');
  assert.equal(tudo.find((s) => s.nome === 'Retirar os metais antigos').q, 3);
  assert.deepEqual(p.naoReconhecido, []);
});

test('vaso convencional traz os complementos que não vêm na composição', () => {
  const p = planejar(S, BANHEIRO), vaso = p.itens.find((i) => i.nome.startsWith('Vaso'));
  vaso.subitens.find((s) => s.nome === 'Vaso sanitário novo').escolhido = S.find((s) => s.c === '080502');
  assert.deepEqual(cods(p, 'Vaso'), ['020137', '080502', '080526', '080510', '080520', '080515', '080514', '080532']);
});

test('medidas ajustadas e textos de um serviço só', () => {
  assert.equal(planejar(S, BANHEIRO, { altura: 1.5, vaos: 0 }).areaParede, 16.5);
  for (const t of ['construir uma parede de 5 m2', 'pintar 30 m2 de parede', 'piso cerâmico 12 m2', 'azulejo 3 x 2,5', 'demolir parede 2 m3', 'telhado 40 m2'])
    assert.equal(planejar(S, t), null, t);
  const novo = planejar(S, 'cozinha nova 3 x 2: piso cerâmico e azulejo na parede');
  assert.ok(!novo.troca && cods(novo, 'Parede').includes('200101') && !cods(novo, 'Piso').includes('020112'));
});
