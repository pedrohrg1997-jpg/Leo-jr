import { sugerir, totais, insumos, arred } from './motor.js';
import { planejar, valeAgora, recalcular } from './plano.js';

const $ = (s) => document.querySelector(s);
const brl = (v) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const nfmt = (v, d = 2) => (v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CHAVE = 'orcamento-goinfra-v1';
const VERSAO = '0.3.0';
const SEM_GRUPO = 'Serviços';

let dados = null, sugestao = null, plano = null;

// Estado salvo neste aparelho. Lido com cuidado: dado corrompido ou navegador que bloqueia o armazenamento não pode travar a tela.
// Cada item: c = código GOINFRA, q = quantidade, g = item do plano a que pertence (Piso, Parede…), opcional.
function carregar() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(CHAVE) || '{}') || {}; } catch { s = {}; }
  const bdi = Number(s.bdi);
  return {
    tabela: s.tabela === 'com' ? 'com' : 'sem',
    bdi: Number.isFinite(bdi) ? Math.min(100, Math.max(0, bdi)) : 0,
    itens: (Array.isArray(s.itens) ? s.itens : []).filter((i) => i && typeof i.c === 'string' && Number.isFinite(Number(i.q)))
      .map((i) => ({ c: i.c, q: Math.max(0, Number(i.q)), ...(typeof i.g === 'string' && i.g ? { g: i.g.slice(0, 60) } : {}) })),
  };
}
const estado = carregar();
const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* sem armazenamento: segue só na memória */ } };
const tab = () => dados.tabelas[estado.tabela];
const porCodigo = () => new Map(tab().servicos.map((s) => [s.c, s]));
const chave = (it) => (it.g ? `${it.g}|${it.c}` : it.c);
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
const rolar = (el, block = 'start') => el.scrollIntoView({ behavior: calmo.matches ? 'auto' : 'smooth', block });
const ICO_LIXO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6h17"/><path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6"/><path d="M5.5 6l1 13.5A1.5 1.5 0 0 0 8 21h8a1.5 1.5 0 0 0 1.5-1.5L18.5 6"/><path d="M10 10.5v6"/><path d="M14 10.5v6"/></svg>';

// A caixa de aviso fica sempre na página (só some com a classe) para o leitor de tela anunciar cada aviso.
let desfazerDe = null; // foto do orçamento antes de uma sequência de "tirar"/"limpar"; some quando o aviso some
const esconderAviso = () => { $('#aviso').classList.remove('mostra'); desfazerDe = null; };
const avisar = (t, desfazer = null) => {
  const a = $('#aviso'), b = $('#desfazer');
  $('#aviso-txt').textContent = t; a.classList.add('mostra');
  b.hidden = !desfazer; b.onclick = desfazer ? () => { desfazer(); esconderAviso(); } : null;
  clearTimeout(avisar.t); avisar.t = setTimeout(esconderAviso, desfazer ? 8000 : 2600);
};
function mudarComDesfazer(texto, mudar) {
  const antes = desfazerDe || estado.itens.map((x) => ({ ...x }));
  mudar(); salvar(); desenharOrcamento();
  desfazerDe = antes;
  avisar(texto, () => { estado.itens = antes; salvar(); desenharOrcamento(); });
}

// Itens guardam só código + quantidade (+ item do plano); preço e composição sempre vêm da tabela escolhida.
function itensAtuais() {
  const m = porCodigo();
  return estado.itens.map((it) => ({ ...it, k: chave(it), s: m.get(it.c) })).filter((it) => it.s);
}
// Agrupa os itens do orçamento por item do plano, na ordem em que entraram, com a numeração 1, 1.1, 1.2…
function grupos(its) {
  const m = new Map();
  for (const it of its) { const g = it.g || SEM_GRUPO; if (!m.has(g)) m.set(g, []); m.get(g).push(it); }
  return [...m.entries()].map(([nome, lista], gi) => ({ nome, n: gi + 1, lista: lista.map((it, si) => ({ ...it, num: `${gi + 1}.${si + 1}` })) }));
}

