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
  // Stepper e digitação
  const q0 = Number(await p.inputValue('[data-q="0"]'));
  await p.click('[data-mais="0"]'); assert.equal(Number(await p.inputValue('[data-q="0"]')), q0 + 1);
  await p.click('[data-menos="0"]'); assert.equal(Number(await p.inputValue('[data-q="0"]')), q0);
  await p.fill('[data-q="0"]', '8'); await p.waitForTimeout(400);
  assert.ok(await p.evaluate(() => document.activeElement?.dataset.q === '0'), 'campo continua em foco ao digitar');
  await p.locator('[data-q="0"]').blur();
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
  // Tirar com desfazer; limpar com desfazer
  await p.click('[data-rm="0"]'); assert.equal(await p.locator('#itens .item').count(), 3);
  await p.click('#desfazer'); assert.equal(await p.locator('#itens .item').count(), 4);
  await p.click('#limpar'); assert.equal(await p.locator('#itens .item').count(), 0);
  assert.ok(await p.isHidden('#barra'));
  await p.click('#desfazer'); assert.equal(await p.locator('#itens .item').count(), 4);
  // Busca sem pacote (demolir) abre a lista
  await p.fill('#texto', 'demolir parede 2 m3'); await p.press('#texto', 'Enter');
  assert.ok(await p.isHidden('#adicionar') && await p.evaluate(() => document.querySelector('#outros').open));
  // Nada passa da largura da tela
  const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(larg[0] <= larg[1], `sem rolagem lateral (${larg})`);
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
