// Evolução: as seções de treino. Os tempos equivalentes e os ritmos de treino pelo VDOT, a forma e a
// fadiga, a distribuição de intensidade, o desacoplamento dos longões e o efeito do calor. As contas
// ficam em analise.js; aqui só a página.
import { $, abas, dataCurta, dataLonga, distTreino, esc, linkTreino, MESES_CURTOS, NOMES_ESFORCO, num, num1, pace, paceSeg, relogio, t } from "./comum.js";
import { DISTANCIAS, esforcosEm } from "./previsao.js";
import { efeitoDoCalor, equivalencias, formaFadiga, monotonia, razaoAgudaCronica, ritmosDeTreino, tempoEquivalente, vdotAtual } from "./analise.js";
import { CORES_ZONAS } from "./leitura.js";

let C = null; // { E, corridas, porId }
let DIAS = []; // forma e fadiga dia a dia (formaFadiga)
let BASE = null; // o VDOT de agora (vdotAtual)
const estado = { janela: 180 };
const nomeDist = (nome) => NOMES_ESFORCO[nome] || nome;
const largura = (el, min = 280) => Math.max(min, el.clientWidth || 700);
const ANO_MS = 365 * 864e5;

export function prepararTreino(ctx) {
  C = ctx;
  DIAS = formaFadiga(ctx.corridas);
  BASE = vdotAtual(ctx.E, ctx.corridas, ctx.porId);
}

// --------------------------------------------------------- equivalências e ritmos
export function secaoVdot() {
  if (!BASE) return "";
  const r = ritmosDeTreino(BASE.vdot);
  const p = (s) => pace(1000, s); // s por km, na unidade escolhida
  const faixa = (a, b) => `${relogio(paceSeg(1000, a))}–${p(b)}`;
  const ritmos = [
    [t("treino|Leve"), faixa(r.leve[1], r.leve[0]), t("Rodagens e longões. Conversa possível; a maior parte da semana.")],
    [t("Maratona"), p(r.maratona), t("O ritmo de maratona pelo VDOT: longões com trechos de prova.")],
    [t("Limiar"), p(r.limiar), t("Confortavelmente difícil: blocos de 20 minutos ou tiros de 1 a 2 km.")],
    [t("Intervalado"), p(r.intervalado), t("Tiros de 3 a 5 minutos, com recuperação parecida.")],
    [t("Repetição"), p(r.repeticao), t("Tiros curtos e rápidos (200 a 400 m), com recuperação completa.")],
  ];
  const eq = equivalencias(BASE.vdot).filter((e) => e.m >= 1000);
  return `<section class="secao secao-pagina" id="vdot">
    <div class="secao-cabeca"><div><h2>${t("Tempos equivalentes e ritmos de treino")}</h2>
      <p class="sub">${esc(t("Pelo VDOT {v}, da marca de {d} em {tempo} ({data}).", { v: num1(BASE.vdot), d: nomeDist(BASE.nome).toLowerCase(), tempo: relogio(BASE.t), data: dataLonga(BASE.data) }))}
        <a href="${linkTreino(BASE.id)}">${t("Ver o treino")}</a></p></div></div>
    <div class="grade-graficos">
      <article class="cartao-grafico largo">
        <h3 class="com-dica" tabindex="0" data-dica="${esc(t("A linha é o ritmo que o VDOT prevê em cada distância. Os pontos são as suas melhores marcas dos últimos 12 meses: acima da linha, você corre melhor naquela distância do que a conta espera."))}">${t("Curva de equivalência")}</h3>
        <div class="grafico" id="g-equivalencia"></div>
        <div class="legenda-evolucao">
          <span><i class="leg-linha"></i>${t("Ritmo previsto pelo VDOT")}</span>
          <span><i class="leg-ponto depois"></i>${t("Melhor marca dos últimos 12 meses")}</span>
        </div>
      </article>
      <article class="cartao-grafico">
        <h3>${t("Tempos equivalentes")}</h3>
        <table class="tabela-equivalencia"><tbody>${eq
          .map((e) => `<tr${e.nome === BASE.nome ? ' class="base"' : ""}><th scope="row">${esc(nomeDist(e.nome))}</th><td>${relogio(e.t)}</td><td>${pace(e.m, e.t)}</td></tr>`)
          .join("")}</tbody></table>
      </article>
      <article class="cartao-grafico">
        <h3>${t("Ritmos de treino (Jack Daniels)")}</h3>
        <dl class="lista-ritmos">${ritmos.map(([n, v, d]) => `<div><dt>${esc(n)}</dt><dd><b>${esc(v)}</b><span>${esc(d)}</span></dd></div>`).join("")}</dl>
      </article>
    </div>
    <p class="nota-pagina">${t("As fórmulas são as de Jack Daniels e Jimmy Gilbert. O VDOT sai da melhor marca de 5 km para cima dos últimos 12 meses (trechos de GPS impossíveis ficam de fora).")}</p>
  </section>`;
}