function servicoHtml(s) {
  return `<div class="servico"><span class="linha1"><span class="tag dado">Planilha GOINFRA</span><span class="cod">${esc(s.c)}</span></span>` +
    `<span class="desc">${esc(s.d)}</span>` +
    `<span class="meta">${esc(s.g)} · unidade ${esc(s.u)} · <span class="preco">${brl(s.t)}/${esc(s.u)}</span></span></div>`;
}
// Composição oficial de um serviço (os subitens: mão de obra e materiais), para uma quantidade.
const composicaoHtml = (s, q) => `<table><tr><th>Insumo</th><th class="n">Consumo/${esc(s.u)}</th><th class="n">Total p/ ${nfmt(q)} ${esc(s.u)}</th><th class="n">Valor</th></tr>
  ${(s.ins || []).map((x) => `<tr><td>${x.k === 'MO' ? 'MO · ' : 'MAT · '}${esc(x.c)} ${esc(x.d)}</td><td class="n">${nfmt(x.q, 4)} ${esc(x.u)}</td><td class="n">${nfmt(x.q * q, 2)} ${esc(x.u)}</td><td class="n">${brl(x.t * q)}</td></tr>`).join('')}
  </table>`;

// ---------- Passo 2a: pacotes (um serviço só) ----------
function mostrarSugestao(irPara = true) {
  const p2 = $('#passo2'); p2.hidden = false;
  $('#modo-pacote').hidden = false; $('#plano').hidden = true;
  const q = sugestao.quantidade;
  $('#qtd').value = q ? q.valor : '';
  $('#qtd-lido').textContent = q ? `lido do texto: "${q.lido}"${q.unidade ? '' : ' (sem unidade)'}` : 'Não achei a quantidade no texto: digite aqui.';
  $('#pacotes').innerHTML = sugestao.pacotes.map((p, pi) => `
    <div class="pacote"><h3>${esc(p.nome)} <span class="tag sug">Sugestão</span></h3>
    ${p.etapas.map((e, ei) => `
      <div class="etapa">
        <label class="marcar"><input type="checkbox" checked data-p="${pi}" data-e="${ei}" aria-label="Usar ${esc(e.nome)}"></label>
        <div><div class="nome">${esc(e.nome)} ${e.fator !== 1 ? `<span class="fator">quantidade × ${Number(e.fator)}</span>` : ''}</div>
          <div class="escolhido">${servicoHtml(e.escolhido)}</div>
          ${e.opcoes.length > 1 ? `<select data-p="${pi}" data-e="${ei}" aria-label="Trocar o item da etapa ${esc(e.nome)}">${e.opcoes.map((o) =>
            `<option value="${esc(o.c)}" ${o.c === e.escolhido.c ? 'selected' : ''}>${esc(o.c)} · ${esc(o.d.slice(0, 70))} · ${brl(o.t)}/${esc(o.u)}</option>`).join('')}</select>` : ''}
        </div>
      </div>`).join('')}
    </div>`).join('') || '<p class="dica">Nenhum pacote pronto para esse serviço. Escolha na lista abaixo.</p>';
  desenharBusca();
  $('#outros').open = !sugestao.pacotes.length;
  $('#adicionar').hidden = !sugestao.pacotes.length;
  rotuloAdicionar();
  if (irPara) rolar(p2);
}
function desenharBusca() {
  $('#lista-busca').innerHTML = sugestao.busca.map((s) => `<li><div>${servicoHtml(s)}</div><button type="button" class="btn2" data-add="${esc(s.c)}" aria-label="Adicionar ${esc(s.c)}">+ Adicionar</button></li>`).join('')
    || '<li class="dica">Nada encontrado. Tente outras palavras (ex.: alvenaria, reboco, piso, pintura).</li>';
}

// ---------- Passo 2b: plano de reforma (itens e subitens, aprovar ou negar) ----------
const ORIGEM = { pedido: ['Pedido', 'pedido'], necessario: ['Necessário', 'nec'], opcao: ['Opção', 'opc'] };
const subsVisiveis = (it) => it.subitens.filter((s) => valeAgora(plano, s));

function mostrarPlano(irPara = true) {
  const p2 = $('#passo2'); p2.hidden = false;
  $('#modo-pacote').hidden = true; $('#plano').hidden = false;
  desenharPlano();
  desenharBusca();
  $('#outros').open = false;
  $('#adicionar').hidden = false;
  if (irPara) rolar(p2);
}

