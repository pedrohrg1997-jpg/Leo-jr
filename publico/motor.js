// Motor do orçamento: lê a quantidade do texto, busca serviços na tabela GOINFRA e monta sugestões.
// Tudo aqui é SUGESTÃO do sistema; preços, unidades e composições vêm só da planilha oficial (dados/goinfra.json).
// Funciona no navegador e no Node (testes).

export const normalizar = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/m²/g, 'm2').replace(/m³/g, 'm3').replace(/[^a-z0-9.,/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

const UNIDADES = [
  [/^(m2|metros? quadrados?|mts? quadrados?)$/, 'm2'],
  [/^(m3|metros? cubicos?)$/, 'm3'],
  [/^(m|ml|metros?|metros? lineares?|mts?)$/, 'm'],
  [/^(un|und|unid|unidades?|pecas?|pontos?)$/, 'un'],
  [/^(kg|quilos?)$/, 'kg'],
];
const num = (s) => Number(String(s).replace(',', '.'));

// "parede de 5m2" -> {valor:5, unidade:'m2'}; "3 x 2,5 m" -> {valor:7.5, unidade:'m2'}.
export function lerQuantidade(texto) {
  const t = normalizar(texto);
  let m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:x|por)\s*(\d+(?:[.,]\d+)?)\s*(m|metros?)?\b/);
  if (m) return { valor: +(num(m[1]) * num(m[2])).toFixed(2), unidade: 'm2', lido: m[0] };
  const re = /(\d+(?:[.,]\d+)?)\s*(m2|m3|metros? quadrados?|metros? cubicos?|metros? lineares?|mts? quadrados?|metros?|mts?|ml|m|un|und|unid|unidades?|pecas?|pontos?|kg|quilos?)\b/g;
  while ((m = re.exec(t))) {
    const u = UNIDADES.find(([r]) => r.test(m[2]));
    if (u) return { valor: num(m[1]), unidade: u[1], lido: m[0] };
  }
  m = t.match(/\b(\d+(?:[.,]\d+)?)\b/);
  if (m) return { valor: num(m[1]), unidade: null, lido: m[0] };
  return null;
}

const PARADAS = new Set('preciso precisa quero queria vou vai fazer construir construcao colocar executar instalar levantar subir de da do das dos uma um umas uns com para pra a o as os e em na no nas nos ao aos por que tem ter esse essa este esta isso aqui la obra servico servicos novo nova cada mais tambem sobre m m2 m3 un kg metro metros quadrados quadrado cubicos linear lineares x'.split(' '));

// Palavras do dia a dia -> termos da tabela.
const SINONIMOS = {
  parede: ['alvenaria'], paredes: ['alvenaria'], muro: ['alvenaria'], mureta: ['alvenaria'],
  tijolo: ['tijolo'], bloco: ['bloco'], reboco: ['reboco'], rebocar: ['reboco'], massa: ['reboco', 'emboco'],
  chapisco: ['chapisco'], emboco: ['emboco'], pintura: ['pintura'], pintar: ['pintura'], tinta: ['pintura'],
  chao: ['piso'], piso: ['piso'], ceramica: ['ceramica'], porcelanato: ['porcelanato'], azulejo: ['revestimento', 'ceramica'],
  telhado: ['cobertura', 'telha'], telha: ['telha'], forro: ['forro'], laje: ['laje'], concreto: ['concreto'],
  contrapiso: ['contrapiso', 'regularizacao'], fundacao: ['fundacao', 'sapata', 'baldrame'], baldrame: ['baldrame'],
  demolir: ['demolicao'], derrubar: ['demolicao'], quebrar: ['demolicao'], tirar: ['remocao'], remover: ['remocao'],
  porta: ['porta'], janela: ['janela'], tomada: ['tomada'], interruptor: ['interruptor'], lampada: ['luminaria'],
  calcada: ['passeio', 'calcada'], escavar: ['escavacao'], cavar: ['escavacao'], aterro: ['aterro'],
};

export function termos(texto) {
  const out = [];
  for (const p of normalizar(texto).split(' ')) {
    if (!p || PARADAS.has(p) || /^\d/.test(p) || p.length < 3) continue;
    const sing = p.length > 4 && p.endsWith('s') ? p.slice(0, -1) : p;
    out.push(...(SINONIMOS[p] || SINONIMOS[sing] || [sing]));
  }
  return [...new Set(out)];
}

const quebrando = /\b(demolicao|remocao|retirada|demolir|remover|tirar|derrubar|quebrar)\b/;

// Pontua cada serviço pelos termos encontrados na descrição (e no grupo). Unidade igual à pedida pesa a favor.
export function buscar(servicos, texto, { n = 12, unidade = null, exigir = [] } = {}) {
  const ts = termos(texto); if (!ts.length) return [];
  const quer = quebrando.test(normalizar(texto)) || ts.includes('demolicao') || ts.includes('remocao');
  const res = [];
  for (const s of servicos) {
    const d = s._n || (s._n = normalizar(s.d)), g = s._g || (s._g = normalizar(s.g));
    if (exigir.length && !exigir.every((e) => d.includes(e))) continue;
    let p = 0, achou = 0;
    for (const t of ts) {
      if (new RegExp(`\\b${t}`).test(d)) { p += 3; achou++; } else if (g.includes(t)) { p += 1; achou++; }
    }
    if (!achou) continue;
    if (unidade && s.u.toLowerCase() === unidade) p += 2;
    if (!quer && quebrando.test(d)) p -= 6;
    p -= d.length / 200;
    res.push({ s, p });
  }
  return res.sort((a, b) => b.p - a.p).slice(0, n).map((r) => r.s);
}