function desenharEquivalencia() {
  const el = $("#g-equivalencia");
  if (!el || !BASE) return;
  const W = largura(el);
  const H = W < 600 ? 250 : 300;
  const m = { t: 14, r: 16, b: 30, l: 52 };
  const w = W - m.l - m.r;
  const h = H - m.t - m.b;
  const lx = (d) => Math.log(d);
  const x0 = lx(1000), x1 = lx(42195);
  const x = (d) => m.l + ((lx(d) - x0) / (x1 - x0)) * w;
  // a curva, em 60 pontos, e as melhores marcas dos 12 meses em cada distância
  const curva = Array.from({ length: 60 }, (_, i) => {
    const d = Math.exp(x0 + ((x1 - x0) * i) / 59);
    return [d, paceSeg(d, tempoEquivalente(BASE.vdot, d))];
  });
  const desde = Date.now() - ANO_MS;
  const marcas = [];
  for (const [nome, d] of DISTANCIAS) {
    if (d < 1000 || d > 42195) continue;
    const lista = esforcosEm(C.E, C.corridas, C.porId, nome).filter((e) => e.data.getTime() >= desde);
    if (!lista.length) continue;
    const melhor = lista.reduce((a, b) => (b.t < a.t ? b : a));
    const previsto = tempoEquivalente(BASE.vdot, d);
    // mais de 15% acima da previsão não foi esforço de prova (um longão leve, por exemplo): fica de fora
    if (melhor.t > previsto * 1.15) continue;
    marcas.push({ nome, d, ...melhor, p: paceSeg(d, melhor.t), previsto });
  }
  const ys = [...curva.map((c) => c[1]), ...marcas.map((c) => c.p)];
  const lo = Math.min(...ys) - 6, hi = Math.max(...ys) + 6;
  const y = (v) => m.t + ((v - lo) / (hi - lo)) * h; // mais rápido em cima
  let corpo = "";
  const passo = [5, 10, 15, 20, 30, 60].find((p) => (hi - lo) / p <= 5) || 60;
  for (let v = Math.ceil(lo / passo) * passo; v <= hi; v += passo) {
    corpo += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${m.l - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${relogio(v)}</text>`;
  }
  for (const [rot, d] of [["1K", 1000], ["3K", 3000], ["5K", 5000], ["10K", 10000], ["21K", 21097.5], ["42K", 42195]]) {
    corpo += `<line class="marca-mes" x1="${x(d).toFixed(1)}" x2="${x(d).toFixed(1)}" y1="${m.t + h}" y2="${m.t + h + 4}"/><text x="${x(d).toFixed(1)}" y="${H - 8}" text-anchor="middle">${rot}</text>`;
  }
  corpo += `<line class="eixo" x1="${m.l}" x2="${W - m.r}" y1="${m.t + h}" y2="${m.t + h}"/>`;
  corpo += `<path class="linha-recorde" d="${curva.map(([d, p], i) => `${i ? "L" : "M"}${x(d).toFixed(1)} ${y(p).toFixed(1)}`).join("")}"/>`;
  for (const k of marcas) {
    const cx = x(k.d).toFixed(1), cy = y(k.p).toFixed(1);
    const dif = k.t - k.previsto;
    const comparado = Math.abs(dif) < 2 ? t("igual à previsão") : dif < 0 ? t("{d} melhor que a previsão", { d: relogio(-dif) }) : t("{d} acima da previsão", { d: relogio(dif) });
    const dica = `${nomeDist(k.nome)}: ${relogio(k.t)} (${pace(k.d, k.t)})\n${dataLonga(k.data)}\n${comparado}`;
    corpo += `<a href="${linkTreino(k.id)}" aria-label="${esc(dica.replace(/\n/g, ", "))}"><circle class="pt-disp depois${k.nome === BASE.nome ? " base" : ""}" cx="${cx}" cy="${cy}" r="${k.nome === BASE.nome ? 6 : 4.5}"/><circle class="alvo-toque" cx="${cx}" cy="${cy}" r="13" data-dica="${esc(dica)}"/></a>`;
  }
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("Curva de equivalência"))}">${corpo}</svg>`;
}

// --------------------------------------------------------- forma e fadiga
export function secaoCarga() {
  if (DIAS.length < 60) return "";
  const hoje = DIAS.at(-1);
  const mono = monotonia(DIAS);
  const acr = razaoAgudaCronica(DIAS);
  const eq = hoje.equilibrio;
  const estadoEq = eq > 5 ? t("descansado") : eq < -10 ? t("bloco pesado") : eq < 0 ? t("treinando") : t("equilibrado");
  const cartoes = [
    [t("Forma"), num(hoje.forma), t("carga média de 42 dias")],
    [t("Fadiga"), num(hoje.fadiga), t("carga média de 7 dias")],
    [t("Equilíbrio"), `${eq > 0 ? "+" : eq < 0 ? "−" : ""}${num(Math.abs(eq))}`, estadoEq],
  ];
  if (mono?.monotonia) cartoes.push([t("Monotonia da semana"), num1(mono.monotonia), mono.monotonia > 2 ? t("dias muito parecidos") : t("semana variada")]);
  if (acr) cartoes.push([t("Razão aguda:crônica"), num1(acr), acr > 1.5 ? t("subida brusca") : acr < 0.8 ? t("semana leve") : t("dentro do comum")]);
  return `<section class="secao secao-pagina" id="carga">
    <div class="secao-cabeca com-acoes"><div><h2>${t("Forma e fadiga")}</h2>
      <p class="sub">${esc(t("A carga de cada corrida (o esforço relativo do Strava) somada dia a dia: a forma sobe devagar, a fadiga sobe e desce rápido."))}</p></div>
      <div class="abas" id="abas-carga"></div></div>
    <dl class="faixa-numeros aa-faixa carga-faixa">${cartoes
      .map(([rot, val, extra]) => `<div class="num-capa"><dd class="variacao neutra">${esc(extra)}</dd><dt class="rotulo">${esc(rot)}</dt><dd class="valor">${esc(val)}</dd></div>`)
      .join("")}</dl>
    <div class="cartao-grafico">
      <div class="grafico" id="g-carga"></div>
      <div class="legenda-evolucao">
        <span><i class="leg-linha"></i>${t("Forma")}</span>
        <span><i class="leg-linha fadiga"></i>${t("Fadiga")}</span>
        <span><i class="leg-barra carga"></i>${t("Carga do dia")}</span>
      </div>
    </div>
    <p class="nota-pagina">${t("Forma e fadiga são médias exponenciais de 42 e 7 dias, como no TrainingPeaks; o equilíbrio é uma menos a outra. Monotonia (Foster) é a média da semana dividida pelo desvio: acima de 2, os dias estão parecidos demais. A razão aguda:crônica compara a última semana com a média das últimas 4; fica aqui como curiosidade, porque como aviso de lesão ela é contestada. Só corridas contam.")}</p>
  </section>`;
}

function desenharCarga() {
  const el = $("#g-carga");
  if (!el) return;
  const dias = estado.janela ? DIAS.slice(-estado.janela) : DIAS;
  const W = largura(el);
  const H = W < 600 ? 260 : 300;
  const m = { t: 12, r: 40, b: 28, l: 36 };
  const w = W - m.l - m.r;
  const hBarras = 44;
  const h = H - m.t - m.b - hBarras - 10;
  const n = dias.length;
  const x = (i) => m.l + (n === 1 ? w / 2 : (i / (n - 1)) * w);
  const maior = Math.max(10, ...dias.map((d) => Math.max(d.forma, d.fadiga))) * 1.08;
  const y = (v) => m.t + h - (v / maior) * h;
  const maiorCarga = Math.max(1, ...dias.map((d) => d.carga));
  const yb0 = m.t + h + 10 + hBarras;
  let corpo = "";
  const passo = [5, 10, 20, 25, 50, 100].find((p) => maior / p <= 4) || 100;
  for (let v = 0; v <= maior; v += passo) {
    corpo += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${m.l - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`;
  }
  // a carga de cada dia, em barras finas embaixo
  const bw = Math.max(1, w / n - 0.5);
  dias.forEach((d, i) => {
    if (!d.carga) return;
    const bh = Math.max(1.5, (d.carga / maiorCarga) * hBarras);
    corpo += `<rect class="barra carga" x="${(x(i) - bw / 2).toFixed(1)}" y="${(yb0 - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}"/>`;
  });
  corpo += `<line class="eixo" x1="${m.l}" x2="${W - m.r}" y1="${yb0}" y2="${yb0}"/>`;
  // meses no eixo de baixo
  const meses = [];
  dias.forEach((d, i) => d.data.getDate() === 1 && meses.push(i));
  const cada = Math.max(1, Math.ceil((meses.length * 44) / w));
  meses.forEach((i, k) => {
    if (k % cada) return;
    const d = dias[i].data;
    corpo += `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${d.getMonth() === 0 ? d.getFullYear() : MESES_CURTOS[d.getMonth()]}</text>`;
  });
  const linha = (campo) => dias.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d[campo]).toFixed(1)}`).join("");
  corpo += `<path class="area-forma" d="${linha("forma")}L${x(n - 1).toFixed(1)} ${y(0)}L${x(0).toFixed(1)} ${y(0)}Z"/>`;
  corpo += `<path class="linha-fadiga" d="${linha("fadiga")}"/>`;
  corpo += `<path class="linha-recorde" d="${linha("forma")}"/>`;
  const ult = dias.at(-1);
  corpo += `<text class="rotulo-recorde" x="${(W - m.r + 6).toFixed(1)}" y="${(y(ult.forma) + 4).toFixed(1)}">${num(ult.forma)}</text>`;
  // o toque mostra o dia (uma faixa invisível por semana, para não pesar)
  for (let i = 0; i < n; i += 7) {
    const d = dias[Math.min(n - 1, i + 3)];
    const dica = `${dataLonga(d.data)}\n${t("Forma")}: ${num(d.forma)} · ${t("Fadiga")}: ${num(d.fadiga)}`;
    corpo += `<rect class="alvo-toque" x="${x(i).toFixed(1)}" y="${m.t}" width="${Math.max(2, x(Math.min(n - 1, i + 7)) - x(i)).toFixed(1)}" height="${h}" data-dica="${esc(dica)}"/>`;
  }
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("Forma e fadiga"))}">${corpo}</svg>`;
}

// --------------------------------------------------------- intensidade
// o tempo em cada zona de FC das corridas de cada mês (dos 12 últimos)
function zonasPorMes() {
  const hoje = new Date();
  const meses = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - 11 + i, 1);
    return { ano: d.getFullYear(), mes: d.getMonth(), z: [0, 0, 0, 0, 0], n: 0 };
  });
  for (const a of C.corridas) {
    if (!a.z) continue;
    const k = meses.find((x) => x.ano === a.data.getFullYear() && x.mes === a.data.getMonth());
    if (!k) continue;
    a.z.forEach((s, i) => (k.z[Math.min(4, i)] += s));
    k.n++;
  }
  // os meses do começo sem nenhuma corrida com FC ficam de fora (a série do relógio só vem dos treinos baixados)
  const primeiro = meses.findIndex((x) => x.n);
  return primeiro > 0 ? meses.slice(primeiro) : meses;
}

