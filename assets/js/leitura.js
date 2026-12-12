// A leitura do treino, na página de cada corrida: o tipo, o desacoplamento, as duas metades, a FC, a
// posição entre corridas parecidas, o ritmo ajustado à subida, o clima, o mesmo percurso feito antes,
// o tempo em cada zona de FC e as voltas do relógio. As contas estão em analise.js; aqui, o texto.
import { buscarJSON, dataLonga, dist, esc, linkTreino, nomeCondicao, num, num1, pace, relogio, rotuloDist, getUnidade, t } from "./comum.js";
import { desacoplamento, entreParecidas, mesmaRota, ritmoAjustado, tempoNasZonas } from "./analise.js";

// o nome de cada tipo de corrida (o robô marca em "tp")
export const NOMES_TIPO_TREINO = () => ({ leve: t("Rodagem leve"), longao: t("Longão"), limiar: t("Limiar"), intervalado: t("Intervalado"), prova: t("Prova") });
export const CORES_ZONAS = ["#7d6a55", "var(--destaque)", "#d98a2b", "var(--vermelho)", "#6e1410"];

// ritmo por km ou por milha, a partir de segundos por km
const ritmoU = (sKm) => `${relogio(getUnidade() === "mi" ? sKm * 1.609344 : sKm)} /${rotuloDist()}`;
const pct = (v) => `${num(Math.round(v))}%`;

// as parciais inteiras (de 1 km), com o ritmo de cada uma
const kmInteiros = (T) => (T.parciais || []).filter((p) => p.m >= 950 && p.s).map((p) => ({ ...p, ritmo: p.s / (p.m / 1000) }));

// As duas metades do treino pelas parciais: o ritmo de cada uma e a variação entre os km.
export function metades(T) {
  const kms = kmInteiros(T);
  if (kms.length < 4) return null;
  const meio = Math.floor(kms.length / 2);
  const media = (l) => l.reduce((a, p) => a + p.s, 0) / l.reduce((a, p) => a + p.m / 1000, 0);
  const r1 = media(kms.slice(0, meio));
  const r2 = media(kms.slice(kms.length - meio));
  const todos = kms.map((p) => p.ritmo);
  const m = todos.reduce((a, b) => a + b, 0) / todos.length;
  const cv = (Math.sqrt(todos.reduce((a, b) => a + (b - m) ** 2, 0) / todos.length) / m) * 100;
  return { r1, r2, dif: ((r2 - r1) / r1) * 100, cv };
}

// A FC do começo e do fim: média dos 5 primeiros e dos 5 últimos km (com 10 km ou mais) ou das metades.
export function fcComecoFim(T) {
  const kms = kmInteiros(T).filter((p) => p.hr);
  if (kms.length < 4) return null;
  const n = kms.length >= 10 ? 5 : Math.floor(kms.length / 2);
  const media = (l) => l.reduce((a, p) => a + p.hr, 0) / l.length;
  return { de: media(kms.slice(0, n)), ate: media(kms.slice(-n)), n, porKm: kms.length >= 10 };
}

// As voltas do relógio que valem uma tabela: não as de 1 km automáticas (repetem as parciais).
export function voltasUteis(T) {
  const v = (T.voltas || []).filter((x) => x.m > 0 && x.s);
  if (v.length < 2) return null;
  // voltas automáticas de 1 km repetem as parciais; uma ou outra volta apertada à mão no meio não muda isso
  const corpo = v.slice(0, -1);
  const automaticas = corpo.filter((x) => x.m >= 950 && x.m <= 1050).length >= Math.max(1, 0.75 * corpo.length);
  if (automaticas && T.tp !== "intervalado") return null;
  // Num intervalado, tiro é a volta pelo menos 10% mais rápida que a mais lenta das vizinhas (a
  // recuperação de antes ou de depois). Comparar com as vizinhas, e não com a média do treino, resiste
  // ao GPS ruim: num 8x400 com o GPS errando a distância, cada tiro ainda é mais rápido que a volta ao lado.
  const vel = v.map((x) => x.v || x.m / x.s);
  const ordem = [...vel].sort((a, b) => a - b);
  const mediana = ordem[Math.floor(ordem.length / 2)];
  const ehTiro = (i) => {
    const vizinhas = [vel[i - 1], vel[i + 1]].filter((x) => x != null);
    return vel[i] >= 0.95 * mediana && vizinhas.length > 0 && vel[i] >= 1.1 * Math.min(...vizinhas);
  };
  return v.map((x, i) => ({ ...x, n: i + 1, ritmo: x.s / (x.m / 1000), tiro: T.tp === "intervalado" && ehTiro(i) }));
}

