// Converte as planilhas oficiais da GOINFRA (Custo Referencial de Serviços + Relatório de Composição) em JSON.
const X = require('xlsx');
const ler = (f) => { const b = X.readFile(f); return X.utils.sheet_to_json(b.Sheets[b.SheetNames[0]], { header: 1, raw: true, defval: '' }); };
const T = (v) => String(v).trim(); const N = (v) => (v === '' ? null : Number(v));
function converter(precos, comp) {
  const p = ler(precos), c = ler(comp);
  const titulo = T(p[4][6]);
  const servicos = []; let grupo = '';
  for (const r of p.slice(7)) {
    const cod = T(r[0]), desc = T(r[2]), un = T(r[15]);
    if (!cod || !desc) continue;
    if (!un) { grupo = desc; continue; }
    servicos.push({ c: cod, d: desc, u: un, g: grupo, mat: N(r[17]), mo: N(r[20]), t: N(r[23]) });
  }
  const porCod = new Map(servicos.map((s) => [s.c, s])); let atual = null, secao = '', dataBase = '';
  for (const r of c) {
    const a = T(r[0]);
    let m;
    if ((m = a.match(/^Serviço: (\S+) - /))) { atual = porCod.get(m[1]) || null; if (atual) { atual.ins = []; } secao = ''; continue; }
    if (!dataBase && (m = T(r[16]).match(/Data base: (\S+)/))) dataBase = m[1];
    if (a.startsWith('Código Auxiliar')) { secao = T(r[3]).charAt(1); continue; }
    if (!atual || !secao || /^\(|^Custo|^BDI|^Preço|^Tabela/.test(a) || !a) continue;
    if (secao === 'B') atual.ins.push({ k: 'MO', c: a, d: T(r[3]), u: 'h', q: N(r[14]), v: N(r[8]) , t: N(r[19]) });
    if (secao === 'C') atual.ins.push({ k: 'MAT', c: a, d: T(r[3]), u: T(r[9]), q: N(r[15]), v: N(r[12]), t: N(r[20]) });
  }
  return { titulo, dataBase, servicos };
}
const [, , pC, cC, pS, cS, saida] = process.argv;
const com = converter(pC, cC), sem = converter(pS, cS);
const out = { fonte: 'GOINFRA - Agência Goiana de Infraestrutura e Transportes (goias.gov.br/goinfra), tabelas de Obras Civis', gerado: new Date().toISOString().slice(0, 10), tabelas: { com, sem } };
require('fs').writeFileSync(saida, JSON.stringify(out));
for (const [k, v] of Object.entries(out.tabelas)) console.log(k, v.titulo, v.dataBase, v.servicos.length, 'com composição:', v.servicos.filter((s) => s.ins && s.ins.length).length);