export function secaoIntensidade() {
  const meses = zonasPorMes();
  if (meses.filter((x) => x.n).length < 2) return "";
  const total = meses.reduce((a, x) => a + x.z.reduce((s, v) => s + v, 0), 0);
  const leve = meses.reduce((a, x) => a + x.z[0] + x.z[1], 0);
  const pct = Math.round((leve / total) * 100);
  return `<section class="secao secao-pagina" id="intensidade">
    <div class="secao-cabeca"><div><h2>${t("Distribuição de intensidade")}</h2>
      <p class="sub">${esc(t("Nos últimos 12 meses, {p}% do tempo de corrida foi leve (Z1 e Z2). A referência dos treinadores é perto de 80%.", { p: pct }))}</p></div></div>
    <div class="cartao-grafico">
      <div class="grafico" id="g-intensidade"></div>
      <div class="legenda-evolucao">${["Z1", "Z2", "Z3", "Z4", "Z5"].map((z, i) => `<span><i class="leg-barra" style="background:${CORES_ZONAS[i]}"></i>${z}</span>`).join("")}<span><i class="leg-linha referencia"></i>80%</span></div>
    </div>
    <p class="nota-pagina">${t("Pelo tempo em cada zona de FC das corridas com a série do relógio. As zonas são as do Strava.")}</p>
  </section>`;
}