function desenharPlano() {
  const m = plano.medidas, aberto = new Set([...document.querySelectorAll('#plano .sub details[open]')].map((d) => d.closest('.sub').dataset.id));
  const campo = (id, rot, v, dica) => `<label class="med"><span>${rot}</span><input type="number" min="0" step="0.01" inputmode="decimal" data-med="${id}" value="${v ?? ''}">${dica ? `<small>${dica}</small>` : ''}</label>`;
  $('#plano').innerHTML = `
    <div class="medidas">
      <h3>Medidas do ambiente <span class="tag sug">Sugestão</span></h3>
      <p class="dica">${plano.lido ? `Lido do texto: "${esc(plano.lido.lido)}". ` : 'Não achei as medidas no texto: preencha abaixo. '}Confira a altura e o desconto de portas e janelas.</p>
      <div class="med-grade">
        ${campo('comprimento', 'Comprimento (m)', m.comprimento)}
        ${campo('largura', 'Largura (m)', m.largura)}
        ${campo('altura', 'Altura do revestimento (m)', m.altura, 'até o teto: 2,60')}
        ${campo('vaos', 'Portas e janelas (m²)', m.vaos, 'porta 0,80 × 2,10 = 1,68')}
      </div>
      <p class="med-res" id="med-res">Piso <strong>${nfmt(plano.areaPiso)} m²</strong> · Paredes <strong>${nfmt(plano.areaParede)} m²</strong> <span class="dica">(perímetro ${nfmt(plano.perimetro)} m × altura − portas e janelas)</span></p>
    </div>
    ${plano.naoReconhecido.length ? `<p class="aviso-plano">Não usei estas palavras: <strong>${plano.naoReconhecido.map(esc).join(', ')}</strong>. Se for um serviço, procure em "Outros serviços encontrados" ou descreva de outro jeito.</p>` : ''}
    <p class="legenda-origem"><span class="tag pedido">Pedido</span> está no texto · <span class="tag nec">Necessário</span> vai junto para executar · <span class="tag opc">Opção</span> o sistema acha que pode entrar: aprove ou negue</p>
    ${plano.itens.map((it, ii) => `
      <section class="item-plano">
        <h3><span class="num-item">${ii + 1}</span> ${esc(it.nome)} <span class="tag sug">Sugestão</span></h3>
        ${subsVisiveis(it).map((s, si) => { const id = `${ii}-${it.subitens.indexOf(s)}`, o = ORIGEM[s.origem]; return `
        <div class="sub ${s.aprovado ? 'sim' : 'nao'}" data-id="${id}">
          <div class="sub-topo"><span class="sub-num">${ii + 1}.${si + 1}</span><strong class="sub-nome">${esc(s.nome)}</strong><span class="tag ${o[1]}">${o[0]}</span></div>
          <div class="escolhido">${servicoHtml(s.escolhido)}</div>
          ${s.opcoes.length > 1 ? `<select data-troca="${id}" aria-label="Trocar o serviço de ${esc(s.nome)}">${s.opcoes.map((x) =>
            `<option value="${esc(x.c)}" ${x.c === s.escolhido.c ? 'selected' : ''}>${esc(x.c)} · ${esc(x.d.slice(0, 70))} · ${brl(x.t)}/${esc(x.u)}</option>`).join('')}</select>` : ''}
          <p class="motivo">${esc(s.motivo)}</p>
          <div class="sub-ctrl">
            <label class="sub-qtd">Quantidade <span class="tag sug">Sugestão</span> <input type="number" min="0" step="0.01" inputmode="decimal" value="${arred(s.q)}" data-sq="${id}" aria-label="Quantidade de ${esc(s.nome)}"> <span>${esc(s.escolhido.u)}</span></label>
            <span class="sub-valor" data-sv="${id}">${brl(s.escolhido.t * s.q)}</span>
          </div>
          <div class="decide" role="group" aria-label="Decisão sobre ${esc(s.nome)}">
            <button type="button" data-sim="${id}" aria-pressed="${s.aprovado}">Aprovar</button>
            <button type="button" data-nao="${id}" aria-pressed="${!s.aprovado}">Negar</button>
          </div>
          <details${aberto.has(id) ? ' open' : ''}><summary>Composição oficial (${(s.escolhido.ins || []).length} insumos)</summary><div class="tab-rolar" data-sc="${id}">${composicaoHtml(s.escolhido, s.q)}</div></details>
        </div>`; }).join('')}
      </section>`).join('')}`;
  rotuloAdicionar();
}
const subPorId = (id) => { const [i, s] = String(id).split('-').map(Number); return plano?.itens[i]?.subitens[s]; };
function aprovadosDoPlano() {
  const out = [];
  for (const it of plano.itens) for (const s of subsVisiveis(it)) if (s.aprovado && s.q > 0) out.push({ g: it.nome, c: s.escolhido.c, q: s.q });
  return out;
}
// Recalcula o plano (medidas ou tabela mudaram) com o MESMO texto da busca, mantendo as decisões, as trocas de serviço
// e as quantidades que a pessoa digitou. Os subitens são casados pelo item e pelo nome, não pela posição.
function replanejar() {
  const velho = plano, m = {};
  document.querySelectorAll('#plano [data-med]').forEach((el) => { const v = Number(el.value); m[el.dataset.med] = el.value === '' || !Number.isFinite(v) ? null : Math.max(0, v); });
  const novo = planejar(tab().servicos, velho.texto, m);
  if (!novo) return false;
  const antes = new Map(velho.itens.flatMap((it) => it.subitens.map((s) => [`${it.id}|${s.nome}|${s.soNovo ? 1 : 0}`, s])));
  for (const it of novo.itens) for (const s of it.subitens) {
    const v = antes.get(`${it.id}|${s.nome}|${s.soNovo ? 1 : 0}`); if (!v) continue;
    s.aprovado = v.aprovado; s.escolhido = s.opcoes.find((o) => o.c === v.escolhido.c) || s.escolhido;
    if (v.mexido) { s.q = v.q; s.mexido = true; }
  }
  plano = recalcular(novo);
  return true;
}
// Atualiza as quantidades e valores do plano no lugar (sem recriar a tela: o foco e o próximo toque não se perdem).
function atualizarQtdsPlano() {
  $('#med-res').innerHTML = `Piso <strong>${nfmt(plano.areaPiso)} m²</strong> · Paredes <strong>${nfmt(plano.areaParede)} m²</strong> <span class="dica">(perímetro ${nfmt(plano.perimetro)} m × altura − portas e janelas)</span>`;
  plano.itens.forEach((it, ii) => it.subitens.forEach((s, si) => {
    const id = `${ii}-${si}`, inp = $(`[data-sq="${id}"]`); if (!inp) return;
    if (document.activeElement !== inp) inp.value = arred(s.q);
    $(`[data-sv="${id}"]`).textContent = brl(s.escolhido.t * s.q);
    $(`[data-sc="${id}"]`).innerHTML = composicaoHtml(s.escolhido, s.q);
  }));
  rotuloAdicionar();
}

