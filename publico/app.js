import { sugerir, totais, insumos, arred } from './motor.js';

const $ = (s) => document.querySelector(s);
const brl = (v) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const nfmt = (v, d = 2) => (v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CHAVE = 'orcamento-goinfra-v1';

let dados = null, sugestao = null;
// Estado salvo neste aparelho. Lido com cuidado: dado corrompido ou navegador que bloqueia o armazenamento não pode travar a tela.
function carregar() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(CHAVE) || '{}') || {}; } catch { s = {}; }
  const bdi = Number(s.bdi);
  return {
    tabela: s.tabela === 'com' ? 'com' : 'sem',
    bdi: Number.isFinite(bdi) ? Math.min(100, Math.max(0, bdi)) : 0,
    itens: (Array.isArray(s.itens) ? s.itens : []).filter((i) => i && typeof i.c === 'string' && Number.isFinite(Number(i.q)))
      .map((i) => ({ c: i.c, q: Math.max(0, Number(i.q)) })),
  };
}
const estado = carregar();
const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* sem armazenamento: segue só na memória */ } };
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
const rolar = (el, block = 'start') => el.scrollIntoView({ behavior: calmo.matches ? 'auto' : 'smooth', block });
const tab = () => dados.tabelas[estado.tabela];
const porCodigo = () => new Map(tab().servicos.map((s) => [s.c, s]));
const VERSAO = '0.2.0';
const ICO_LIXO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6h17"/><path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6"/><path d="M5.5 6l1 13.5A1.5 1.5 0 0 0 8 21h8a1.5 1.5 0 0 0 1.5-1.5L18.5 6"/><path d="M10 10.5v6"/><path d="M14 10.5v6"/></svg>';
// Aviso curto no rodapé da tela; com "desfazer", mostra o botão e chama a função se a pessoa tocar.
// A caixa fica sempre na página (só some com a classe) para o leitor de tela anunciar cada aviso.
let desfazerDe = null; // foto do orçamento antes de uma sequência de "tirar"/"limpar"; some quando o aviso some
const esconderAviso = () => { $('#aviso').classList.remove('mostra'); desfazerDe = null; };
const avisar = (t, desfazer = null) => {
  const a = $('#aviso'), b = $('#desfazer');
  $('#aviso-txt').textContent = t; a.classList.add('mostra');
  b.hidden = !desfazer; b.onclick = desfazer ? () => { desfazer(); esconderAviso(); } : null;
  clearTimeout(avisar.t); avisar.t = setTimeout(esconderAviso, desfazer ? 8000 : 2600);
};
// Tirar/limpar com desfazer: vários "tirar" seguidos voltam todos de uma vez.
function mudarComDesfazer(texto, mudar) {
  const antes = desfazerDe || estado.itens.map((x) => ({ ...x }));
  mudar(); salvar(); desenharOrcamento();
  desfazerDe = antes;
  avisar(texto, () => { estado.itens = antes; salvar(); desenharOrcamento(); });
}

// Itens guardam só código + quantidade; preço e composição sempre vêm da tabela escolhida.
function itensAtuais() {
  const m = porCodigo();
  return estado.itens.map((it) => ({ ...it, s: m.get(it.c) })).filter((it) => it.s);
}

function servicoHtml(s) {
  return `<div class="servico"><span class="linha1"><span class="tag dado">Planilha GOINFRA</span><span class="cod">${esc(s.c)}</span></span>` +
    `<span class="desc">${esc(s.d)}</span>` +
    `<span class="meta">${esc(s.g)} · unidade ${esc(s.u)} · <span class="preco">${brl(s.t)}/${esc(s.u)}</span></span></div>`;
}

