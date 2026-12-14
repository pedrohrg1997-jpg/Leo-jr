// Plano de reforma: transforma um texto com vários serviços (ex.: "banheiro de 1.5 por 4, trocar o revestimento de piso
// e parede, vaso e lavatório e seus complementares") em ITENS (Piso, Parede, Vaso…) e SUBITENS (serviços da GOINFRA).
// Tudo aqui é SUGESTÃO do sistema: o que foi pedido e o que é necessário já vem aprovado; o que o sistema só acha que
// pode entrar vem como OPÇÃO, para a pessoa aprovar ou negar. Preço, unidade e composição vêm só da planilha oficial.
import { normalizar } from './motor.js';

const num = (s) => Number(String(s).replace(',', '.'));
const arr2 = (v) => Math.round(v * 100) / 100;

// Medidas do ambiente: "1.5 por 4", "1,5 x 4 m", "1,5 metros por 4 metros", "1.5x4x2.6", "altura 2,8", "pé direito de 2.7".
// Ignora medidas de peça ("piso 60x60", "azulejo 30 x 40 cm") e prefere a que vem depois do nome do ambiente.
const AMBIENTE = /\b(banheiro|lavabo|wc|cozinha|quarto|sala|area|lavanderia|varanda|comodo|ambiente|box|garagem|escritorio)\b/;
const PECA = /\b(piso|porcelanato|azulejo|ceramica|pastilha|revestimento|peca|pecas|placa|placas|bloco|tijolo)\s*(?:de\s*)?$/;
export function lerMedidas(texto) {
  const t = normalizar(texto), N = '(\\d+(?:[.,]\\d+)?)', U = '\\s*(?:m|metros?|mts?)?';
  const re = new RegExp(`${N}${U}\\s*(?:x|por)\\s*${N}${U}(?:\\s*(?:x|por)\\s*${N}${U})?(\\s*cm\\b)?`, 'g');
  const achados = [];
  for (const m of t.matchAll(re)) {
    const a = num(m[1]), b = num(m[2]), antes = t.slice(Math.max(0, m.index - 40), m.index);
    if (m[4] || PECA.test(antes) || !(a > 0 && b > 0) || a > 50 || b > 50) continue;
    achados.push({ m, a, b, amb: AMBIENTE.test(antes) });
  }
  if (!achados.length) return null;
  const { m, a, b } = achados.find((x) => x.amb) || achados[0];
  const alt = t.match(new RegExp(`(?:\\baltura|\\bpe direito|\\bpe-direito)\\s*(?:de\\s*)?${N}|\\bate\\s*(?:a altura de\\s*)?${N}\\s*(?:m|metros?)\\b`));
  const h = m[3] ? num(m[3]) : alt ? num(alt[1] ?? alt[2]) : null;
  return { comprimento: Math.max(a, b), largura: Math.min(a, b), altura: h && h > 0.5 && h < 10 ? h : null, lido: m[0].trim() };
}

// Quantas unidades de algo o texto pede ("2 vasos", "dois lavatórios"); sem número, 1.
const EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5 };
function contar(t, raiz) {
  // O número tem de vir colado ao nome ("2 vasos", "dois novos lavatórios"): "1,5 por 4 trocar vaso" não vira 4 vasos.
  const m = t.match(new RegExp(`(?<!(?:por|x)\\s*)\\b(\\d+|um|uma|dois|duas|tres|quatro|cinco)\\s+(?:novos?\\s+|novas?\\s+)?${raiz}`));
  if (!m) return 1;
  return EXTENSO[m[1]] || Math.max(1, Math.min(50, Number(m[1]) || 1));
}

const AREA_MOLHADA = /\b(banheiro|lavabo|wc|cozinha|area de servico|lavanderia|box)\b/;
const TROCA = /\b(trocar|troca|substituir|substituicao|reformar|reforma|refazer|retirar|tirar|arrancar|renovar)\b/;