function rotuloAdicionar() {
  const b = $('#adicionar');
  if (plano && !$('#plano').hidden) {
    const n = aprovadosDoPlano().length;
    let opc = 0; for (const it of plano.itens) for (const s of subsVisiveis(it)) if (!s.aprovado) opc++;
    b.textContent = n ? `Adicionar ${n} ${n === 1 ? 'subitem aprovado' : 'subitens aprovados'} ao orçamento` : 'Aprove ao menos um subitem (com quantidade)';
    b.disabled = !n;
    $('#plano-resumo').textContent = `${n} ${n === 1 ? 'aprovado' : 'aprovados'} · ${opc} ${opc === 1 ? 'negado' : 'negados'} (as opções começam negadas)`;
    return;
  }
  const n = document.querySelectorAll('#pacotes input[type=checkbox]:checked').length;
  b.textContent = n ? `Adicionar ${n} ${n === 1 ? 'serviço' : 'serviços'} ao orçamento` : 'Marque ao menos um serviço';
  b.disabled = !n;
  $('#plano-resumo').textContent = '';
}

let somados = 0; // quantos já estavam no orçamento e tiveram a quantidade somada
function adicionar(c, q, g) {
  if (!(q > 0)) { avisar('Digite a quantidade primeiro.'); $('#qtd').focus(); return false; }
  const ex = estado.itens.find((i) => i.c === c && (i.g || '') === (g || ''));
  if (ex) { ex.q = arred(ex.q + q); somados++; } else estado.itens.push(g ? { c, q: arred(q), g } : { c, q: arred(q) });
  return true;
}

// ---------- Passo 3: orçamento ----------
const cartao = (k) => [...document.querySelectorAll('#itens .item')].find((el) => el.dataset.k === k);

