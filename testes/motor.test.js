import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerQuantidade, sugerir, totais, insumos } from '../publico/motor.js';

const dados = JSON.parse(readFileSync(new URL('../publico/dados/goinfra.json', import.meta.url)));
const S = dados.tabelas.sem.servicos;

test('lê a quantidade do texto', () => {
  assert.deepEqual([lerQuantidade('parede de 5m2').valor, lerQuantidade('parede de 5m2').unidade], [5, 'm2']);
  assert.equal(lerQuantidade('30 metros quadrados').unidade, 'm2');
  assert.equal(lerQuantidade('azulejo 3 x 2,5').valor, 7.5);
  assert.equal(lerQuantidade('2,5 m3 de concreto').valor, 2.5);
  assert.equal(lerQuantidade('4 tomadas').valor, 4);
  assert.equal(lerQuantidade('sem número'), null);
});

test('parede de 5 m2 sugere alvenaria, chapisco e reboco em m2', () => {
  const r = sugerir(S, 'preciso construir uma parede de 5m2');
  const p = r.pacotes.find((x) => x.nome === 'Parede de alvenaria');
  assert.ok(p);
  assert.match(p.etapas[0].escolhido.d, /ALVENARIA/);
  assert.ok(p.etapas.some((e) => /CHAPISCO/.test(e.escolhido.d)));
  assert.ok(p.etapas.some((e) => /REBOCO/.test(e.escolhido.d)));
  assert.ok(p.etapas.every((e) => e.escolhido.u.toLowerCase() === 'm2'));
});

test('pintar parede não sugere levantar parede; demolir não sugere construir', () => {
  assert.ok(!sugerir(S, 'pintar 30 m2 de parede').pacotes.some((p) => p.nome === 'Parede de alvenaria'));
  const d = sugerir(S, 'demolir parede 2 m3');
  assert.equal(d.pacotes.length, 0);
  assert.match(d.busca[0].d, /DEMOLI/);
});

test('totais e lista de insumos batem com a planilha', () => {
  const s = S.find((x) => x.c === '100101');
  const t = totais([{ s, q: 10 }], 10);
  assert.equal(t.direto, Math.round(s.t * 10 * 100) / 100);
  assert.equal(t.total, Math.round(s.t * 10 * 1.1 * 100) / 100);
  const ins = insumos([{ s, q: 10 }]);
  assert.ok(Math.abs(ins.reduce((a, i) => a + i.vt, 0) - s.t * 10) < 0.5);
});

test('dados: composição de cada serviço soma o preço oficial', () => {
  for (const k of ['com', 'sem']) for (const s of dados.tabelas[k].servicos) {
    if (!s.ins) continue;
    const soma = s.ins.reduce((a, i) => a + (i.t || 0), 0);
    assert.ok(Math.abs(soma - s.t) <= 0.05 + 0.01 * s.t, `${k} ${s.c}`);
  }
});