// Cada FRENTE: quando o texto a pede, os subitens que ela leva. origem: 'pedido' | 'necessario' | 'opcao'.
// qtd: de onde vem a quantidade (areaPiso, areaParede, perimetro, un, fixo…). soTroca: só quando é troca/reforma.
// opcoes: códigos alternativos da planilha (o primeiro é o escolhido). seCodigo: subitem que só vale se outro subitem
// do plano estiver com aquele código escolhido (ex.: assento só para vaso que vem sem assento).
export const FRENTES = [
  { id: 'piso', nome: 'Piso', gatilho: /\b(piso|chao|contrapiso|porcelanato)\b/, subitens: [
    { nome: 'Retirar o piso antigo (com contrapiso)', origem: 'necessario', soTroca: true, qtd: 'areaPiso', opcoes: ['020112', '020111'],
      motivo: 'É troca: o piso antigo sai. O piso novo da GOINFRA já vem com contrapiso, então a retirada inclui o contrapiso.' },
    { nome: 'Impermeabilizar o piso (subindo 30 cm na parede)', origem: 'opcao', soMolhada: true, soTroca: true, qtd: 'impermeabilizacao', opcoes: ['120208', '121001'],
      motivo: 'Com o contrapiso aberto, é a hora de impermeabilizar a área molhada: piso + 30 cm de parede em volta (menos a porta). Se o banheiro tiver rebaixo, troque para a de rebaixo (121001).' },
    { nome: 'Piso cerâmico novo', origem: 'pedido', qtd: 'areaPiso', opcoes: ['220311', '220309'], molhada: '220311',
      motivo: 'Área molhada: a antiderrapante é a indicada. Troque para a comum se preferir.' },
    { nome: 'Soleira na porta', origem: 'opcao', qtd: 'soleira', opcoes: ['220920'],
      motivo: 'Peça de granito no vão da porta (0,80 × 0,15 m). Aprove se a soleira também for trocada.' },
  ] },
  // Parede só quando é REVESTIMENTO: azulejo/pastilha, "piso e parede", ou revestimento/cerâmica perto da palavra parede
  // (pintar, levantar ou rebocar parede não entram aqui).
  { id: 'parede', nome: 'Parede (revestimento)',
    gatilho: /\b(azulejos?|pastilhas?|pisos? e paredes?|paredes? e pisos?|(revestimentos?|ceramicas?|porcelanatos?)(\s+\S+){0,4}\s+paredes?|paredes?(\s+\S+){0,3}\s+(revestimentos?|ceramicas?|porcelanatos?))\b/,
    nao: /\b(pint\w*|levantar|construir|erguer|alvenaria|rebocar|reboco)\s+(?:\w+\s+){0,2}paredes?\b/, subitens: [
    { nome: 'Retirar o azulejo antigo', origem: 'necessario', soTroca: true, qtd: 'areaParede', opcoes: ['020115'],
      motivo: 'É troca: o revestimento antigo sai.' },
    { nome: 'Retirar o emboço solto', origem: 'opcao', soTroca: true, qtd: 'areaParede', opcoes: ['020117'],
      motivo: 'Só se o emboço sair junto com o azulejo ou estiver oco. Se aprovar, aprove também chapisco e emboço novos.' },
    { nome: 'Chapisco', origem: 'opcao', soTroca: true, qtd: 'areaParede', opcoes: ['200101'],
      motivo: 'Só se o emboço sair junto com o azulejo ou estiver solto.' },
    { nome: 'Emboço', origem: 'opcao', soTroca: true, qtd: 'areaParede', opcoes: ['200201'],
      motivo: 'Só se o emboço sair junto com o azulejo ou estiver solto.' },
    { nome: 'Chapisco', origem: 'necessario', soNovo: true, qtd: 'areaParede', opcoes: ['200101'], motivo: 'Base para o revestimento em parede nova.' },
    { nome: 'Emboço', origem: 'necessario', soNovo: true, qtd: 'areaParede', opcoes: ['200201'], motivo: 'Base para o revestimento em parede nova.' },
    { nome: 'Revestimento cerâmico novo', origem: 'pedido', qtd: 'areaParede', opcoes: ['201302', '201002'],
      motivo: 'A composição já traz argamassa colante e rejunte.' },
  ] },
  { id: 'vaso', nome: 'Vaso sanitário', gatilho: /\b(vasos?|bacias?|privadas?)\b/, conta: '(?:vasos?|bacias?|privadas?)', subitens: [
    { nome: 'Retirar o vaso antigo', origem: 'necessario', soTroca: true, qtd: 'un', opcoes: ['020137'], motivo: 'É troca: o vaso antigo sai.' },
    { nome: 'Vaso sanitário novo', origem: 'pedido', qtd: 'un', opcoes: ['080504', '080502'],
      motivo: 'Com caixa acoplada: a composição já traz fixação, anel de vedação e engate.' },
    { nome: 'Assento', origem: 'necessario', qtd: 'un', opcoes: ['080526'], motivo: 'O vaso com caixa acoplada da GOINFRA vem sem o assento.' },
    { nome: 'Anel de vedação', origem: 'necessario', qtd: 'un', opcoes: ['080510'], seCodigo: { item: 'Vaso sanitário novo', c: '080502' },
      motivo: 'O vaso convencional não traz o anel na composição.' },
    { nome: 'Fixação do vaso', origem: 'necessario', qtd: 'un', opcoes: ['080520'], seCodigo: { item: 'Vaso sanitário novo', c: '080502' },
      motivo: 'O vaso convencional não traz a fixação na composição.' },
    { nome: 'Válvula de descarga', origem: 'opcao', qtd: 'un', opcoes: ['080515', '080518'], seCodigo: { item: 'Vaso sanitário novo', c: '080502' },
      motivo: 'Vaso convencional usa válvula (ou caixa) de descarga. Aprove se a antiga não for reaproveitada.' },
    { nome: 'Tubo de ligação (entrada)', origem: 'opcao', qtd: 'un', opcoes: ['080514'], seCodigo: { item: 'Vaso sanitário novo', c: '080502' },
      motivo: 'Liga a válvula de descarga ao vaso. Aprove junto com a válvula nova.' },
    { nome: 'Porta-papel', origem: 'opcao', qtd: 'un', opcoes: ['080532', '080530'], motivo: 'Aprove se for trocar o porta-papel também.' },
  ] },
  { id: 'lavatorio', nome: 'Lavatório', gatilho: /\b(lavatorios?|pias? do (?:banheiro|lavabo)|cubas? do (?:banheiro|lavabo))\b/, conta: '(?:lavatorios?|pias?|cubas?)', subitens: [
    { nome: 'Retirar o lavatório antigo', origem: 'necessario', soTroca: true, qtd: 'un', opcoes: ['020138'], motivo: 'É troca: o lavatório antigo sai.' },
    { nome: 'Retirar os metais antigos', origem: 'necessario', soTroca: true, qtd: 'un3', opcoes: ['020140'],
      motivo: 'Torneira, válvula e sifão antigos (3 peças por lavatório).' },
    { nome: 'Lavatório novo', origem: 'pedido', qtd: 'un', opcoes: ['080541', '080542', '080544', '080543'],
      motivo: 'Médio com coluna. A composição traz só a louça: os complementos vêm abaixo.' },
    { nome: 'Fixação do lavatório', origem: 'necessario', qtd: 'un', opcoes: ['080550'], motivo: 'Não vem na composição do lavatório.' },
    { nome: 'Torneira', origem: 'necessario', qtd: 'un', opcoes: ['080570', '080572'], motivo: 'Não vem na composição do lavatório.' },
    { nome: 'Válvula de escoamento', origem: 'necessario', qtd: 'un', opcoes: ['080580'], motivo: 'Não vem na composição do lavatório.' },
    { nome: 'Sifão', origem: 'necessario', qtd: 'un', opcoes: ['080563', '080561', '080564', '080560'], motivo: 'Não vem na composição do lavatório.' },
    { nome: 'Ligação flexível (engate)', origem: 'necessario', qtd: 'un', opcoes: ['080555', '080556'], motivo: 'Não vem na composição do lavatório.' },
  ] },
  { id: 'geral', nome: 'Complementares', automatico: true, subitens: [
    { nome: 'Ralo sifonado (corpo)', origem: 'opcao', soMolhada: true, soTroca: true, qtd: 'fixo1', opcoes: ['081691', '081690'],
      motivo: 'Com o piso aberto, vale trocar o ralo. Aprove se for trocar (e aprove a grelha e o porta-grelha).' },
    { nome: 'Grelha do ralo', origem: 'opcao', soMolhada: true, soTroca: true, qtd: 'fixo1', opcoes: ['081779', '081770', '081792'],
      motivo: 'O corpo do ralo vem sem grelha.' },
    { nome: 'Porta-grelha', origem: 'opcao', soMolhada: true, soTroca: true, qtd: 'fixo1', opcoes: ['082053', '082070'],
      motivo: 'Peça que segura a grelha no nível do piso novo.' },
    { nome: 'Caçamba para o entulho', origem: 'opcao', soTroca: true, qtd: 'entulho', opcoes: ['030104', '030105'],
      motivo: 'Volume estimado do entulho das retiradas (já com empolamento). As retiradas já incluem levar até a caçamba e a carga.' },
    { nome: 'Pintura do teto', origem: 'opcao', soTroca: true, qtd: 'areaPiso', opcoes: ['261302', '261000', '261307'],
      motivo: 'A reforma costuma sujar o teto. Aprove se for pintar.' },
    { nome: 'Limpeza final', origem: 'opcao', qtd: 'areaPiso', opcoes: ['270501'], motivo: 'Limpeza da obra no fim.' },
  ] },
];