function desenharOrcamento() {
  const its = itensAtuais(), gs = grupos(its);
  const abertos = new Set([...document.querySelectorAll('#itens .item details[open]')].map((d) => d.closest('.item').dataset.k));
  $('#vazio').hidden = its.length > 0;
  $('#contagem').textContent = its.length ? `· ${its.length} ${its.length === 1 ? 'subitem' : 'subitens'}` : '';
  const semGrupos = gs.length === 1 && gs[0].nome === SEM_GRUPO;
  $('#itens').innerHTML = gs.map((g) => `
    ${semGrupos ? '' : `<h3 class="grupo"><span class="num-item">${g.n}</span> ${esc(g.nome)} <span class="grupo-total">${brl(g.lista.reduce((a, it) => a + it.s.t * it.q, 0))}</span></h3>`}
    ${g.lista.map((it) => { const k = esc(it.k), c = esc(it.s.c); return `
    <div class="item" data-k="${k}">
      <div class="item-topo"><span class="item-num">${semGrupos ? it.num.split('.')[1] : it.num}</span>${servicoHtml(it.s)}<button type="button" class="tirar" data-rm="${k}" aria-label="Tirar ${c} do orçamento" title="Tirar do orçamento">${ICO_LIXO}</button></div>
      <div class="item-ctrl">
        <div class="passo-qtd" role="group" aria-label="Quantidade de ${c}">
          <button type="button" data-menos="${k}" aria-label="Diminuir 1 em ${c}">−</button>
          <input type="number" min="0" step="0.01" inputmode="decimal" value="${arred(it.q)}" data-q="${k}" aria-label="Quantidade de ${c} (${esc(it.s.u)})">
          <span class="un">${esc(it.s.u)}</span>
          <button type="button" data-mais="${k}" aria-label="Aumentar 1 em ${c}">+</button>
        </div>
        <span class="sub-total">${brl(it.s.t * it.q)}</span>
      </div>
      <div class="item-base">Material ${brl(it.s.mat * it.q)} · Mão de obra ${brl(it.s.mo * it.q)}</div>
      <details${abertos.has(it.k) ? ' open' : ''}><summary>Ver composição oficial (${(it.s.ins || []).length} insumos)</summary>
        <div class="tab-rolar">${composicaoHtml(it.s, it.q)}</div></details>
    </div>`; }).join('')}`).join('');
  desenharDerivados(its);
}
function desenharDerivados(its = itensAtuais()) {
  if (!$('#lista-materiais').hidden) desenharMateriais();
  desenharImpressao(its);
  desenharTotais(its);
}
function desenharTotais(its = itensAtuais()) {
  const t = totais(its, estado.bdi);
  $('#totais').innerHTML = `<dt>Material</dt><dd>${brl(t.mat)}</dd><dt>Mão de obra</dt><dd>${brl(t.mo)}</dd>` +
    `<dt>Custo direto</dt><dd>${brl(t.direto)}</dd><dt>BDI (${nfmt(estado.bdi)}%)</dt><dd>${brl(t.bdi)}</dd>` +
    `<dt class="total">Total</dt><dd class="total">${brl(t.total)}</dd>`;
  if (document.activeElement !== $('#bdi')) $('#bdi').value = estado.bdi;
  $('#barra').hidden = !its.length;
  document.body.classList.toggle('com-barra', its.length > 0);
  $('#barra-total').textContent = brl(t.total);
  $('#barra-rot').textContent = `Total · ${its.length} ${its.length === 1 ? 'subitem' : 'subitens'}${estado.bdi ? ` · BDI ${nfmt(estado.bdi)}%` : ''}`;
}
// Para imprimir/PDF: uma tabela limpa, com itens e subitens numerados.
function desenharImpressao(its) {
  $('#imprimir-info').textContent = `${tab().titulo} · data base ${tab().dataBase} · emitido em ${new Date().toLocaleDateString('pt-BR')} · versão prévia: confira cada item`;
  const cab = `<tr><th>Item</th><th>Código</th><th>Serviço</th><th>Un.</th><th class="n">Qtd.</th><th class="n">Material</th><th class="n">Mão de obra</th><th class="n">Unitário</th><th class="n">Subtotal</th></tr>`;
  $('#tabela-impressao').innerHTML = its.length ? cab + grupos(its).map((g) =>
    `<tr class="linha-grupo"><td>${g.n}</td><td colspan="7">${esc(g.nome)}</td><td class="n">${brl(g.lista.reduce((a, it) => a + it.s.t * it.q, 0))}</td></tr>` +
    g.lista.map((it) => `<tr><td>${it.num}</td><td>${esc(it.s.c)}</td><td>${esc(it.s.d)}</td><td>${esc(it.s.u)}</td><td class="n">${nfmt(it.q)}</td><td class="n">${brl(it.s.mat * it.q)}</td><td class="n">${brl(it.s.mo * it.q)}</td><td class="n">${brl(it.s.t)}</td><td class="n">${brl(it.s.t * it.q)}</td></tr>`).join('')).join('') : '';
}
function desenharMateriais() {
  const lst = insumos(itensAtuais());
  $('#lista-materiais').innerHTML = lst.length ? `<h3>Materiais e horas <span class="tag dado">Composição GOINFRA</span></h3>
    <table><tr><th>Insumo</th><th class="n">Quantidade</th><th class="n">Valor</th></tr>
    ${lst.map((x) => `<tr><td>${x.k === 'MO' ? 'MO · ' : 'MAT · '}${esc(x.c)} ${esc(x.d)}</td><td class="n">${nfmt(x.qt, 2)} ${esc(x.u)}</td><td class="n">${brl(x.vt)}</td></tr>`).join('')}</table>` : '';
}