function item(valor, texto, extra = "") {
  return `<div class="analise-item${extra}"><b>${valor}</b><span>${texto}</span></div>`;
}

// os cartões da análise; `corridas` é a lista de corridas do site (preparada)
export function blocoAnalise(T, corridas, zonasFc) {
  const itens = [];
  const nomes = NOMES_TIPO_TREINO();
  const z = T.z || tempoNasZonas(T.serie, zonasFc);
  const total = z ? z.reduce((a, b) => a + b, 0) : 0;
  const leve = total ? ((z[0] + z[1]) / total) * 100 : null;

  // 1. o tipo
  if (T.tp) {
    let nome = nomes[T.tp] || T.tp;
    if (T.tp === "longao" && leve != null) nome = leve >= 80 ? t("Longão leve") : t("Longão forte");
    const partes = [t("{d} em {tempo}", { d: dist(T.m, 1), tempo: relogio(T.prova && T.e ? T.e : T.s) })];
    if (leve != null) partes.push(t("{p} do tempo em Z1 e Z2", { p: pct(leve) }));
    itens.push(item(esc(nome), esc(partes.join(", "))));
  }

  // 2. desacoplamento (não vale para intervalado: o ritmo muda de propósito)
  const dec = T.tp !== "intervalado" && T.s >= 40 * 60 ? desacoplamento(T.serie) : null;
  if (dec) {
    const v = dec.pct;
    const texto = v < 0
      ? t("A segunda metade foi mais eficiente que a primeira: aquecimento longo, descida ou ritmo que caiu.")
      : v < 5 ? t("Ritmo e FC andaram juntos nas duas metades: base aeróbica firme.")
        : v < 8 ? t("A FC subiu um pouco para o mesmo ritmo: comum em treino longo ou no calor.")
          : t("A FC subiu bastante para o mesmo ritmo: cansaço, calor ou pouca água.");
    itens.push(item(esc(t("{v} de desacoplamento", { v: `${num1(Math.abs(v) < 0.05 ? 0 : v)}%` })), esc(texto)));
  }

  // 3. as metades
  const met = T.tp !== "intervalado" ? metades(T) : null;
  if (met) {
    const texto = Math.abs(met.dif) < 1.5 ? t("Primeira e segunda metade: ritmo quase igual")
      : met.dif < 0 ? t("Segunda metade mais rápida: terminou mais forte")
        : t("Segunda metade mais lenta: o ritmo caiu no fim");
    itens.push(item(`${esc(ritmoU(met.r1))} → ${esc(ritmoU(met.r2))}`, esc(`${texto}; ${t("variação de {v} entre os km", { v: `${num1(met.cv)}%` })}.`)));
  }

  // 4. a FC do começo e do fim
  const fc = fcComecoFim(T);
  if (fc && T.tp !== "intervalado") {
    const texto = fc.porKm ? t("Média dos 5 primeiros e dos 5 últimos km") : t("Média da primeira e da segunda metade");
    itens.push(item(`${t("FC")} ${num(fc.de)} → ${num(fc.ate)}`, esc(`${texto}.`)));
  }

  // 5. a posição entre corridas parecidas
  // (num intervalado, o ritmo médio mistura tiros e recuperações: a comparação não diz nada)
  const pos = T.tp !== "intervalado" ? entreParecidas(T, corridas) : null;
  if (pos) {
    const partes = [t("{n}º ritmo mais rápido", { n: pos.posRitmo })];
    if (pos.posFc) partes.push(t("{n}ª FC média mais baixa", { n: pos.posFc }));
    itens.push(item(esc(t("{n}º de {total}", { n: pos.posRitmo, total: pos.total })), esc(t("Entre as {total} corridas de {de} a {ate} km: {lista}.", { total: pos.total, de: pos.de, ate: pos.ate, lista: partes.join(t(" e ")) }))));
  }

  // 6. o ritmo ajustado à subida, quando o terreno muda a leitura
  const gap = ritmoAjustado(T.serie);
  if (gap && T.m >= 2000) {
    const dif = gap.ritmo - gap.ajustado;
    if (Math.abs(dif) >= 3 || (T.el || 0) >= 60) {
      const texto = dif > 0
        ? t("Ritmo ajustado à subida: o mesmo esforço no plano daria {s} s por km mais rápido.", { s: num(Math.round(dif)) })
        : t("Ritmo ajustado ao terreno: com a descida descontada, {s} s por km mais lento.", { s: num(Math.round(-dif)) });
      itens.push(item(esc(t("{ritmo} no plano", { ritmo: ritmoU(gap.ajustado) })), esc(texto)));
    }
  }

  // 7. o clima
  if (T.clima?.temp != null) {
    const c = T.clima.temp;
    const cond = nomeCondicao(T.clima.cod);
    const texto = c < 12 ? t("Dia frio: bom para correr rápido.") : c < 20 ? t("Dia neutro para correr.") : c < 26 ? t("Dia quente: o coração trabalha mais no mesmo ritmo.") : t("Calor forte: ritmo e FC pioram bastante.");
    itens.push(item(esc(`${num1(c)} °C${cond ? `, ${cond.toLowerCase()}` : ""}`), esc(texto)));
  }

  // 8. o mesmo percurso (preenchido depois: precisa das rotas)
  itens.push(`<div class="analise-item" id="analise-percurso" hidden></div>`);

  const zonas = z && total > 0 ? barraZonas(z) : "";
  if (itens.length < 3 && !zonas) return "";
  return `<section class="treino-analise" aria-labelledby="titulo-analise">
    <h2 class="bloco-titulo" id="titulo-analise">${t("Análise")}</h2>
    <div class="analise-grade">${itens.join("")}</div>
    ${zonas}
  </section>`;
}