// Lê o texto e devolve o plano com quantidades sugeridas. Retorna null quando o texto é um serviço só (usa os pacotes).
export function planejar(servicos, texto, ajuste = {}) {
  const t = normalizar(texto), porC = new Map(servicos.map((s) => [s.c, s]));
  const frentes = FRENTES.filter((f) => !f.automatico && f.gatilho.test(t) && !(f.nao && f.nao.test(t) && !/\b(azulejos?|pastilhas?)\b/.test(t)));
  const troca = TROCA.test(t), molhada = AREA_MOLHADA.test(t) || /\b(vasos?|lavatorios?|ralos?|chuveiros?)\b/.test(t);
  if (frentes.length < 2 && !(frentes.length && troca && lerMedidas(texto))) return null;

  const lido = lerMedidas(texto);
  const med = {
    comprimento: ajuste.comprimento ?? lido?.comprimento ?? null,
    largura: ajuste.largura ?? lido?.largura ?? null,
    altura: ajuste.altura ?? lido?.altura ?? 2.6,
    vaos: ajuste.vaos ?? 1.68, // uma porta de 0,80 × 2,10 m
  };
  const temMedida = med.comprimento > 0 && med.largura > 0;
  const areaPiso = temMedida ? arr2(med.comprimento * med.largura) : 0;
  const perimetro = temMedida ? arr2(2 * (med.comprimento + med.largura)) : 0;
  const areaParede = temMedida ? arr2(Math.max(0, perimetro * med.altura - med.vaos)) : 0;

  const itens = [], todos = [...frentes, FRENTES.find((f) => f.automatico)];
  for (const f of todos) {
    const un = f.conta ? contar(t, f.conta) : 1, subs = [];
    for (const s of f.subitens) {
      if (s.soTroca && !troca) continue;
      if (s.soNovo && troca) continue;
      if (s.soMolhada && !molhada) continue;
      if (f.automatico && !troca && s.qtd !== 'areaPiso') continue;
      const opcoes = s.opcoes.map((c) => porC.get(c)).filter(Boolean);
      if (!opcoes.length) continue;
      let escolhido = opcoes[0];
      if (s.molhada && !molhada) escolhido = opcoes.find((o) => o.c !== s.molhada) || escolhido;
      subs.push({ ...s, opcoes, escolhido, un });
    }
    if (f.automatico && !subs.length) continue;
    if (subs.length) itens.push({ id: f.id, nome: f.nome, subitens: subs });
  }
  const Q = { areaPiso, areaParede, perimetro, soleira: arr2(0.8 * 0.15), fixo1: 1,
    impermeabilizacao: temMedida ? arr2(areaPiso + Math.max(0, perimetro - 0.8) * 0.3) : 0 };
  for (const it of itens) for (const s of it.subitens) {
    s.q = s.qtd === 'un' ? s.un : s.qtd === 'un3' ? 3 * s.un : Q[s.qtd] ?? 0;
    s.aprovado = s.origem !== 'opcao';
  }
  const plano = { texto, medidas: med, lido, temMedida, areaPiso, areaParede, perimetro, troca, molhada, itens };
  recalcular(plano);
  const naoReconhecido = desconhecidas(t);
  plano.naoReconhecido = naoReconhecido;
  return plano;
}