function mostrarSugestao(irPara = true) {
  const p2 = $('#passo2'); p2.hidden = false;
  const q = sugestao.quantidade;
  $('#qtd').value = q ? q.valor : '';
  $('#qtd-lido').textContent = q ? `lido do texto: "${q.lido}"${q.unidade ? '' : ' (sem unidade)'}` : 'Não achei a quantidade no texto: digite aqui.';
  $('#pacotes').innerHTML = sugestao.pacotes.map((p, pi) => `
    <div class="pacote"><h3>${esc(p.nome)} <span class="tag sug">Sugestão</span></h3>
    ${p.etapas.map((e, ei) => `
      <div class="etapa">
        <label class="marcar"><input type="checkbox" checked data-p="${pi}" data-e="${ei}" aria-label="Usar ${esc(e.nome)}"></label>
        <div><div class="nome">${esc(e.nome)} ${e.fator !== 1 ? `<span class="fator">quantidade × ${e.fator}</span>` : ''}</div>
          <div class="escolhido">${servicoHtml(e.escolhido)}</div>
          ${e.opcoes.length > 1 ? `<select data-p="${pi}" data-e="${ei}" aria-label="Trocar o item da etapa ${esc(e.nome)}">${e.opcoes.map((o) =>
            `<option value="${esc(o.c)}" ${o.c === e.escolhido.c ? 'selected' : ''}>${esc(o.c)} · ${esc(o.d.slice(0, 70))} · ${brl(o.t)}/${esc(o.u)}</option>`).join('')}</select>` : ''}
        </div>
      </div>`).join('')}
    </div>`).join('') || '<p class="dica">Nenhum pacote pronto para esse serviço. Escolha na lista abaixo.</p>';
  $('#lista-busca').innerHTML = sugestao.busca.map((s) => `<li><div>${servicoHtml(s)}</div><button type="button" class="btn2" data-add="${esc(s.c)}" aria-label="Adicionar ${esc(s.c)}">+ Adicionar</button></li>`).join('')
    || '<li class="dica">Nada encontrado. Tente outras palavras (ex.: alvenaria, reboco, piso, pintura).</li>';
  $('#outros').open = !sugestao.pacotes.length;
  $('#adicionar').hidden = !sugestao.pacotes.length;
  rotuloAdicionar();
  if (irPara) rolar(p2);
}

function rotuloAdicionar() {
  const n = document.querySelectorAll('#pacotes input[type=checkbox]:checked').length;
  $('#adicionar').textContent = n ? `Adicionar ${n} ${n === 1 ? 'serviço' : 'serviços'} ao orçamento` : 'Marque ao menos um serviço';
  $('#adicionar').disabled = !n;
}

function adicionar(c, q) {
  if (!(q > 0)) { avisar('Digite a quantidade primeiro.'); $('#qtd').focus(); return false; }
  const ex = estado.itens.find((i) => i.c === c);
  if (ex) ex.q = arred(ex.q + q); else estado.itens.push({ c, q: arred(q) });
  return true;
}

// Tabela da composição oficial de um item (também redesenhada sozinha quando a quantidade muda).
const composicaoHtml = (it) => `<table><tr><th>Insumo</th><th class="n">Consumo/${esc(it.s.u)}</th><th class="n">Total p/ ${nfmt(it.q)} ${esc(it.s.u)}</th><th class="n">Valor</th></tr>
  ${(it.s.ins || []).map((x) => `<tr><td>${x.k === 'MO' ? 'MO · ' : 'MAT · '}${esc(x.c)} ${esc(x.d)}</td><td class="n">${nfmt(x.q, 4)} ${esc(x.u)}</td><td class="n">${nfmt(x.q * it.q, 2)} ${esc(x.u)}</td><td class="n">${brl(x.t * it.q)}</td></tr>`).join('')}
  </table>`;
const cartao = (c) => [...document.querySelectorAll('#itens .item')].find((el) => el.dataset.c === c);

function desenharOrcamento() {
  const its = itensAtuais();
  const abertos = new Set([...document.querySelectorAll('#itens .item details[open]')].map((d) => d.closest('.item').dataset.c));
  $('#vazio').hidden = its.length > 0;
  $('#contagem').textContent = its.length ? `· ${its.length} ${its.length === 1 ? 'item' : 'itens'}` : '';
  $('#itens').innerHTML = its.map((it) => { const c = esc(it.s.c); return `
    <div class="item" data-c="${c}">
      <div class="item-topo">${servicoHtml(it.s)}<button type="button" class="tirar" data-rm="${c}" aria-label="Tirar ${c} do orçamento" title="Tirar do orçamento">${ICO_LIXO}</button></div>
      <div class="item-ctrl">
        <div class="passo-qtd" role="group" aria-label="Quantidade de ${c}">
          <button type="button" data-menos="${c}" aria-label="Diminuir 1 em ${c}">−</button>
          <input type="number" min="0" step="0.01" inputmode="decimal" value="${arred(it.q)}" data-q="${c}" aria-label="Quantidade de ${c} (${esc(it.s.u)})">
          <span class="un">${esc(it.s.u)}</span>
          <button type="button" data-mais="${c}" aria-label="Aumentar 1 em ${c}">+</button>
        </div>
        <span class="sub-total">${brl(it.s.t * it.q)}</span>
      </div>
      <div class="item-base">Material ${brl(it.s.mat * it.q)} · Mão de obra ${brl(it.s.mo * it.q)}</div>
      <details${abertos.has(it.s.c) ? ' open' : ''}><summary>Ver composição oficial (${(it.s.ins || []).length} insumos)</summary>
        <div class="tab-rolar">${composicaoHtml(it)}</div></details>
    </div>`; }).join('');
  desenharDerivados(its);
}