function desenharIntensidade() {
  const el = $("#g-intensidade");
  if (!el) return;
  const meses = zonasPorMes();
  const W = largura(el);
  const H = W < 600 ? 230 : 260;
  const m = { t: 12, r: 8, b: 40, l: 38 };
  const w = W - m.l - m.r;
  const h = H - m.t - m.b;
  const col = w / meses.length;
  const bw = Math.min(42, col * 0.68);
  const y = (f) => m.t + h - f * h;
  let corpo = "";
  for (const f of [0, 0.5, 1]) corpo += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(f).toFixed(1)}" y2="${y(f).toFixed(1)}"/><text x="${m.l - 6}" y="${(y(f) + 4).toFixed(1)}" text-anchor="end">${f * 100}%</text>`;
  meses.forEach((k, i) => {
    const cx = m.l + col * i + col / 2;
    const tot = k.z.reduce((a, b) => a + b, 0);
    corpo += `<text x="${cx.toFixed(1)}" y="${H - 22}" text-anchor="middle">${MESES_CURTOS[k.mes]}</text>`;
    if (k.mes === 0 || i === 0) corpo += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${k.ano}</text>`;
    if (!tot) {
      corpo += `<text x="${cx.toFixed(1)}" y="${y(0.05).toFixed(1)}" text-anchor="middle">–</text>`;
      return;
    }
    let acum = 0;
    // de baixo para cima: Z1, Z2... a parte leve fica embaixo, como uma régua de 80%
    k.z.forEach((s, z) => {
      if (!s) return;
      const f0 = acum / tot, f1 = (acum + s) / tot;
      acum += s;
      corpo += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y(f1).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(f0) - y(f1)).toFixed(1)}" style="fill:${CORES_ZONAS[z]}"/>`;
    });
    const leve = Math.round(((k.z[0] + k.z[1]) / tot) * 100);
    const dica = `${MESES_CURTOS[k.mes]} ${k.ano}\n${t("{p}% leve (Z1 e Z2)", { p: leve })}\n${t("{n} corridas com FC", { n: num(k.n) })}`;
    corpo += `<rect class="alvo-toque" x="${(cx - col / 2).toFixed(1)}" y="${m.t}" width="${col.toFixed(1)}" height="${h}" data-dica="${esc(dica)}"/>`;
  });
  corpo += `<line class="linha-referencia" x1="${m.l}" x2="${W - m.r}" y1="${y(0.8).toFixed(1)}" y2="${y(0.8).toFixed(1)}"/>`;
  corpo += `<line class="eixo" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("Distribuição de intensidade"))}">${corpo}</svg>`;
}