// Volume do entulho: só das retiradas aprovadas e com o serviço escolhido agora (já com empolamento de 30%).
// Chamar de novo depois de aprovar/negar ou trocar um serviço. Não mexe na quantidade que a pessoa digitou.
const ESPESSURA = { '020112': 0.07, '020111': 0.02, '020115': 0.02, '020117': 0.025 };
export function recalcular(plano) {
  let v = 0;
  for (const it of plano.itens) for (const s of it.subitens) {
    if (!s.aprovado || !valeAgora(plano, s)) continue;
    const e = ESPESSURA[s.escolhido.c];
    if (e) v += s.q * e;
    else if (['020137', '020138'].includes(s.escolhido.c)) v += 0.05 * s.q;
  }
  for (const it of plano.itens) for (const s of it.subitens) if (s.qtd === 'entulho' && !s.mexido) s.q = arr2(Math.max(0.5, v * 1.3));
  return plano;
}

// Diz se um subitem vale com as escolhas atuais (ex.: anel de vedação só aparece se o vaso escolhido for o convencional).
export function valeAgora(plano, s) {
  if (!s.seCodigo) return true;
  for (const it of plano.itens) for (const x of it.subitens) if (x.nome === s.seCodigo.item) return x.escolhido.c === s.seCodigo.c;
  return false;
}

