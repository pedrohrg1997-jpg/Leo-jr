// Conferência de ponta a ponta no navegador (celular e computador). Não faz parte do `npm test` (precisa do Playwright).
// Uso: PORT=4090 node servidor.js &  depois  node ferramentas/conferir-tela.cjs http://127.0.0.1:4090 /pasta/dos/prints
// Se o Playwright não estiver instalado no projeto, aponte com PW=/caminho/node_modules/playwright.
const { chromium, devices } = require(process.env.PW || 'playwright');
const assert = require('node:assert/strict');
const [url, pasta] = process.argv.slice(2);
const brl = (s) => Number(s.replace(/[^\d,]/g, '').replace(',', '.'));

async function rodar(b, nome, opt) {
  const c = await b.newContext({ ...opt, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage(); const erros = [];
  p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  p.on('dialog', (d) => d.accept());
  const foto = (n) => pasta && p.screenshot({ path: `${pasta}/${nome}-${n}.png`, fullPage: true });
  await p.goto(url); await p.waitForSelector('#fonte:not(:empty)');
  assert.ok(await p.isHidden('#barra'), 'barra escondida sem itens');
  await foto('1-inicio');
  // Exemplo -> pacote de parede (3 etapas, etiquetas)
  await p.click('.ex >> nth=0'); await p.waitForSelector('#passo2:not([hidden])');
  assert.equal(await p.inputValue('#qtd'), '5');
  assert.equal(await p.locator('#pacotes .etapa').count(), 3);
  assert.ok(await p.locator('#pacotes .tag.sug').count() >= 1 && await p.locator('#pacotes .tag.dado').count() >= 3);
  assert.match(await p.textContent('#adicionar'), /Adicionar 3 serviços/);
  // Troca de item no seletor
  const sel = p.locator('#pacotes select').first(); const ops = await sel.locator('option').allTextContents();
  const cod2 = ops[1].split(' · ')[0]; await sel.selectOption(cod2);
  assert.match(await p.textContent('#pacotes .escolhido >> nth=0'), new RegExp(cod2));
  await sel.selectOption({ index: 0 });
  // Desmarcar uma etapa muda o botão
  await p.locator('#pacotes input[type=checkbox]').nth(2).uncheck();
  assert.match(await p.textContent('#adicionar'), /Adicionar 2 serviços/);
  await p.locator('#pacotes input[type=checkbox]').nth(2).check();
  await foto('2-sugestao');
  await p.click('#adicionar'); await p.waitForTimeout(300);
  assert.equal(await p.locator('#itens .item').count(), 3);
  // Outros serviços: + Adicionar
  await p.click('#outros summary'); await p.locator('#lista-busca [data-add]').nth(3).click();
  assert.equal(await p.locator('#itens .item').count(), 4);
  // Stepper e digitação (os botões usam o código do item)
  const c0 = await p.locator('#itens .item').first().getAttribute('data-c'), Q = `[data-q="${c0}"]`;
  const q0 = Number(await p.inputValue(Q));
  await p.click(`[data-mais="${c0}"]`); assert.equal(Number(await p.inputValue(Q)), q0 + 1);
  await p.click(`[data-menos="${c0}"]`); assert.equal(Number(await p.inputValue(Q)), q0);
  await p.locator('#itens .item details').first().locator('summary').click();
  await p.fill(Q, '8'); await p.waitForTimeout(400);
  assert.ok(await p.evaluate((c) => document.activeElement?.dataset.q === c, c0), 'campo continua em foco ao digitar');
  assert.match(await p.locator('#itens .item').first().locator('details th').nth(2).textContent(), /p\/ 8 /, 'composição acompanha a quantidade');
  // Impressão em dia sem sair do campo
  assert.match(await p.locator('#tabela-impressao tr').nth(1).locator('td').nth(3).textContent(), /^8$/);
  // Primeiro toque no + logo depois de digitar não se perde; composição aberta continua aberta
  await p.click(`[data-mais="${c0}"]`); assert.equal(Number(await p.inputValue(Q)), 9);
  assert.ok(await p.locator('#itens .item').first().locator('details').evaluate((d) => d.open), 'composição continua aberta');
  await p.fill(Q, '8'); await p.locator(Q).blur();
  // BDI e totais batem
  await p.fill('#bdi', '20'); await p.waitForTimeout(400);
  if (nome !== 'pc') assert.ok(await p.isHidden('#barra'), 'barra some com o teclado aberto');
  await p.locator('#bdi').blur();
  const dd = await p.locator('#totais dd').allTextContents();
  const [mat, mo, dir, bdi, tot] = dd.map(brl);
  assert.ok(Math.abs(mat + mo - dir) < 0.02 && Math.abs(dir * 0.2 - bdi) < 0.02 && Math.abs(dir + bdi - tot) < 0.02, 'totais');
  const somaSub = (await p.locator('.sub-total').allTextContents()).map(brl).reduce((a, v) => a + v, 0);
  assert.ok(Math.abs(somaSub - dir) < 0.05, 'subtotais somam o custo direto');
  if (nome !== 'pc') { assert.ok(await p.isVisible('#barra')); assert.equal(brl(await p.textContent('#barra-total')), tot); }
  else assert.ok(await p.isHidden('#barra'));
  // Materiais
  await p.click('#materiais'); assert.ok(await p.locator('#lista-materiais tr').count() > 5);
  await foto('3-orcamento');
  // Copiar, CSV, impressão
  await p.click('#copiar'); const txt = await p.evaluate(() => navigator.clipboard.readText());
  assert.match(txt, /TOTAL: R\$/);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]);
  assert.equal(dl.suggestedFilename(), 'orcamento-goinfra.csv');
  await p.emulateMedia({ media: 'print' });
  assert.ok(await p.isVisible('#tabela-impressao') && await p.isHidden('#passo1'));
  assert.equal(await p.locator('#tabela-impressao tr').count(), 5);
  if (pasta) await p.pdf?.({ path: `${pasta}/${nome}-orcamento.pdf`, format: 'A4' }).catch(() => {});
  await p.emulateMedia({ media: 'screen' });
  // Troca de tabela mantém itens e muda preços
  await p.check('input[name=tabela][value=com]'); await p.waitForTimeout(300);
  assert.equal(await p.locator('#itens .item').count(), 4);
  assert.notEqual(brl(await p.locator('#totais dd.total').textContent()), tot);
  await p.reload(); await p.waitForSelector('#fonte:not(:empty)');
  assert.ok(await p.isChecked('input[name=tabela][value=com]'), 'tabela lembrada');
  // Tirar com desfazer (toque duplo tira só um); limpar com desfazer
  await p.locator('#itens [data-rm]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  if (pasta) await p.screenshot({ path: `${pasta}/${nome}-antes-lixeira.png` });
  await p.locator('#itens [data-rm]').first().dblclick(); assert.equal(await p.locator('#itens .item').count(), 3, 'toque duplo tira só um');
  await p.click('#desfazer'); assert.equal(await p.locator('#itens .item').count(), 4);
  await p.click('#limpar'); assert.equal(await p.locator('#itens .item').count(), 0);
  assert.ok(await p.isHidden('#barra'));
  await p.click('#desfazer'); assert.equal(await p.locator('#itens .item').count(), 4);
  // Troca de tabela com busca aberta não pula a página
  await p.evaluate(() => scrollTo(0, 0)); await p.check('input[name=tabela][value=sem]'); await p.waitForTimeout(500);
  assert.ok(await p.evaluate(() => scrollY) < 50, 'troca de tabela não rola a página');
  // Busca sem pacote (demolir) abre a lista
  await p.fill('#texto', 'demolir parede 2 m3'); await p.press('#texto', 'Enter');
  assert.ok(await p.isHidden('#adicionar') && await p.evaluate(() => document.querySelector('#outros').open));
  // Nada passa da largura da tela
  const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(larg[0] <= larg[1], `sem rolagem lateral (${larg})`);
  // Dado salvo corrompido não trava a tela
  await p.evaluate(() => localStorage.setItem('orcamento-goinfra-v1', '{quebrado')); await p.reload(); await p.waitForSelector('#fonte:not(:empty)');
  await p.evaluate(() => localStorage.setItem('orcamento-goinfra-v1', JSON.stringify({ itens: [{ c: '100111', q: '<b>' }, { c: '100111', q: 3 }], bdi: 'x' })));
  await p.reload(); await p.waitForSelector('#fonte:not(:empty)'); assert.equal(await p.locator('#itens .item').count(), 1);
  assert.deepEqual(erros, []);
  console.log(`ok ${nome}`);
  await c.close();
}

(async () => {
  const b = await chromium.launch();
  try {
    await rodar(b, 'celular', devices['Pixel 7']);
    await rodar(b, 'iphone', devices['iPhone 13']).catch((e) => { throw e; });
    await rodar(b, 'pc', { viewport: { width: 1366, height: 900 } });
  } finally { await b.close(); }
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