// Tudo o que depende das quantidades, menos os cartões: totais, barra, impressão e materiais.
function desenharDerivados(its = itensAtuais()) {
  if (!$('#lista-materiais').hidden) desenharMateriais();
  desenharImpressao(its);
  desenharTotais(its);
}

// Totais, BDI e a barra do total (celular). Separado para atualizar sem redesenhar os cartões enquanto a pessoa digita.
function desenharTotais(its = itensAtuais()) {
  const t = totais(its, estado.bdi);
  $('#totais').innerHTML = `<dt>Material</dt><dd>${brl(t.mat)}</dd><dt>Mão de obra</dt><dd>${brl(t.mo)}</dd>` +
    `<dt>Custo direto</dt><dd>${brl(t.direto)}</dd><dt>BDI (${nfmt(estado.bdi)}%)</dt><dd>${brl(t.bdi)}</dd>` +
    `<dt class="total">Total</dt><dd class="total">${brl(t.total)}</dd>`;
  if (document.activeElement !== $('#bdi')) $('#bdi').value = estado.bdi;
  // Barra do total no celular: só com itens no orçamento.
  $('#barra').hidden = !its.length;
  document.body.classList.toggle('com-barra', its.length > 0);
  $('#barra-total').textContent = brl(t.total);
  $('#barra-rot').textContent = `Total · ${its.length} ${its.length === 1 ? 'item' : 'itens'}${estado.bdi ? ` · BDI ${nfmt(estado.bdi)}%` : ''}`;
}

// Para imprimir/PDF: uma tabela limpa no lugar dos cartões.
function desenharImpressao(its) {
  $('#imprimir-info').textContent = `${tab().titulo} · data base ${tab().dataBase} · emitido em ${new Date().toLocaleDateString('pt-BR')} · versão prévia: confira cada item`;
  $('#tabela-impressao').innerHTML = its.length ? `<tr><th>Código</th><th>Serviço</th><th>Un.</th><th class="n">Qtd.</th><th class="n">Material</th><th class="n">Mão de obra</th><th class="n">Unitário</th><th class="n">Subtotal</th></tr>` +
    its.map((it) => `<tr><td>${esc(it.s.c)}</td><td>${esc(it.s.d)}</td><td>${esc(it.s.u)}</td><td class="n">${nfmt(it.q)}</td><td class="n">${brl(it.s.mat * it.q)}</td><td class="n">${brl(it.s.mo * it.q)}</td><td class="n">${brl(it.s.t)}</td><td class="n">${brl(it.s.t * it.q)}</td></tr>`).join('') : '';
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
  for (const it of its) l.push(`${it.s.c} ${it.s.d}`, `   ${nfmt(it.q)} ${it.s.u} x ${brl(it.s.t)} = ${brl(it.s.t * it.q)}`);
  l.push('', `Material: ${brl(t.mat)}`, `Mão de obra: ${brl(t.mo)}`, `Custo direto: ${brl(t.direto)}`, `BDI ${nfmt(estado.bdi)}%: ${brl(t.bdi)}`, `TOTAL: ${brl(t.total)}`,
    '', `Fonte: GOINFRA, ${tab().titulo}, data base ${tab().dataBase}.`);
  return l.join('\n');
}