// --------------------------------------------------------- longões
const longoes = () => C.corridas.filter((a) => a.dc != null && (a.tp === "longao" || a.s >= 60 * 60)).slice(-24);

export function secaoLongoes() {
  const lista = longoes();
  if (lista.length < 3) return "";
  const abaixo = lista.filter((a) => a.dc < 5).length;
  return `<section class="secao secao-pagina" id="longoes">
    <div class="secao-cabeca"><div><h2>${t("Desacoplamento dos longões")}</h2>
      <p class="sub">${esc(t("Quanto a FC subiu para o mesmo ritmo da primeira para a segunda metade. Abaixo de 5%, a base aeróbica segurou: {n} de {total} corridas longas.", { n: abaixo, total: lista.length }))}</p></div></div>
    <div class="cartao-grafico"><div class="grafico" id="g-longoes"></div></div>
  </section>`;
}

function desenharLongoes() {
  const el = $("#g-longoes");
  if (!el) return;
  const lista = longoes();
  const W = largura(el);
  const H = W < 600 ? 230 : 260;
  const m = { t: 16, r: 8, b: 30, l: 38 };
  const w = W - m.l - m.r;
  const h = H - m.t - m.b;
  // um treino com GPS ruim ou descida longa não pode achatar o resto: a escala para em −10% e a barra fica na borda
  const lo = Math.max(-10, Math.min(-2, ...lista.map((a) => a.dc)));
  const hi = Math.max(10, ...lista.map((a) => a.dc)) + 1;
  const y = (v) => m.t + ((hi - v) / (hi - lo)) * h;
  const col = w / lista.length;
  const bw = Math.min(26, col * 0.62);
  let corpo = "";
  for (let v = Math.ceil(lo / 5) * 5; v <= hi; v += 5) corpo += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${m.l - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}%</text>`;
  corpo += `<line class="eixo" x1="${m.l}" x2="${W - m.r}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>`;
  const cadaRotulo = Math.max(1, Math.ceil((lista.length * 46) / w));
  lista.forEach((a, i) => {
    const cx = m.l + col * i + col / 2;
    const y0 = y(0), y1 = y(Math.max(lo, a.dc));
    const dica = `${dataLonga(a.data)}\n${a.n}\n${distTreino(a.m)} · ${t("{v} de desacoplamento", { v: `${num1(a.dc)}%` })}`;
    corpo += `<a href="${linkTreino(a.id)}" aria-label="${esc(dica.replace(/\n/g, ", "))}"><rect class="barra${a.dc >= 5 ? " acima" : ""}" x="${(cx - bw / 2).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, Math.abs(y1 - y0)).toFixed(1)}" rx="2"/><rect class="alvo-toque" x="${(cx - col / 2).toFixed(1)}" y="${m.t}" width="${col.toFixed(1)}" height="${h}" data-dica="${esc(dica)}"/></a>`;
    if (i % cadaRotulo === 0 || i === lista.length - 1) corpo += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(dataCurta(a.data))}</text>`;
  });
  corpo += `<line class="linha-referencia" x1="${m.l}" x2="${W - m.r}" y1="${y(5).toFixed(1)}" y2="${y(5).toFixed(1)}"/><text class="rotulo-referencia" x="${W - m.r}" y="${(y(5) - 5).toFixed(1)}" text-anchor="end">5%</text>`;
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("Desacoplamento dos longões"))}">${corpo}</svg>`;
}

// --------------------------------------------------------- calor
export function secaoCalor() {
  const r = efeitoDoCalor(C.corridas, DIAS);
  if (!r) return "";
  const sinal = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${num1(Math.abs(v))}%`;
  const piora = r.porGrau < 0;
  const certo = r.ate < 0 || r.de > 0; // o intervalo não cruza o zero
  const texto = !certo
    ? t("Com {n} corridas entre {min} e {max} °C, o calor não mudou a eficiência de um jeito claro.", { n: r.n, min: num(r.tempMin), max: num(r.tempMax) })
    : piora
      ? t("Cada grau a mais custou {v} de eficiência (metros por batimento), já descontada a forma do momento. Com 10 °C a mais, o esforço de {antes} vira {depois}.", { v: `${num1(Math.abs(r.porGrau))}%`, antes: pace(1000, 300), depois: pace(1000, 300 / Math.max(0.5, 1 - (Math.abs(r.porGrau) * 10) / 100)) })
      : t("Os dias mais quentes não pioraram a eficiência, já descontada a forma do momento.");
  return `<section class="secao secao-pagina" id="calor">
    <div class="secao-cabeca"><h2>${t("O efeito do calor")}</h2></div>
    <div class="cartao-calor">
      <p class="calor-numero${certo ? "" : " incerto"}"><b>${sinal(r.porGrau)}</b><span>${t("de eficiência por °C")}</span></p>
      <div><p>${esc(texto)}</p>
      <p class="sub">${esc(t("Intervalo de 95%: de {de} a {ate}. {n} corridas de 5 km ou mais, de {min} a {max} °C, sem provas.", { de: sinal(r.de), ate: sinal(r.ate), n: r.n, min: num(r.tempMin), max: num(r.tempMax) }))}</p></div>
    </div>
  </section>`;
}

// --------------------------------------------------------- desenho
export function ligarTreino() {
  const el = $("#abas-carga");
  if (el) {
    const opcoes = [
      { valor: 90, rotulo: t("3 meses") },
      { valor: 180, rotulo: t("6 meses") },
      { valor: 365, rotulo: t("1 ano") },
      { valor: 0, rotulo: t("Tudo") },
    ];
    abas(el, opcoes.map((o) => ({ ...o, valor: String(o.valor) })), String(estado.janela), (v) => {
      estado.janela = Number(v);
      desenharCarga();
    });
  }
  desenharGraficosTreino();
}

export function desenharGraficosTreino() {
  desenharEquivalencia();
  desenharCarga();
  desenharIntensidade();
  desenharLongoes();
}