function textoOrcamento() {
  const its = itensAtuais(), t = totais(its, estado.bdi);
  const l = [`ORÇAMENTO - ${tab().titulo}`, ''];
  for (const g of grupos(its)) {
    l.push(`${g.n}. ${g.nome.toUpperCase()}`);
    for (const it of g.lista) l.push(`${it.num} ${it.s.c} ${it.s.d}`, `     ${nfmt(it.q)} ${it.s.u} x ${brl(it.s.t)} = ${brl(it.s.t * it.q)}`);
    l.push('');
  }
  l.push(`Material: ${brl(t.mat)}`, `Mão de obra: ${brl(t.mo)}`, `Custo direto: ${brl(t.direto)}`, `BDI ${nfmt(estado.bdi)}%: ${brl(t.bdi)}`, `TOTAL: ${brl(t.total)}`,
    '', `Fonte: GOINFRA, ${tab().titulo}, data base ${tab().dataBase}.`);
  return l.join('\n');
}
function csv() {
  const its = itensAtuais(), q = (v) => `"${String(v).replace(/"/g, '""')}"`, n = (v) => String(arred(v)).replace('.', ',');
  const l = [['Item', 'Subitem', 'Grupo', 'Código', 'Serviço', 'Unidade', 'Quantidade', 'Preço material', 'Preço mão de obra', 'Preço unitário', 'Subtotal'].map(q).join(';')];
  for (const g of grupos(its)) for (const it of g.lista) l.push([g.n, it.num.split('.')[1], g.nome, it.s.c, it.s.d, it.s.u, n(it.q), n(it.s.mat), n(it.s.mo), n(it.s.t), n(it.s.t * it.q)].map(q).join(';'));
  const t = totais(its, estado.bdi);
  l.push('', [q('BDI %'), n(estado.bdi)].join(';'), [q('Total'), n(t.total)].join(';'), q(`Fonte: GOINFRA ${tab().titulo}`));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'orcamento-goinfra.csv'; a.hidden = true; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function buscarAgora(irPara = true) {
  const t = $('#texto').value.trim();
  if (!t) { avisar('Descreva o serviço primeiro.'); return; }
  sugestao = sugerir(tab().servicos, t);
  plano = planejar(tab().servicos, t);
  if (plano) mostrarPlano(irPara); else mostrarSugestao(irPara);
}

// Microfone: reconhecimento de voz do próprio navegador (Chrome/Android). O áudio não passa pelo nosso servidor.
function prepararMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, b = $('#mic'), aviso = $('#mic-aviso');
  if (!SR) { b.addEventListener('click', () => { aviso.hidden = false; aviso.textContent = 'Este navegador não reconhece voz aqui. Use o microfone do teclado do celular para ditar.'; $('#texto').focus(); }); return; }
  let rec = null;
  b.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = 'pt-BR'; rec.interimResults = false; rec.maxAlternatives = 1;
    b.classList.add('gravando'); aviso.hidden = false; aviso.textContent = 'Ouvindo… fale o serviço e a medida.';
    rec.onresult = (e) => { const f = e.results[0][0].transcript; const ta = $('#texto'); ta.value = (ta.value ? ta.value + ' ' : '') + f; };
    rec.onerror = (e) => { aviso.textContent = e.error === 'not-allowed' ? 'Libere o microfone para este site.' : 'Não entendi. Tente de novo ou digite.'; };
    rec.onend = () => { b.classList.remove('gravando'); rec = null; if ($('#texto').value.trim()) { aviso.hidden = true; buscarAgora(); } };
    rec.start();
  });
}