// Pacotes: um serviço do dia a dia vira as etapas da tabela que costumam ir juntas. É sugestão: a pessoa confere e troca.
export const PACOTES = [
  { nome: 'Parede de alvenaria', gatilhos: ['alvenaria'], unidade: 'm2', soConstruindo: true, etapas: [
    { nome: 'Levantar a parede', busca: 'alvenaria tijolo ceramico furado', exigir: ['alvenaria'], fator: 1 },
    { nome: 'Chapisco (2 lados)', busca: 'chapisco cimento areia', exigir: ['chapisco'], fator: 2 },
    { nome: 'Reboco (2 lados)', busca: 'reboco paulista massa unica', exigir: ['reboco'], fator: 2 },
  ] },
  { nome: 'Reboco de parede', gatilhos: ['reboco', 'emboco'], unidade: 'm2', etapas: [
    { nome: 'Chapisco', busca: 'chapisco cimento areia', exigir: ['chapisco'], fator: 1 },
    { nome: 'Reboco', busca: 'reboco paulista massa unica', exigir: ['reboco'], fator: 1 },
  ] },
  { nome: 'Pintura de parede', gatilhos: ['pintura'], unidade: 'm2', etapas: [
    { nome: 'Selador', busca: 'selador acrilico', exigir: ['selador'], fator: 1 },
    { nome: 'Pintura látex (2 demãos)', busca: 'pintura latex acrilica duas demaos', exigir: ['pintura'], fator: 1 },
  ] },
  { nome: 'Piso cerâmico', gatilhos: ['piso', 'porcelanato'], unidade: 'm2', etapas: [
    { nome: 'Piso cerâmico (já com contrapiso)', busca: 'piso ceramica pei contra piso argamassa', exigir: ['piso', 'contra'], fator: 1 },
  ] },
  { nome: 'Telhado', gatilhos: ['cobertura', 'telha'], unidade: 'm2', etapas: [
    { nome: 'Estrutura do telhado', busca: 'estrutura madeira telhado telha ceramica', exigir: ['estrutura'], fator: 1 },
    { nome: 'Telhas', busca: 'cobertura telha colonial', exigir: ['cobertura', 'telha'], fator: 1 },
  ] },
  { nome: 'Revestimento de parede (azulejo)', gatilhos: ['revestimento'], unidade: 'm2', etapas: [
    { nome: 'Chapisco', busca: 'chapisco cimento areia', exigir: ['chapisco'], fator: 1 },
    { nome: 'Emboço', busca: 'emboco argamassa', exigir: ['emboco'], fator: 1 },
    { nome: 'Azulejo / cerâmica', busca: 'revestimento ceramica', exigir: ['revestimento', 'ceramica'], fator: 1 },
  ] },
];

// Monta a sugestão: pacotes reconhecidos (com a melhor opção de cada etapa e alternativas) e a busca livre.
export function sugerir(servicos, texto) {
  const qtd = lerQuantidade(texto), ts = termos(texto);
  const pacotes = [], tn = normalizar(texto);
  const construir = /\b(construir|construcao|levantar|erguer|fazer|subir|nova|novo|executar)\b/.test(tn);
  const outraAcao = ts.some((t) => ['pintura', 'reboco', 'emboco', 'revestimento', 'demolicao', 'remocao', 'chapisco'].includes(t));
  if (ts.includes('demolicao') || ts.includes('remocao')) return { quantidade: qtd, termos: ts, pacotes, busca: buscar(servicos, texto, { n: 12, unidade: qtd?.unidade }) };
  for (const pk of PACOTES) {
    if (!pk.gatilhos.some((g) => ts.includes(g))) continue;
    if (pk.soConstruindo && outraAcao && !construir) continue;
    if (pacotes.some((p) => p.etapas.some((e) => pk.etapas.some((x) => x.nome === e.nome)))) continue;
    const etapas = pk.etapas.map((e) => {
      const opcoes = buscar(servicos, e.busca, { n: 8, unidade: pk.unidade, exigir: e.exigir });
      return { ...e, opcoes, escolhido: opcoes[0] || null };
    }).filter((e) => e.escolhido);
    if (etapas.length) pacotes.push({ nome: pk.nome, unidade: pk.unidade, etapas });
  }
  // Em "parede", o reboco já vem no pacote de parede: não repetir o pacote de reboco.
  const nomes = new Set();
  const unicos = pacotes.filter((p) => { const k = p.etapas.map((e) => e.escolhido.c).join(); if (nomes.has(k)) return false; nomes.add(k); return true; });
  return { quantidade: qtd, termos: ts, pacotes: unicos, busca: buscar(servicos, texto, { n: 12, unidade: qtd?.unidade }) };
}

// Totais de um item (quantidade x preço unitário da tabela) e da lista.
export const arred = (v) => Math.round(v * 100) / 100;
export function totais(itens, bdi = 0) {
  let mat = 0, mo = 0;
  for (const it of itens) { mat += (it.s.mat || 0) * it.q; mo += (it.s.mo || 0) * it.q; }
  const direto = mat + mo, vbdi = direto * (bdi / 100);
  return { mat: arred(mat), mo: arred(mo), direto: arred(direto), bdi: arred(vbdi), total: arred(direto + vbdi) };
}

// Lista de materiais e horas: soma o consumo de cada insumo da composição oficial x quantidade do item.
export function insumos(itens) {
  const m = new Map();
  for (const it of itens) for (const i of it.s.ins || []) {
    const k = i.k + i.c; const a = m.get(k) || { ...i, qt: 0, vt: 0 };
    a.qt += (i.q || 0) * it.q; a.vt += (i.t || 0) * it.q; m.set(k, a);
  }
  return [...m.values()].sort((a, b) => (a.k === b.k ? b.vt - a.vt : a.k === 'MAT' ? -1 : 1));
}