function csv() {
  const its = itensAtuais(), q = (v) => `"${String(v).replace(/"/g, '""')}"`, n = (v) => String(arred(v)).replace('.', ',');
  const l = [['Código', 'Serviço', 'Unidade', 'Quantidade', 'Preço material', 'Preço mão de obra', 'Preço unitário', 'Subtotal'].map(q).join(';')];
  for (const it of its) l.push([it.s.c, it.s.d, it.s.u, n(it.q), n(it.s.mat), n(it.s.mo), n(it.s.t), n(it.s.t * it.q)].map(q).join(';'));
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
  mostrarSugestao(irPara);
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
  $('#tabela').addEventListener('change', (e) => { estado.tabela = e.target.value; salvar(); mostrarFonte(); desenharOrcamento(); if (sugestao) buscarAgora(false); avisar('Preços trocados para: ' + tab().titulo.split(' - ').slice(-2).join(' - ')); });
  $('#buscar').addEventListener('click', () => buscarAgora());
  $('#texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); buscarAgora(); } });
  document.querySelectorAll('.ex').forEach((b) => b.addEventListener('click', () => { $('#texto').value = b.textContent; buscarAgora(); }));
  $('#pacotes').addEventListener('change', (e) => {
    if (e.target.type === 'checkbox') { e.target.closest('.etapa').classList.toggle('desmarcada', !e.target.checked); rotuloAdicionar(); return; }
    const sel = e.target.closest('select'); if (!sel) return;
    const et = sugestao.pacotes[sel.dataset.p].etapas[sel.dataset.e];
    et.escolhido = et.opcoes.find((o) => o.c === sel.value);
    sel.parentElement.querySelector('.escolhido').innerHTML = servicoHtml(et.escolhido);
  });
  $('#adicionar').addEventListener('click', () => {
    const q = Number($('#qtd').value); let n = 0;
    document.querySelectorAll('#pacotes input[type=checkbox]:checked').forEach((c) => {
      const et = sugestao.pacotes[c.dataset.p].etapas[c.dataset.e];
      if (adicionar(et.escolhido.c, q * et.fator)) n++;
    });
    if (n) { salvar(); desenharOrcamento(); avisar(`${n} ${n === 1 ? 'serviço adicionado' : 'serviços adicionados'} ao orçamento.`); rolar($('#passo3')); }
  });
  $('#lista-busca').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    if (adicionar(b.dataset.add, Number($('#qtd').value))) { salvar(); desenharOrcamento(); avisar('Adicionado ao orçamento.'); }
  });
  // Digitando a quantidade: atualiza o cartão no lugar (o campo e os botões não são trocados, então o teclado não fecha
  // e o próximo toque em + / − / lixeira não se perde); totais, impressão e materiais logo em seguida.
  $('#itens').addEventListener('input', (e) => {
    const c = e.target.dataset.q; if (c === undefined) return;
    const it = itensAtuais().find((x) => x.c === c), alvo = estado.itens.find((x) => x.c === c); if (!it || !alvo) return;
    alvo.q = Math.max(0, Number(e.target.value) || 0); it.q = alvo.q; salvar();
    const card = cartao(c);
    card.querySelector('.sub-total').textContent = brl(it.s.t * alvo.q);
    card.querySelector('.item-base').textContent = `Material ${brl(it.s.mat * alvo.q)} · Mão de obra ${brl(it.s.mo * alvo.q)}`;
    card.querySelector('.tab-rolar').innerHTML = composicaoHtml(it);
    clearTimeout(ligar.t); ligar.t = setTimeout(() => desenharDerivados(), 250);
  });
  $('#itens').addEventListener('click', (e) => {
    const passo = e.target.closest('[data-menos],[data-mais]');
    if (passo) {
      const mais = passo.dataset.mais !== undefined, c = mais ? passo.dataset.mais : passo.dataset.menos, alvo = estado.itens.find((x) => x.c === c);
      if (!alvo) return;
      alvo.q = arred(Math.max(0, alvo.q + (mais ? 1 : -1))); salvar(); desenharOrcamento();
      cartao(c)?.querySelector(mais ? '[data-mais]' : '[data-menos]')?.focus();
      return;
    }
    const b = e.target.closest('[data-rm]'); if (!b) return;
    // Toque duplo: o segundo toque cairia na lixeira do item de baixo. Ignora por um instante depois de tirar.
    if (Date.now() - (ligar.rm || 0) < 400) return;
    ligar.rm = Date.now();
    const c = b.dataset.rm, pos = estado.itens.findIndex((x) => x.c === c);
    mudarComDesfazer('Serviço tirado do orçamento.', () => { estado.itens = estado.itens.filter((x) => x.c !== c); });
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