function ligar() {
  document.querySelectorAll('input[name=tabela]').forEach((r) => (r.checked = r.value === estado.tabela));
  $('#tabela').addEventListener('change', (e) => { estado.tabela = e.target.value; salvar(); mostrarFonte(); desenharOrcamento();
    if (plano && !$('#plano').hidden) { sugestao = sugerir(tab().servicos, plano.texto); replanejar(); desenharPlano(); desenharBusca(); } else if (sugestao) buscarAgora(false);
    avisar('Preços trocados para: ' + tab().titulo.split(' - ').slice(-2).join(' - ')); });
  $('#buscar').addEventListener('click', () => buscarAgora());
  $('#texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); buscarAgora(); } });
  document.querySelectorAll('.ex').forEach((b) => b.addEventListener('click', () => { $('#texto').value = b.dataset.texto || b.textContent; buscarAgora(); }));
  $('#pacotes').addEventListener('change', (e) => {
    if (e.target.type === 'checkbox') { e.target.closest('.etapa').classList.toggle('desmarcada', !e.target.checked); rotuloAdicionar(); return; }
    const sel = e.target.closest('select'); if (!sel) return;
    const et = sugestao.pacotes[sel.dataset.p].etapas[sel.dataset.e];
    et.escolhido = et.opcoes.find((o) => o.c === sel.value);
    sel.parentElement.querySelector('.escolhido').innerHTML = servicoHtml(et.escolhido);
  });
  // Plano: aprovar/negar, trocar o serviço, mudar quantidade e medidas.
  $('#plano').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sim],[data-nao]'); if (!b) return;
    const id = b.dataset.sim ?? b.dataset.nao, s = subPorId(id); if (!s) return;
    s.aprovado = b.dataset.sim !== undefined;
    const el = b.closest('.sub'); el.classList.toggle('sim', s.aprovado); el.classList.toggle('nao', !s.aprovado);
    el.querySelector('[data-sim]').setAttribute('aria-pressed', String(s.aprovado)); el.querySelector('[data-nao]').setAttribute('aria-pressed', String(!s.aprovado));
    recalcular(plano); atualizarQtdsPlano();
  });
  $('#plano').addEventListener('change', (e) => {
    const sel = e.target.closest('[data-troca]');
    if (sel) { const s = subPorId(sel.dataset.troca); s.escolhido = s.opcoes.find((o) => o.c === sel.value) || s.escolhido; recalcular(plano); desenharPlano(); $(`[data-troca="${sel.dataset.troca}"]`)?.focus(); return; }
    if (e.target.dataset.med !== undefined) { if (replanejar()) atualizarQtdsPlano(); }
  });
  $('#plano').addEventListener('input', (e) => {
    const id = e.target.dataset.sq; if (id === undefined) return;
    const s = subPorId(id); if (!s) return;
    s.q = Math.max(0, Number(e.target.value) || 0); s.mexido = true;
    recalcular(plano); atualizarQtdsPlano();
  });
  $('#adicionar').addEventListener('click', () => {
    let n = 0; somados = 0;
    if (plano && !$('#plano').hidden) {
      for (const a of aprovadosDoPlano()) if (adicionar(a.c, a.q, a.g)) n++;
    } else {
      const q = Number($('#qtd').value);
      document.querySelectorAll('#pacotes input[type=checkbox]:checked').forEach((c) => {
        const et = sugestao.pacotes[c.dataset.p].etapas[c.dataset.e];
        if (adicionar(et.escolhido.c, q * et.fator)) n++;
      });
    }
    if (n) { salvar(); desenharOrcamento(); avisar(`${n} ${n === 1 ? 'subitem adicionado' : 'subitens adicionados'} ao orçamento.${somados ? ` ${somados} já ${somados === 1 ? 'estava' : 'estavam'} lá: quantidade somada.` : ''}`); rolar($('#passo3')); }
  });
  $('#lista-busca').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    const q = plano && !$('#plano').hidden ? 1 : Number($('#qtd').value);
    if (adicionar(b.dataset.add, q)) { salvar(); desenharOrcamento(); avisar('Adicionado ao orçamento. Confira a quantidade.'); }
  });
  // Digitando a quantidade no orçamento: atualiza o cartão no lugar (campo e botões não são trocados, o teclado não fecha
  // e o próximo toque em + / − / lixeira não se perde); totais, impressão e materiais logo em seguida.
  $('#itens').addEventListener('input', (e) => {
    const k = e.target.dataset.q; if (k === undefined) return;
    const it = itensAtuais().find((x) => x.k === k), alvo = estado.itens.find((x) => chave(x) === k); if (!it || !alvo) return;
    alvo.q = Math.max(0, Number(e.target.value) || 0); it.q = alvo.q; salvar();
    const card = cartao(k);
    card.querySelector('.sub-total').textContent = brl(it.s.t * alvo.q);
    card.querySelector('.item-base').textContent = `Material ${brl(it.s.mat * alvo.q)} · Mão de obra ${brl(it.s.mo * alvo.q)}`;
    card.querySelector('.tab-rolar').innerHTML = composicaoHtml(it.s, alvo.q);
    clearTimeout(ligar.t); ligar.t = setTimeout(() => desenharDerivados(), 250);
  });
  $('#itens').addEventListener('click', (e) => {
    const passo = e.target.closest('[data-menos],[data-mais]');
    if (passo) {
      const mais = passo.dataset.mais !== undefined, k = mais ? passo.dataset.mais : passo.dataset.menos, alvo = estado.itens.find((x) => chave(x) === k);
      if (!alvo) return;
      alvo.q = arred(Math.max(0, alvo.q + (mais ? 1 : -1))); salvar(); desenharOrcamento();
      cartao(k)?.querySelector(mais ? '[data-mais]' : '[data-menos]')?.focus();
      return;
    }
    const b = e.target.closest('[data-rm]'); if (!b) return;
    // Toque duplo: o segundo toque cairia na lixeira do item de baixo. Ignora por um instante depois de tirar.
    if (Date.now() - (ligar.rm || 0) < 400) return;
    ligar.rm = Date.now();
    const k = b.dataset.rm, pos = [...document.querySelectorAll('#itens [data-rm]')].indexOf(b);
    mudarComDesfazer('Subitem tirado do orçamento.', () => { estado.itens = estado.itens.filter((x) => chave(x) !== k); });
    const lixos = document.querySelectorAll('#itens [data-rm]');
    (lixos[Math.min(pos, lixos.length - 1)] || $('#titulo-orcamento')).focus();
  });
  $('#bdi').addEventListener('input', (e) => { estado.bdi = Math.min(100, Math.max(0, Number(e.target.value) || 0)); salvar(); clearTimeout(ligar.b); ligar.b = setTimeout(() => desenharDerivados(), 250); });
  $('#bdi').addEventListener('change', () => ($('#bdi').value = estado.bdi));
  $('#materiais').addEventListener('click', (e) => { const l = $('#lista-materiais'); l.hidden = !l.hidden; e.currentTarget.setAttribute('aria-expanded', String(!l.hidden)); if (!l.hidden) { desenharMateriais(); rolar(l, 'nearest'); } });
  $('#copiar').addEventListener('click', async () => { desenharDerivados(); try { await navigator.clipboard.writeText(textoOrcamento()); avisar('Orçamento copiado.'); } catch { avisar('Não deu para copiar neste navegador.'); } });
  $('#csv').addEventListener('click', csv);
  $('#imprimir').addEventListener('click', () => { desenharDerivados(); window.print(); });
  addEventListener('beforeprint', () => desenharDerivados());
  $('#limpar').addEventListener('click', () => {
    if (!estado.itens.length) { avisar('O orçamento já está vazio.'); return; }
    if (!confirm('Apagar o orçamento deste aparelho?')) return;
    mudarComDesfazer('Orçamento apagado.', () => { estado.itens = []; });
    $('#titulo-orcamento').focus();
  });
  $('#barra-ver').addEventListener('click', () => rolar($('#passo3')));
  // Com o teclado aberto (campo em foco), a barra some para não cobrir o campo.
  document.addEventListener('focusin', (e) => { if (e.target.matches('input[type=number], textarea')) document.body.classList.add('digitando'); });
  document.addEventListener('focusout', () => document.body.classList.remove('digitando'));
  prepararMic();
}

function mostrarFonte() {
  $('#fonte').textContent = `Fonte: ${dados.fonte}. ${tab().titulo}, data base ${tab().dataBase}. ${tab().servicos.length} serviços.`;
  $('#versao').textContent = `Versão ${VERSAO}.`;
}

(async () => {
  try {
    dados = await (await fetch('dados/goinfra.json')).json();
  } catch { $('#vazio').textContent = 'Não consegui carregar a tabela. Recarregue a página.'; return; }
  if (!dados.tabelas[estado.tabela]) estado.tabela = 'sem';
  ligar(); mostrarFonte(); desenharOrcamento();
})();