// o tempo em cada zona de FC numa barra só, com a legenda
export function barraZonas(z) {
  const total = z.reduce((a, b) => a + b, 0);
  const partes = z.map((s, i) => ({ i, s, p: (s / total) * 100 }));
  return `<div class="analise-zonas">
    <p class="analise-rotulo">${t("Tempo em cada zona de FC")}</p>
    <div class="zonas-barra" role="img" aria-label="${esc(partes.map((x) => `Z${x.i + 1} ${pct(x.p)}`).join(", "))}">${partes
      .filter((x) => x.p >= 0.5)
      .map((x) => `<i style="flex-grow:${x.s};background:${CORES_ZONAS[x.i]}">${x.p >= 7 ? `Z${x.i + 1}` : ""}</i>`)
      .join("")}</div>
    <ul class="zonas-legenda">${partes.map((x) => `<li><i style="background:${CORES_ZONAS[x.i]}"></i>Z${x.i + 1} <b>${pct(x.p)}</b> <span>${relogio(x.s)}</span></li>`).join("")}</ul>
  </div>`;
}

// O mesmo percurso feito antes: o cartão é preenchido quando as rotas chegam.
export async function preencherPercurso(T, corridas) {
  const el = document.getElementById("analise-percurso");
  if (!el || !T.rota) return null;
  const lista = await buscarJSON("data/rotas.json", true);
  if (!lista) return null;
  const rotas = new Map(lista.map(([id, r]) => [id, r]));
  const achado = mesmaRota(T, corridas, rotas);
  if (!achado) return null;
  const a = achado.anterior;
  const dif = T.s / T.m - a.s / a.m; // segundos por metro
  const difTotal = Math.round(dif * T.m);
  const valor = Math.abs(difTotal) < 5 ? t("Mesmo tempo") : difTotal < 0 ? t("{d} mais rápido", { d: relogio(-difTotal) }) : t("{d} mais lento", { d: relogio(difTotal) });
  el.innerHTML = `<b>${esc(valor)}</b><span>${t("Mesmo percurso de {data} ({ritmo}).", { data: `<a href="${linkTreino(a.id)}">${esc(dataLonga(a.data))}</a>`, ritmo: esc(pace(a.m, a.s)) })} ${esc(achado.vezes > 1 ? t("Você já passou {n} vezes por este percurso.", { n: achado.vezes }) : t("Foi a segunda vez neste percurso."))}</span>`;
  el.hidden = false;
  return achado;
}