// Palavras do texto que nenhuma frente usou, para avisar a pessoa (ex.: "chuveiro" ainda não tem frente).
const CONHECIDAS = /^(banheiro|lavabo|wc|cozinha|quero|trocar|troca|substituir|reformar|reforma|refazer|revestimento|piso|parede|paredes|vaso|vasos|lavatorio|lavatorios|pisos|azulejos|revestimentos|ceramicas|bacias|privadas|cubas|metro|seus|complementares|complementar|complementos|itens|subitens|goinfra|para|isso|quais|qual|tudo|necessario|necessarios|servico|execucao|desse|deste|esse|este|chao|azulejo|ceramica|ceramico|cuba|bacia|privada|altura|direito|metros?|por|com|sem|das|dos|uma|ate|teto|novo|nova|novos|novas|todo|toda|retirar|tirar|area|molhada)$/;
function desconhecidas(t) {
  const PARADAS = /^(de|da|do|das|dos|e|o|a|os|as|um|uma|em|no|na|nos|nas|que|pra|para|com|por|x|m|m2|ao|aos|se|mais|tambem|ja|eu|me|minha|meu|ele|ela)$/;
  const fora = new Set();
  for (const p of t.split(/[\s;.,]+/)) {
    if (!p || /\d/.test(p) || p.length < 3 || PARADAS.test(p) || CONHECIDAS.test(p)) continue;
    fora.add(p);
  }
  return [...fora];
}