// As voltas do relógio numa tabela; num intervalado, os tiros ficam marcados.
export function blocoVoltas(T) {
  const v = voltasUteis(T);
  if (!v) return "";
  const comFc = v.some((x) => x.hr);
  const comCad = v.some((x) => x.cad);
  const tiros = v.filter((x) => x.tiro);
  const resumo = tiros.length >= 2
    ? t("{n} tiros, ritmo médio de {ritmo}; o mais rápido em {melhor}.", {
      n: tiros.length,
      ritmo: ritmoU(tiros.reduce((a, x) => a + x.s, 0) / tiros.reduce((a, x) => a + x.m / 1000, 0)),
      melhor: ritmoU(Math.min(...tiros.map((x) => x.ritmo))),
    })
    : "";
  return `<section class="treino-voltas" aria-labelledby="titulo-voltas">
    <h2 class="bloco-titulo" id="titulo-voltas">${t("Voltas do relógio")}</h2>
    ${resumo ? `<p class="analise-rotulo">${esc(resumo)}</p>` : ""}
    <div class="tabela-rolavel"><table class="resultados voltas">
      <thead><tr><th>${t("Volta")}</th><th class="num">${t("Distância")}</th><th class="num">${t("Tempo")}</th><th class="num">${t("Ritmo")}</th>${comFc ? `<th class="num">${t("FC")}</th>` : ""}${comCad ? `<th class="num">${t("ppm")}</th>` : ""}</tr></thead>
      <tbody>${v
        .map((x) => `<tr${x.tiro ? ' class="tiro"' : ""}><td>${x.n}${x.tiro ? ` <span class="selo-tiro">${t("tiro")}</span>` : ""}</td><td class="num">${esc(x.m < 1000 ? `${num(x.m)} m` : dist(x.m, 2))}</td><td class="num">${relogio(x.s)}</td><td class="num">${esc(ritmoU(x.ritmo))}</td>${comFc ? `<td class="num">${x.hr || "–"}</td>` : ""}${comCad ? `<td class="num">${x.cad ? num(x.cad * 2) : "–"}</td>` : ""}</tr>`)
        .join("")}</tbody>
    </table></div>
  </section>`;
}

// a descrição escrita no Strava, com os parágrafos
export const blocoDescricao = (T) => (T.desc ? `<p class="treino-desc">${esc(T.desc)}</p>` : "");

// O crédito do relógio: a Garmin pede o nome do aparelho junto dos dados que vêm dele.
export const creditoRelogio = (T) => (/garmin/i.test(T.ap || "") ? `<p class="credito-relogio">${esc(T.ap)}</p>` : "");

