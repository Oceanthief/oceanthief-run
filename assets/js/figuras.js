// Figuras para compartilhar: as métricas de um treino em PNG de fundo transparente, para pôr por cima de
// uma foto (story do Instagram, post do LinkedIn). O estilo segue as artes da Coros: letra condensada,
// números grandes com o nome embaixo, uma cor de destaque, quadrados vermelhos nas pontas e, se quiser,
// a grade técnica com as letras das colunas.
//
// Cada figura é desenhada num <canvas> de 1080 px de largura (a altura muda de uma para outra) e sai
// em PNG pelo canvas.toBlob, que já guarda a transparência.
import {
  chaveDia, DIAS_CURTOS, dataCurta, dataLonga, distValor, elev, getUnidade, grupoDe, hora, inicioSemana, LOCALE, MESES_CURTOS, NOMES_ESFORCO, num, plural, relogio, rotuloDist, semAcento, t, trechosRota,
} from "./comum.js";
import { esforcosEm } from "./previsao.js";
import { desacoplamento, entreParecidas, formaFadiga, ritmoAjustado, tempoEquivalente, vdotAtual } from "./analise.js";
import { voltasUteis } from "./leitura.js";

export const LARGURA = 1080;
// as cores de destaque: o verde-limão das artes da Coros, o laranja do site, o creme, o branco,
// o amarelo do cartaz "Muga" (Arc'teryx) e o âmbar do "Outrun"
export const CORES = { neon: "#E4FF3A", laranja: "#F0894F", creme: "#EBD9B4", branco: "#FFFFFF", muga: "#FFE500", outrun: "#F3A83B" };
export const NOMES_CORES = () => ({ neon: t("Verde-limão"), laranja: t("Laranja"), creme: t("Creme"), branco: t("Branco"), muga: t("Amarelo"), outrun: t("Âmbar") });

function metaDoAno(perfil, ano) {
  const m = perfil?.meta_anual_km;
  return Number(m?.[ano] ?? (typeof m === "number" ? m : 0)) || 0;
}

// Tudo o que as figuras usam de um treino. `T` é o arquivo do treino (data/atividades/<id>.json, já com
// .data), `atividades` a lista do site já preparada (para os 30 dias e o ano), `anterior` a edição
// anterior da prova (com a cadência do arquivo dela), se houver.
export function dadosDoTreino({ T, S, P, atividades, evolucao, anterior }) {
  const serie = T.serie?.d?.length ? T.serie : null;
  return {
    a: T,
    data: T.data,
    x: {
      esforco_relativo: T.re, w_max: T.wx, w_ponderada: T.wp, kj: T.kj, alt_max: T.altx, alt_min: T.altn, temp_media: T.temp,
      cad_max: serie?.cad?.some(Boolean) ? Math.max(...serie.cad.filter(Boolean)) : null,
      serie,
    },
    zonas: (S.zonas_fc || []).filter((z) => z.max !== 0),
    atleta: S.atleta,
    tenis: (S.equipamento || []).find((g) => g.id === T.g)?.nome || null,
    atividades: atividades || [],
    meta: metaDoAno(P, T.data.getFullYear()),
    evolucao,
    anterior,
    fh: P?.final_hundred || null,
  };
}
const BRANCO = "#FFFFFF";
export const VERMELHO = "#FF3B30";
const FONTE = '"Barlow Condensed", "Arial Narrow", sans-serif';
// a letra do site, para os rótulos dos resumos do mês e do ano (resumos.js)
export const SANS = 'Manrope, "Barlow Condensed", sans-serif';
// a Barlow sem condensar (de desenho parecido com a DIN), para os splits no estilo das transmissões de pista
const DIN = 'Barlow, "Barlow Condensed", sans-serif';
const VERDE = "#4ADE80"; // o melhor km nos splits
const M = 40; // margem: as artes da Coros deixam 40 px de cada lado

// ------------------------------------------------------------------ textos
export const MAIUSC = (s) => String(s ?? "").toLocaleUpperCase(LOCALE);
// o nome do treino sem emoji e sem a exclamação do fim ("MEIA MARATONA DE JUIZ DE FORA! 🏅")
export const limparNome = (s) => MAIUSC(String(s || "").replace(/[\p{Extended_Pictographic}️‍]/gu, "").replace(/[!\s]+$/u, "").replace(/\s{2,}/g, " ").trim());
const U = () => MAIUSC(rotuloDist());
const distTxt = (m, casas = 2) => `${num(distValor(m), casas)} ${U()}`;
const ritmoTxt = (seg) => `${relogio(seg)} /${U()}`; // seg por unidade
const ritmoKm = (seg) => `${relogio(seg)} /KM`; // as parciais são sempre por km
const ritmoDe = (m, s) => s / distValor(m);
const dataTxt = (d) => MAIUSC(dataLonga(d));

// ------------------------------------------------------------------ dados
// a série mais completa que existir: a nova (com tempo, cadência e potência) ou a do site
const serieDe = (D) => (D.x?.serie?.d?.length ? D.x.serie : D.a.serie?.d?.length ? D.a.serie : null);

// o tempo de cada ponto da série: o real, se veio, ou a conta pela velocidade
function temposDa(s) {
  if (s.t?.length === s.d.length) return s.t;
  const saida = [0];
  for (let i = 1; i < s.d.length; i++) {
    const v = ((s.v?.[i] || 0) + (s.v?.[i - 1] || 0)) / 2;
    saida.push(saida[i - 1] + (v > 0.3 ? (s.d[i] - s.d[i - 1]) / v : 0));
  }
  return saida;
}

// a média de uma série por km (para a cadência de cada parcial)
function mediaPorKm(s, chave, km) {
  const lista = [];
  for (let k = 0; k < km; k++) {
    const v = [];
    for (let i = 0; i < s.d.length; i++) if (s.d[i] >= k * 1000 && s.d[i] < (k + 1) * 1000 && s[chave]?.[i]) v.push(s[chave][i]);
    lista.push(v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  }
  return lista;
}

// as parciais com o km acumulado e o ritmo de cada uma
function parciais(D) {
  let acum = 0;
  return (D.a.parciais || [])
    .filter((p) => p.m >= 300 && p.s)
    .map((p, i) => {
      acum += p.m;
      return { i, km: acum / 1000, m: p.m, s: p.s, ritmo: p.s / (p.m / 1000), hr: p.hr, el: p.el, inteira: p.m >= 950 };
    });
}

// O que cada número grande mostra. Devolve null quando o treino não tem aquela medida.
// na prova vale o tempo total (o do relógio da prova); no treino, o tempo em movimento
const tempoDe = (a) => (a.prova && a.e ? a.e : a.s);
const MEDIDAS = {
  tempo: (D) => ({ valor: relogio(tempoDe(D.a)), rotulo: D.a.prova && D.a.e ? t("Tempo de prova") : t("Tempo em movimento") }),
  distancia: (D) => ({ valor: distTxt(D.a.m), rotulo: t("Distância") }),
  ritmo: (D) => (D.a.m && D.a.s ? { valor: ritmoTxt(ritmoDe(D.a.m, tempoDe(D.a))), rotulo: t("Ritmo médio") } : null),
  fc: (D) => (D.a.hr ? { valor: `${D.a.hr} BPM`, rotulo: t("FC média") } : null),
  fcmax: (D) => (D.a.hrx ? { valor: `${D.a.hrx} BPM`, rotulo: t("FC máxima") } : null),
  subida: (D) => (D.a.el != null ? { valor: MAIUSC(elev(D.a.el)), rotulo: t("Subida") } : null),
  cadencia: (D) => (D.a.cad ? { valor: `${Math.round(D.a.cad * 2)} PPM`, rotulo: t("Cadência") } : null),
  potencia: (D) => (D.a.w ? { valor: `${D.a.w} W`, rotulo: t("Potência média") } : null),
  potenciaPond: (D) => (D.x?.w_ponderada ? { valor: `${D.x.w_ponderada} W`, rotulo: t("Potência ponderada") } : null),
  potenciaMax: (D) => (D.x?.w_max ? { valor: `${D.x.w_max} W`, rotulo: t("Potência máxima") } : null),
  calorias: (D) => (D.a.cal ? { valor: `${num(D.a.cal)} KCAL`, rotulo: t("Calorias") } : null),
  esforco: (D) => (D.x?.esforco_relativo ? { valor: num(D.x.esforco_relativo), rotulo: t("Esforço relativo") } : null),
  energia: (D) => (D.x?.kj ? { valor: `${num(D.x.kj)} KJ`, rotulo: t("Energia") } : null),
  temperatura: (D) => {
    const c = D.x?.temp_media ?? D.a.clima?.temp;
    return c != null ? { valor: `${num(c)} °C`, rotulo: t("Temperatura") } : null;
  },
};
const medidas = (D, lista, n) => lista.map((k) => MEDIDAS[k](D)).filter(Boolean).slice(0, n);

// ------------------------------------------------------------------ pincel
export function novaTela(altura) {
  const c = document.createElement("canvas");
  c.width = LARGURA;
  c.height = Math.round(altura);
  return c;
}

// Os níveis de sombra da janela de compartilhar: "suave" (a sombra de sempre), "contorno" (borda escura
// fina nas letras e sombra mais larga: firme em qualquer foto) e "faixa" (a sombra suave aqui, mais a
// nuvem escura que compartilhar.js põe atrás do desenho). false (ou "nenhuma"): sem sombra.
export const nivelDaSombra = (s) => (s === true ? "suave" : !s || s === "nenhuma" ? "nenhuma" : s);

export function pincel(c, op) {
  const ctx = c.getContext("2d");
  const comEspaco = "letterSpacing" in ctx;
  const acento = CORES[op.cor] || CORES.neon;
  const fonte = (tam, peso, fam = FONTE) => `${peso} ${tam}px ${fam}`;
  const nivel = nivelDaSombra(op.sombra);
  const contorno = nivel === "contorno";
  // No PNG transparente, que vai por cima de uma foto, os textos apagados ganham opacidade: um rótulo
  // a 60% some numa foto clara. A ordem de importância continua: 60% vira 82%, 35% vira 71%.
  const reforco = (a) => (op.transparente ? 0.55 + 0.45 * a : a);
  function sombra(ligada) {
    const on = nivel !== "nenhuma" && ligada;
    ctx.shadowColor = on ? (contorno ? "rgba(0,0,0,0.62)" : "rgba(0,0,0,0.55)") : "transparent";
    ctx.shadowBlur = on ? (contorno ? 24 : 14) : 0;
    ctx.shadowOffsetY = on ? 2 : 0;
  }
  function medir(str, { tam = 30, peso = 600, espaco = 0, fam } = {}) {
    ctx.font = fonte(tam, peso, fam);
    if (comEspaco) {
      ctx.letterSpacing = `${espaco}px`;
      const w = ctx.measureText(str).width - (espaco && str.length ? espaco : 0);
      ctx.letterSpacing = "0px";
      return w;
    }
    return [...str].reduce((s, ch) => s + ctx.measureText(ch).width, 0) + espaco * Math.max(0, [...str].length - 1);
  }
  // escreve e devolve a largura; com `max`, a letra diminui até caber
  function texto(str, x, y, { tam = 30, peso = 600, cor = BRANCO, alinhar = "left", base = "alphabetic", espaco = 0, alpha = 1, max = 0, fam } = {}) {
    str = String(str ?? "");
    let tamF = tam;
    while (max && tamF > 12 && medir(str, { tam: tamF, peso, espaco, fam }) > max) tamF -= 2;
    const w = medir(str, { tam: tamF, peso, espaco, fam });
    const x0 = alinhar === "right" ? x - w : alinhar === "center" ? x - w / 2 : x;
    ctx.save();
    sombra(true);
    ctx.globalAlpha = reforco(alpha);
    ctx.fillStyle = cor;
    ctx.font = fonte(tamF, peso, fam);
    ctx.textBaseline = base;
    ctx.textAlign = "left";
    // no contorno, a borda escura vem antes e a letra por cima (a metade de dentro da borda fica coberta)
    if (contorno) {
      ctx.strokeStyle = "rgba(0,0,0,0.7)";
      ctx.lineWidth = Math.min(7, Math.max(3.5, tamF / 10));
      ctx.lineJoin = "round";
    }
    const escrever = (txt, px) => {
      if (contorno) ctx.strokeText(txt, px, y);
      ctx.fillText(txt, px, y);
    };
    if (comEspaco) {
      ctx.letterSpacing = `${espaco}px`;
      escrever(str, x0);
    } else if (!espaco) escrever(str, x0);
    else {
      let cx = x0;
      for (const ch of str) {
        escrever(ch, cx);
        cx += ctx.measureText(ch).width + espaco;
      }
    }
    ctx.restore();
    return w;
  }
  function linha(pts, { cor = BRANCO, larg = 2, alpha = 1, traco = null, fechar = false, comSombra = true } = {}) {
    if (pts.length < 2) return;
    // no contorno, um traço escuro mais largo por baixo
    if (contorno && comSombra) {
      ctx.save();
      ctx.globalAlpha = 0.5 * alpha;
      ctx.strokeStyle = "#000";
      ctx.lineWidth = larg + 5;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (traco) ctx.setLineDash(traco);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (fechar) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    sombra(comSombra);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = cor;
    ctx.lineWidth = larg;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (traco) ctx.setLineDash(traco);
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (fechar) ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
  function area(pts, base, { cor, alpha = 0.5 } = {}) {
    ctx.save();
    const g = ctx.createLinearGradient(0, Math.min(...pts.map((p) => p[1])), 0, base);
    g.addColorStop(0, cor);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], base);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(pts.at(-1)[0], base);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  function caixa(x, y, w, h, { cor = BRANCO, larg = 2, alpha = 0.9, preencher = null, alphaFundo = 1, raio = 0 } = {}) {
    ctx.save();
    // no PNG transparente as caixas também ganham sombra: sem ela, o contorno fino some na foto
    sombra(!!op.transparente);
    ctx.beginPath();
    if (raio && ctx.roundRect) ctx.roundRect(x, y, w, h, raio);
    else ctx.rect(x, y, w, h);
    if (preencher) {
      ctx.globalAlpha = alphaFundo;
      ctx.fillStyle = preencher;
      ctx.fill();
    }
    if (larg) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = cor;
      ctx.lineWidth = larg;
      ctx.stroke();
    }
    ctx.restore();
  }
  function bola(x, y, r, { cor = acento, alpha = 1 } = {}) {
    ctx.save();
    sombra(true);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function quadrado(x, y, lado, cor = VERMELHO) {
    ctx.save();
    sombra(true);
    ctx.fillStyle = cor;
    ctx.fillRect(x - lado / 2, y - lado / 2, lado, lado);
    ctx.restore();
  }
  // triângulo: para cima (melhorou), para baixo, ou para a direita (o "▸" das artes da Coros)
  function triangulo(x, y, lado, dir = "cima", cor = acento) {
    ctx.save();
    sombra(true);
    ctx.fillStyle = cor;
    ctx.beginPath();
    const h = lado * 0.87;
    if (dir === "cima") {
      ctx.moveTo(x, y - h / 2);
      ctx.lineTo(x + lado / 2, y + h / 2);
      ctx.lineTo(x - lado / 2, y + h / 2);
    } else if (dir === "baixo") {
      ctx.moveTo(x, y + h / 2);
      ctx.lineTo(x + lado / 2, y - h / 2);
      ctx.lineTo(x - lado / 2, y - h / 2);
    } else {
      ctx.moveTo(x + h / 2, y);
      ctx.lineTo(x - h / 2, y - lado / 2);
      ctx.lineTo(x - h / 2, y + lado / 2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  function seta(x1, y, x2, cor = acento) {
    linha([[x1, y], [x2, y]], { cor, larg: 3 });
    linha([[x2 - 14, y - 10], [x2, y], [x2 - 14, y + 10]], { cor, larg: 3 });
  }
  // a grade técnica das artes da Coros: 3 colunas entre as margens, letras nas pontas
  function grade() {
    if (!op.grade) return;
    const H = c.height;
    const xs = [M, M + (LARGURA - 2 * M) / 3, M + ((LARGURA - 2 * M) * 2) / 3, LARGURA - M];
    ctx.save();
    sombra(!!op.transparente);
    ctx.globalAlpha = op.transparente ? 0.36 : 0.28;
    ctx.strokeStyle = BRANCO;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const x of xs) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    let ultima = 0;
    for (let y = M; y < H - M - 60; y += (LARGURA - 2 * M) / 3) {
      ctx.moveTo(0, y);
      ctx.lineTo(LARGURA, y);
      ultima = y;
    }
    if (H - M - ultima > 60) {
      ctx.moveTo(0, H - M);
      ctx.lineTo(LARGURA, H - M);
    }
    ctx.stroke();
    ctx.restore();
    "ABCD".split("").forEach((l, i) => {
      texto(l, xs[i], 26, { tam: 22, peso: 500, alpha: 0.55, alinhar: "center" });
      texto(l, xs[i], H - 10, { tam: 22, peso: 500, alpha: 0.55, alinhar: "center" });
    });
  }
  return { ctx, acento, nivel, texto, medir, linha, area, caixa, bola, quadrado, triangulo, seta, grade };
}

// o nome do treino à esquerda e a data à direita, na cor de destaque
function cabecalho(p, D, y) {
  const data = dataTxt(D.data);
  const wData = p.medir(data, { tam: 32, peso: 600, espaco: 2 });
  p.texto(limparNome(D.a.n), M, y, { tam: 32, peso: 600, cor: p.acento, espaco: 2, max: LARGURA - 2 * M - wData - 40 });
  p.texto(data, LARGURA - M, y, { tam: 32, peso: 600, cor: p.acento, espaco: 2, alinhar: "right" });
}

// um número grande com o nome embaixo
function numero(p, med, x, y, alinhar = "left", { tam = 108, max = 470 } = {}) {
  p.texto(MAIUSC(med.valor), x, y, { tam, peso: 700, alinhar, max });
  p.texto(MAIUSC(med.rotulo), x, y + 44, { tam: 32, peso: 600, alinhar, espaco: 1.5, alpha: 0.92 });
}

// duas colunas de números, a da esquerda alinhada à esquerda e a da direita à direita
function gradeDeNumeros(p, lista, y0, passo = 196) {
  lista.forEach((med, i) => {
    const y = y0 + Math.floor(i / 2) * passo;
    numero(p, med, i % 2 ? LARGURA - M : M, y, i % 2 ? "right" : "left");
  });
}

// ------------------------------------------------------------------ figuras
function figResumo(D, op, chaves, titulo) {
  const lista = medidas(D, chaves, 6);
  const n = lista.length >= 6 ? 6 : 4;
  const c = novaTela(150 + (n / 2) * 196);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  if (titulo) p.texto(MAIUSC(titulo), M, 80 + 44, { tam: 26, peso: 500, alpha: 0.75, espaco: 3 });
  gradeDeNumeros(p, lista.slice(0, n), 225);
  return c;
}

function figDestaque(D, op) {
  const c = novaTela(640);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  const valor = num(distValor(D.a.m), 2);
  const w = p.texto(valor, M - 6, 380, { tam: 300, peso: 700 });
  p.texto(U(), M + w + 16, 380, { tam: 120, peso: 700, cor: p.acento });
  const tres = [MEDIDAS.tempo(D), MEDIDAS.ritmo(D), MEDIDAS.fc(D) || MEDIDAS.subida(D)].filter(Boolean);
  const xs = [M, LARGURA / 2, LARGURA - M];
  const al = ["left", "center", "right"];
  tres.forEach((med, i) => {
    p.texto(MAIUSC(med.valor), xs[i], 520, { tam: 76, peso: 700, alinhar: al[i], max: 320 });
    p.texto(MAIUSC(med.rotulo), xs[i], 560, { tam: 28, peso: 600, alinhar: al[i], espaco: 1.5, alpha: 0.92 });
  });
  return c;
}

// uma faixa com um rótulo em destaque (como "MENS 5000" nas artes) e o nome do treino ao lado
function faixa(p, rotulo, resto, y) {
  const w = p.medir(rotulo, { tam: 34, peso: 600, espaco: 1 });
  p.caixa(M - 6, y - 32, w + 16, 42, { larg: 0, preencher: BRANCO, alphaFundo: 0.28 });
  p.texto(rotulo, M + 2, y, { tam: 34, peso: 600, espaco: 1, alpha: 0.9 });
  p.texto(resto, M + w + 30, y, { tam: 34, peso: 600, espaco: 1, max: LARGURA - 2 * M - w - 40 });
}

function figParciais(D, op) {
  let lista = parciais(D);
  const s = serieDe(D);
  const cad = s?.cad ? mediaPorKm(s, "cad", lista.length) : null;
  lista = lista.map((x, i) => ({ ...x, cad: cad?.[i] ? cad[i] * 2 : null }));
  // em treino longo, uma linha a cada 5 km
  if (lista.length > 22) {
    const grupos = [];
    for (let i = 0; i < lista.length; i += 5) {
      const g = lista.slice(i, i + 5);
      const m = g.reduce((a, x) => a + x.m, 0);
      const sec = g.reduce((a, x) => a + x.s, 0);
      const hrs = g.filter((x) => x.hr);
      const cads = g.filter((x) => x.cad);
      grupos.push({
        i: grupos.length, km: g.at(-1).km, m, s: sec, ritmo: sec / (m / 1000), inteira: m >= 4500,
        hr: hrs.length ? Math.round(hrs.reduce((a, x) => a + x.hr * x.s, 0) / hrs.reduce((a, x) => a + x.s, 0)) : null,
        cad: cads.length ? cads.reduce((a, x) => a + x.cad, 0) / cads.length : null,
        el: g.reduce((a, x) => a + (x.el || 0), 0),
      });
    }
    lista = grupos;
  }
  const inteiras = lista.filter((x) => x.inteira);
  const melhor = inteiras.length ? inteiras.reduce((a, b) => (b.ritmo < a.ritmo ? b : a)) : null;
  const passo = 62;
  const c = novaTela(150 + lista.length * passo + 30);
  const p = pincel(c, op);
  p.grade();
  faixa(p, MAIUSC(t("Parciais")), limparNome(D.a.n), 80);
  const temHr = lista.some((x) => x.hr);
  const temCad = lista.some((x) => x.cad);
  lista.forEach((x, i) => {
    const y = 170 + i * passo;
    const cor = x === melhor ? p.acento : BRANCO;
    const kmTxt = Number.isInteger(Math.round(x.km * 10) / 10) ? num(Math.round(x.km)) : num(x.km, 1);
    p.texto(kmTxt, M, y, { tam: 42, peso: 700, cor: p.acento });
    let xx = 170;
    p.texto(MAIUSC(t("Ritmo")), xx, y, { tam: 34, peso: 500, alpha: 0.6 });
    p.texto(relogio(x.ritmo), xx + 92, y, { tam: 42, peso: 700, cor });
    xx = 420;
    if (temHr) {
      p.texto(MAIUSC(t("FC")), xx, y, { tam: 34, peso: 500, alpha: 0.6 });
      p.texto(x.hr ? `${x.hr} BPM` : "–", xx + 44, y, { tam: 42, peso: 700, cor });
      xx = 660;
    }
    if (temCad) {
      p.texto("CAD", xx, y, { tam: 34, peso: 500, alpha: 0.6 });
      p.texto(x.cad ? num(x.cad) : "–", xx + 62, y, { tam: 42, peso: 700, cor });
    }
    if (x.el != null) {
      const metros = Math.round(Math.abs(x.el));
      const w = p.texto(`${num(metros)} M`, LARGURA - M, y, { tam: 36, peso: 600, alinhar: "right", alpha: 0.8 });
      if (metros) p.triangulo(LARGURA - M - w - 22, y - 13, 16, x.el > 0 ? "cima" : "baixo", BRANCO);
    }
  });
  return c;
}

// a caixa das artes de gráfico: título em cima, gráfico no meio, números embaixo
function caixaGrafico(p, y, h, esquerda, direita, rodape) {
  p.caixa(M, y, LARGURA - 2 * M, h, { larg: 2, alpha: 0.85 });
  p.linha([[M, y + 76], [LARGURA - M, y + 76]], { larg: 2, alpha: 0.85, comSombra: false });
  p.linha([[M, y + h - 76], [LARGURA - M, y + h - 76]], { larg: 2, alpha: 0.85, comSombra: false });
  p.texto(MAIUSC(esquerda), M + 24, y + 50, { tam: 34, peso: 600, espaco: 2 });
  if (direita) p.texto(MAIUSC(direita), LARGURA - M - 24, y + 50, { tam: 34, peso: 600, espaco: 2, alinhar: "right", max: 460 });
  const xs = [M + 24, LARGURA / 2, LARGURA - M - 24];
  const al = ["left", "center", "right"];
  rodape.slice(0, 3).forEach(([rot, val], i) => {
    const wr = p.medir(`${MAIUSC(rot)} `, { tam: 30, peso: 500, espaco: 1 });
    const wv = p.medir(MAIUSC(val), { tam: 36, peso: 700 });
    const total = wr + wv;
    const x0 = al[i] === "left" ? xs[i] : al[i] === "center" ? xs[i] - total / 2 : xs[i] - total;
    p.texto(`${MAIUSC(rot)} `, x0, y + h - 26, { tam: 30, peso: 500, espaco: 1, alpha: 0.6 });
    p.texto(MAIUSC(val), x0 + wr, y + h - 26, { tam: 36, peso: 700 });
  });
  return { x: M + 24, y: y + 100, w: LARGURA - 2 * M - 48, h: h - 200 };
}

function figAltimetria(D, op) {
  const s = serieDe(D);
  const c = novaTela(620);
  const p = pincel(c, op);
  p.grade();
  const r = caixaGrafico(p, 60, 520, t("Altimetria e FC"), limparNome(D.a.n), [
    [t("Distância"), distTxt(D.a.m)],
    [t("Subida"), elev(D.a.el || 0)],
    [t("FC média"), D.a.hr ? `${D.a.hr} BPM` : "–"],
  ]);
  const dMax = s.d.at(-1) || 1;
  const x = (d) => r.x + (d / dMax) * (r.w - 110);
  const alts = s.alt.filter((v) => v != null);
  const aMin = Math.min(...alts);
  const aMax = Math.max(aMin + 40, Math.max(...alts));
  const yA = (a) => r.y + r.h - ((a - aMin) / (aMax - aMin)) * r.h * 0.75;
  const ptsA = s.d.map((d, i) => [x(d), yA(s.alt[i] ?? aMin)]);
  p.area(ptsA, r.y + r.h, { cor: p.acento, alpha: 0.75 });
  p.linha(ptsA, { cor: p.acento, larg: 2.5, alpha: 0.95 });
  if (s.hr?.some(Boolean)) {
    const hrs = s.hr.filter(Boolean);
    const hMin = Math.floor((Math.min(...hrs) - 5) / 50) * 50;
    const hMax = Math.ceil((Math.max(...hrs) + 5) / 50) * 50;
    const yH = (h) => r.y + r.h - ((h - hMin) / (hMax - hMin)) * r.h;
    for (let v = hMin; v <= hMax; v += 50) {
      p.linha([[r.x + r.w - 104, yH(v)], [r.x + r.w - 92, yH(v)]], { larg: 2, alpha: 0.8, comSombra: false });
      p.texto(`${v} BPM`, r.x + r.w, yH(v) + 10, { tam: 26, peso: 500, alinhar: "right", alpha: 0.8 });
    }
    const ptsH = s.d.map((d, i) => (s.hr[i] ? [x(d), yH(s.hr[i])] : null)).filter(Boolean);
    p.linha(ptsH, { larg: 2.5 });
    // o pico da FC, como os pontos de passagem nas artes
    const iMax = s.hr.indexOf(Math.max(...hrs));
    const [mx, my] = [x(s.d[iMax]), yH(s.hr[iMax])];
    p.triangulo(mx, my - 18, 14, "cima", BRANCO);
    p.texto(`${MAIUSC(t("FC máxima"))} ${s.hr[iMax]}`, Math.min(mx + 12, r.x + r.w - 260), my - 30, { tam: 28, peso: 600 });
  }
  return c;
}

function figCurvaFc(D, op) {
  const s = serieDe(D);
  const tempos = temposDa(s);
  const c = novaTela(700);
  const p = pincel(c, op);
  p.grade();
  // o nome do treino (sem o nome da pessoa, pedido do Victor) e a data
  const wData = p.texto(dataTxt(D.data), LARGURA - M, 80, { tam: 40, peso: 600, cor: p.acento, espaco: 1.5, alinhar: "right" });
  p.texto(limparNome(D.a.n), M, 80, { tam: 40, peso: 600, cor: p.acento, espaco: 1.5, max: LARGURA - 2 * M - wData - 40 });
  const hrs = s.hr.filter(Boolean);
  const minHr = Math.min(...hrs);
  const r = caixaGrafico(p, 120, 560, t("Frequência cardíaca"), "", [
    [t("FC média"), `${D.a.hr || Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length)} BPM`],
    [t("FC mínima"), `${minHr} BPM`],
    [t("FC máxima"), `${D.a.hrx || Math.max(...hrs)} BPM`],
  ]);
  const tMax = tempos.at(-1) || 1;
  const hMin = Math.floor((minHr - 5) / 50) * 50;
  const hMax = Math.ceil((Math.max(...hrs) + 5) / 50) * 50;
  const x = (tt) => r.x + 4 + (tt / tMax) * (r.w - 8);
  const y = (h) => r.y + r.h - ((h - hMin) / (hMax - hMin)) * r.h;
  // só o topo e o chão da escala, como nas artes: no meio, o rótulo cairia em cima da linha
  p.texto(`${hMax} BPM`, r.x, y(hMax) + 26, { tam: 24, peso: 500, alpha: 0.75 });
  p.texto(`${hMin} BPM`, r.x, y(hMin) - 10, { tam: 24, peso: 500, alpha: 0.75 });
  // marcas de tempo embaixo: de 10 em 10, 15 em 15 ou 30 em 30 min
  const passoMin = [5, 10, 15, 30, 60].find((m) => tMax / 60 / m <= 5) || 60;
  for (let m = 0; m * 60 <= tMax; m += passoMin) p.texto(`${m} MIN`, x(m * 60), r.y + r.h + 4, { tam: 22, peso: 500, alpha: 0.75, alinhar: m ? "center" : "left", base: "top" });
  const pts = s.hr.map((h, i) => (h ? [x(tempos[i]), y(h)] : null)).filter(Boolean);
  p.linha(pts, { cor: p.acento, larg: 3 });
  const iMax = s.hr.indexOf(Math.max(...hrs));
  p.triangulo(x(tempos[iMax]), y(s.hr[iMax]) - 18, 14, "cima", BRANCO);
  p.texto(MAIUSC(t("Pico")), Math.min(x(tempos[iMax]) + 12, r.x + r.w - 80), y(s.hr[iMax]) - 30, { tam: 26, peso: 600 });
  return c;
}

const ZONAS_NOMES = () => [t("zona|Recuperação"), t("zona|Aeróbico"), t("zona|Ritmo"), t("zona|Limiar"), t("zona|Anaeróbico")];
function figZonas(D, op) {
  const s = serieDe(D);
  const tempos = temposDa(s);
  const zonas = D.zonas;
  const tempoZona = zonas.map(() => 0);
  for (let i = 1; i < s.d.length; i++) {
    const h = s.hr[i];
    if (!h) continue;
    const z = zonas.findIndex((zz) => h >= zz.min && (zz.max === -1 || h < zz.max));
    tempoZona[z === -1 ? zonas.length - 1 : z] += tempos[i] - tempos[i - 1];
  }
  const total = tempoZona.reduce((a, b) => a + b, 0) || 1;
  const c = novaTela(250 + zonas.length * 120);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  p.texto(MAIUSC(t("Tempo em cada zona")), M, 170, { tam: 64, peso: 700 });
  const nomes = ZONAS_NOMES();
  zonas.forEach((z, i) => {
    const y = 260 + i * 120;
    const pct = tempoZona[i] / total;
    p.texto(`Z${i + 1}`, M, y + 36, { tam: 48, peso: 700, cor: p.acento });
    p.texto(MAIUSC(nomes[i] || ""), M + 76, y + 14, { tam: 30, peso: 600, espaco: 1 });
    p.texto(z.max === -1 ? `${z.min}+ BPM` : `${z.min}–${z.max} BPM`, M + 76, y + 46, { tam: 24, peso: 500, alpha: 0.65 });
    const bx = 330;
    const bw = 470;
    p.caixa(bx, y + 8, bw, 34, { larg: 0, preencher: BRANCO, alphaFundo: 0.16 });
    if (pct > 0) p.caixa(bx, y + 8, Math.max(4, bw * pct), 34, { larg: 0, preencher: p.acento, alphaFundo: 0.45 + i * 0.13 });
    p.texto(relogio(tempoZona[i]), LARGURA - M, y + 30, { tam: 44, peso: 700, alinhar: "right" });
    p.texto(`${num(pct * 100)}%`, LARGURA - M, y + 62, { tam: 26, peso: 600, alinhar: "right", alpha: 0.75 });
  });
  return c;
}

function figBarras(D, op) {
  const lista = parciais(D);
  const c = novaTela(640);
  const p = pincel(c, op);
  p.grade();
  const inteiras = lista.filter((x) => x.inteira);
  const melhor = inteiras.reduce((a, b) => (b.ritmo < a.ritmo ? b : a), inteiras[0]);
  const pior = inteiras.reduce((a, b) => (b.ritmo > a.ritmo ? b : a), inteiras[0]);
  const r = caixaGrafico(p, 60, 540, t("Ritmo por km"), limparNome(D.a.n), [
    [t("Mais rápido"), `KM ${melhor.i + 1}`],
    [t("Média"), ritmoKm(D.a.s / (D.a.m / 1000))],
    [t("Mais lento"), `KM ${pior.i + 1}`],
  ]);
  const vel = lista.map((x) => 1000 / x.ritmo);
  const vMax = Math.max(...vel);
  const vMin = Math.min(...vel) * 0.86;
  const gap = Math.max(3, Math.min(10, (r.w / lista.length) * 0.22));
  const bw = (r.w - gap * (lista.length - 1)) / lista.length;
  const topo = r.y + 46;
  const altura = r.h - 46 - 30;
  lista.forEach((x, i) => {
    const h = Math.max(6, ((vel[i] - vMin) / (vMax - vMin)) * altura * (x.inteira ? 1 : 0.999));
    const bx = r.x + i * (bw + gap);
    const by = topo + altura - h;
    p.caixa(bx, by, bw, h, { larg: 0, preencher: x === melhor ? p.acento : BRANCO, alphaFundo: x === melhor ? 1 : x.inteira ? 0.72 : 0.4 });
    const rotular = lista.length <= 12 || (i + 1) % 5 === 0 || i === 0;
    if (rotular) p.texto(String(i + 1), bx + bw / 2, topo + altura + 30, { tam: 24, peso: 500, alinhar: "center", alpha: 0.75 });
    if (x === melhor) p.texto(relogio(x.ritmo), bx + bw / 2, by - 12, { tam: 34, peso: 700, cor: p.acento, alinhar: "center" });
  });
  // a média, tracejada
  const vMed = D.a.m / D.a.s;
  const yMed = topo + altura - ((vMed - vMin) / (vMax - vMin)) * altura;
  p.linha([[r.x, yMed], [r.x + r.w, yMed]], { larg: 2, traco: [10, 8], alpha: 0.9 });
  return c;
}

// --------------------------------------------------------------- mapas
// projeta a rota (lat, lng) para caber num retângulo, sem distorcer
function projetar(trechos, caixaR) {
  const pts = trechos.flat();
  const lat0 = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((p) => p[1] * k);
  const ys = pts.map((p) => -p[0]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const esc = Math.min(caixaR.w / (x1 - x0 || 1e-6), caixaR.h / (y1 - y0 || 1e-6));
  const ox = caixaR.x + (caixaR.w - (x1 - x0) * esc) / 2;
  const oy = caixaR.y + (caixaR.h - (y1 - y0) * esc) / 2;
  return ([la, lo]) => [ox + (lo * k - x0) * esc, oy + (-la - y0) * esc];
}
// a rota numa lista só, com a distância acumulada (m) de cada ponto
export function rotaMedida(D) {
  const trechos = trechosRota(D.a.rota);
  const pts = trechos.flat();
  const acum = [0];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const dLat = ((b[0] - a[0]) * Math.PI) / 180;
    const dLng = ((b[1] - a[1]) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    acum.push(acum[i - 1] + 12742000 * Math.asin(Math.sqrt(h)));
  }
  return { trechos, pts, acum, total: acum.at(-1) || 1 };
}
// o ponto da rota em `fracao` (0 a 1) do caminho
function pontoNa(R, fracao) {
  const alvo = Math.min(1, Math.max(0, fracao)) * R.total;
  let i = R.acum.findIndex((a) => a >= alvo);
  if (i <= 0) return R.pts[Math.max(0, i)];
  const u = (alvo - R.acum[i - 1]) / (R.acum[i] - R.acum[i - 1] || 1);
  return [R.pts[i - 1][0] + (R.pts[i][0] - R.pts[i - 1][0]) * u, R.pts[i - 1][1] + (R.pts[i][1] - R.pts[i - 1][1]) * u];
}
const trechoDaRota = (R, de, ate) => {
  const saida = [pontoNa(R, de)];
  R.pts.forEach((pt, i) => {
    const f = R.acum[i] / R.total;
    if (f > de && f < ate) saida.push(pt);
  });
  saida.push(pontoNa(R, ate));
  return saida;
};

// ------------------------------------------------ rótulos fora da rota
// pontos a cada `passo` px ao longo dos trechos: uma caixa que fica entre dois pontos de um trecho reto e
// longo também encosta na linha, e só os pontos da rota não mostrariam isso
function amostrar(trechos, passo = 6) {
  const saida = [];
  for (const tr of trechos) {
    for (let i = 1; i < tr.length; i++) {
      const [a, b] = [tr[i - 1], tr[i]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / passo));
      for (let k = 0; k < n; k++) saida.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    if (tr.length) saida.push(tr.at(-1));
  }
  return saida;
}

// O lugar de um rótulo w×h perto do ponto (px, py): entre 8 direções e várias distâncias, a caixa que não
// encosta na linha (com folga), não encosta em outro rótulo ou marcador e não sai da área; entre as que
// servem, a mais perto do ponto. Sem nenhuma livre, a que menos encosta na linha.
function lugarDoRotulo(px, py, w, h, { linha, ocupados, area, folga = 10, distancias = [22, 50, 90, 140, 200, 270] }) {
  const dirs = [[1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]];
  let melhor = null;
  for (const d of distancias) {
    for (const [dx, dy] of dirs) {
      const x = dx > 0 ? px + d : dx < 0 ? px - d - w : px - w / 2;
      const y = dy > 0 ? py + d : dy < 0 ? py - d - h : py - h / 2;
      if (x < area.x || y < area.y || x + w > area.x + area.w || y + h > area.y + area.h) continue;
      let naLinha = 0;
      for (const [qx, qy] of linha) if (qx > x - folga && qx < x + w + folga && qy > y - folga && qy < y + h + folga) naLinha++;
      const emOutro = ocupados.some((o) => x < o.x + o.w + 10 && o.x < x + w + 10 && y < o.y + o.h + 10 && o.y < y + h + 10);
      const custo = (emOutro ? 1e7 : 0) + naLinha * 1000 + d;
      if (!melhor || custo < melhor.custo) melhor = { x, y, w, h, dx, dy, d, custo };
    }
  }
  return melhor;
}

// a linha fina do ponto até a borda mais perto do rótulo (quando o rótulo ficou longe)
function guia(p, px, py, b, cor = BRANCO) {
  const qx = Math.min(Math.max(px, b.x), b.x + b.w);
  const qy = Math.min(Math.max(py, b.y), b.y + b.h);
  if (Math.hypot(qx - px, qy - py) > 34) p.linha([[px, py], [qx, qy]], { cor, larg: 2, alpha: 0.75 });
}

const caixaDoPonto = (x, y, r) => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r });

function figRotaMarcos(D, op) {
  const R = rotaMedida(D);
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  p.texto(dataTxt(D.data), M + 70, 150, { tam: 40, peso: 600, cor: p.acento, espaco: 1.5 });
  const nome = limparNome(D.a.n);
  p.texto(nome, M + 70, 214, { tam: 66, peso: 700, cor: p.acento, espaco: 1.5, max: LARGURA - 2 * M - 140 });
  const proj = projetar(R.trechos, { x: 150, y: 300, w: 780, h: 940 });
  const trechos = R.trechos.map((tr) => tr.map(proj));
  for (const tr of trechos) p.linha(tr, { larg: 4 });
  const linha = amostrar(trechos);
  // marcos: de N em N km, com o tempo de prova em cada um (pelas parciais)
  const lista = parciais(D);
  const km = D.a.m / 1000;
  const N = [1, 2, 5, 10, 20].find((n) => km / n <= 6) || 20;
  let acumS = 0;
  const tempoAte = [];
  for (const x of lista) {
    acumS += x.s;
    tempoAte.push(acumS);
  }
  const marcos = [];
  for (let k = N; k < km - N * 0.4; k += N) {
    const [mx, my] = proj(pontoNa(R, (k * 1000) / D.a.m));
    marcos.push({ k, x: mx, y: my, tempo: tempoAte[k - 1], caixa: caixaDoPonto(mx, my, 24) });
  }
  const ini = proj(R.pts[0]);
  const fim = proj(R.pts.at(-1));
  const juntas = Math.hypot(ini[0] - fim[0], ini[1] - fim[1]) < 40;
  const cIni = caixaDoPonto(ini[0], ini[1], 12);
  const cFim = caixaDoPonto(fim[0], fim[1], 12);
  // os pontos primeiro (cada rótulo desvia dos pontos dos outros), depois cada rótulo no lugar livre mais perto
  const ocupados = [...marcos.map((m) => m.caixa), cIni, ...(juntas ? [] : [cFim])];
  const area = { x: 20, y: 250, w: LARGURA - 40, h: 1350 - 270 };
  const distancias = [30, 60, 100, 150, 210, 280];
  const desenhos = [];
  for (const m of marcos) {
    const l1 = `KM ${m.k}`;
    const l2 = m.tempo ? relogio(m.tempo) : "";
    const w = Math.max(p.medir(l1, { tam: 44, peso: 700 }), l2 ? p.medir(l2, { tam: 36, peso: 500 }) : 0) + 4;
    const b = lugarDoRotulo(m.x, m.y, w, l2 ? 84 : 44, { linha, ocupados: ocupados.filter((o) => o !== m.caixa), area, folga: 12, distancias });
    if (!b) continue;
    ocupados.push(b);
    desenhos.push(() => {
      guia(p, m.x, m.y, b, p.acento);
      const al = b.dx < 0 ? "right" : b.dx > 0 ? "left" : "center";
      const tx = al === "right" ? b.x + b.w : al === "left" ? b.x : b.x + b.w / 2;
      p.texto(l1, tx, b.y + 38, { tam: 44, peso: 700, cor: p.acento, alinhar: al });
      if (l2) p.texto(l2, tx, b.y + 78, { tam: 36, peso: 500, cor: p.acento, alinhar: al });
    });
  }
  const pontas = juntas ? [[ini, t("Largada e chegada"), cIni]] : [[ini, t("Largada"), cIni], [fim, t("Chegada"), cFim]];
  for (const [[x, y], rot, propria] of pontas) {
    const txt = MAIUSC(rot);
    const b = lugarDoRotulo(x, y, p.medir(txt, { tam: 26, peso: 600 }) + 4, 28, { linha, ocupados: ocupados.filter((o) => o !== propria), area, folga: 10, distancias: [16, 40, 80, 130, 190] });
    if (!b) continue;
    ocupados.push(b);
    desenhos.push(() => {
      guia(p, x, y, b);
      const al = b.dx < 0 ? "right" : b.dx > 0 ? "left" : "center";
      p.texto(txt, al === "right" ? b.x + b.w : al === "left" ? b.x : b.x + b.w / 2, b.y + 24, { tam: 26, peso: 600, alinhar: al });
    });
  }
  // desenha as guias e os textos, e por cima os pontos
  desenhos.forEach((f) => f());
  for (const m of marcos) {
    p.linha([[m.x - 22, m.y], [m.x + 22, m.y]], { cor: p.acento, larg: 3 });
    p.bola(m.x, m.y, 12);
  }
  p.bola(ini[0], ini[1], 7, { cor: BRANCO });
  if (!juntas) p.bola(fim[0], fim[1], 7, { cor: BRANCO });
  return c;
}

// o melhor trecho: o km mais rápido (ou os 5 km mais rápidos, num treino longo)
function melhorTrecho(D) {
  const lista = parciais(D).filter((x) => x.inteira);
  if (!lista.length) return null;
  const n = D.a.m >= 15000 && lista.length >= 6 ? 5 : 1;
  let melhor = null;
  for (let i = 0; i + n <= lista.length; i++) {
    const g = lista.slice(i, i + n);
    const sec = g.reduce((a, x) => a + x.s, 0);
    const m = g.reduce((a, x) => a + x.m, 0);
    if (!melhor || sec / m < melhor.s / melhor.m) melhor = { de: i, ate: i + n, s: sec, m };
  }
  return { ...melhor, n };
}

function figMelhorTrecho(D, op) {
  const B = melhorTrecho(D);
  const R = rotaMedida(D);
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  // a frase de cima: onde o melhor trecho caiu na corrida
  const total = parciais(D).filter((x) => x.inteira).length;
  const terco = (B.de + B.ate) / 2 / Math.max(1, total);
  const frase = B.n === 1
    ? terco > 0.66 ? t("Terminou mais forte: o km mais rápido foi o {k}º.", { k: B.de + 1 }) : terco < 0.34 ? t("Saiu forte: o km mais rápido foi o {k}º.", { k: B.de + 1 }) : t("O km mais rápido foi o {k}º, no meio do treino.", { k: B.de + 1 })
    : terco > 0.6 ? t("Terminou mais forte: os 5 km mais rápidos foram do km {a} ao {b}.", { a: B.de, b: B.ate }) : t("Os 5 km mais rápidos foram do km {a} ao {b}.", { a: B.de, b: B.ate });
  p.texto(limparNome(D.a.n), M, 110, { tam: 38, peso: 600, cor: p.acento, espaco: 3, max: LARGURA - 2 * M });
  p.texto(MAIUSC(frase), M, 162, { tam: 38, peso: 600, cor: p.acento, espaco: 3, max: LARGURA - 2 * M });
  const proj = projetar(R.trechos, { x: 90, y: 300, w: 440, h: 960 });
  for (const tr of R.trechos) p.linha(tr.map(proj), { larg: 4, alpha: 0.45 });
  const de = (B.de * 1000) / D.a.m;
  const ate = (B.ate * 1000) / D.a.m;
  p.linha(trechoDaRota(R, de, ate).map(proj), { cor: p.acento, larg: 7 });
  const [ax, ay] = proj(pontoNa(R, de));
  const [bx, by] = proj(pontoNa(R, ate));
  p.quadrado(ax, ay, 20);
  p.quadrado(bx, by, 20);
  const rotuloPonta = (x, y, km) => {
    const dir = x < 300;
    p.texto(`KM ${km}`, dir ? x + 24 : x - 24, y - 6, { tam: 30, peso: 600, cor: p.acento, alinhar: dir ? "left" : "right" });
  };
  rotuloPonta(ax, ay, B.de);
  rotuloPonta(bx, by, B.ate);
  // os números à direita
  const media = D.a.s / (D.a.m / 1000);
  const ritmoB = B.s / (B.m / 1000);
  const x0 = 600;
  p.texto(MAIUSC(B.n === 1 ? t("Km mais rápido") : t("5 km mais rápidos")), x0, 690, { tam: 32, peso: 600, cor: p.acento, espaco: 2 });
  p.texto(B.n === 1 ? relogio(B.s) : relogio(B.s), x0, 770, { tam: 84, peso: 700 });
  p.texto(ritmoKm(ritmoB), x0, 820, { tam: 34, peso: 600, alpha: 0.85 });
  p.texto(MAIUSC(t("Média do treino")), x0, 900, { tam: 32, peso: 600, cor: p.acento, espaco: 2 });
  p.texto(ritmoKm(media), x0, 960, { tam: 64, peso: 700 });
  const ganho = media - ritmoB;
  p.seta(x0, 1040, x0 + 70);
  p.triangulo(x0 + 110, 1028, 18, "cima", "#3BD16F");
  p.texto(relogio(ganho), x0 + 126, 1062, { tam: 76, peso: 700 });
  p.texto(MAIUSC(t("Mais rápido por km")), x0 + 126, 1104, { tam: 30, peso: 600, cor: p.acento, espaco: 2 });
  return c;
}

function figEsforcos(D, op) {
  const lista = (D.a.esforcos || []).filter((e) => e.t);
  const passo = 76;
  const c = novaTela(170 + lista.length * passo + 20);
  const p = pincel(c, op);
  p.grade();
  faixa(p, MAIUSC(t("Melhores esforços")), limparNome(D.a.n), 80);
  lista.forEach((e, i) => {
    const y = 180 + i * passo;
    const nome = MAIUSC(NOMES_ESFORCO[e.nome] || e.nome);
    const destaque = e.pr === 1;
    p.texto(nome, M, y, { tam: 42, peso: 700, cor: p.acento, max: 240 });
    p.texto(relogio(e.t), 330, y, { tam: 48, peso: 700, cor: destaque ? p.acento : BRANCO });
    p.texto(ritmoKm(e.t / (e.dist / 1000)), 520, y, { tam: 36, peso: 500, alpha: 0.75 });
    if (e.pr) {
      const selo = e.pr === 1 ? MAIUSC(t("Recorde")) : MAIUSC(t("{n}º melhor", { n: e.pr }));
      const w = p.medir(selo, { tam: 30, peso: 700, espaco: 1.5 });
      p.caixa(LARGURA - M - w - 20, y - 34, w + 20, 44, { larg: e.pr === 1 ? 0 : 2, cor: p.acento, preencher: e.pr === 1 ? p.acento : null, alphaFundo: 1, alpha: 0.9 });
      p.texto(selo, LARGURA - M - 10, y, { tam: 30, peso: 700, espaco: 1.5, alinhar: "right", cor: e.pr === 1 ? "#111111" : p.acento });
    }
  });
  return c;
}

// --------------------------------------------------------- antes e agora
const COMUNS = new Set(["corrida", "da", "de", "do", "dos", "das", "e", "a", "o", "em", "the", "run", "race", "prova", "primeira",
  "segunda", "ano", "edicao", "meia", "maratona", "half", "marathon", "km", "k", "internacional", "international"]);
const palavras = (nome) => new Set(semAcento(nome).replace(/[^a-z\s]/g, " ").split(/\s+/).filter((x) => x.length > 1 && !COMUNS.has(x)));

// a edição anterior da mesma prova (o mesmo critério da página Provas, com distância bem parecida)
export function edicaoAnterior(a, data, corridas) {
  if (!a.prova) return null;
  const pp = palavras(a.n);
  const candidatas = corridas.filter((b) => {
    if (!b.prova || b.id === a.id || b.data.getFullYear() >= data.getFullYear()) return false;
    const pb = palavras(b.n);
    const comum = [...pp].filter((x) => pb.has(x)).length;
    const jaccard = comum / (new Set([...pp, ...pb]).size || 1);
    const meses = Math.abs(b.data.getMonth() - data.getMonth());
    return pp.size && jaccard >= 0.5 && Math.min(meses, 12 - meses) <= 1 && Math.min(a.m, b.m) / Math.max(a.m, b.m) >= 0.9;
  });
  return candidatas.sort((x, y) => y.data - x.data)[0] || null;
}

// recordes batidos neste treino e o recorde que existia antes (evolucao.json)
function recordesBatidos(D) {
  return recordesDoTreino(D).filter((r) => r.antes).map((r) => ({ nome: r.nome, agora: r.t, antes: r.antes[0] }));
}

function figAntesAgora(D, op) {
  const B = D.anterior;
  if (B) {
    const tA = B.e || B.s;
    const tB = D.a.e || D.a.s;
    const linhas = [
      [t("Tempo"), relogio(tA), relogio(tB)],
      [t("Ritmo"), ritmoTxt(ritmoDe(B.m, tA)), ritmoTxt(ritmoDe(D.a.m, tB))],
      B.hr && D.a.hr ? [t("FC média"), `${B.hr} BPM`, `${D.a.hr} BPM`] : null,
      B.cad && D.a.cad ? [t("Cadência"), `${Math.round(B.cad * 2)} PPM`, `${Math.round(D.a.cad * 2)} PPM`] : null,
    ].filter(Boolean);
    const c = novaTela(400 + linhas.length * 120 + 150);
    const p = pincel(c, op);
    p.grade();
    p.texto(MAIUSC(t("Antes e agora")), M, 110, { tam: 34, peso: 600, espaco: 1 });
    p.texto(limparNome(D.a.n), M, 170, { tam: 54, peso: 600, cor: p.acento, espaco: 3, max: LARGURA - 2 * M });
    const xA = 330;
    const xB = 730;
    p.texto(String(B.data.getFullYear()), xA, 300, { tam: 40, peso: 600, alpha: 0.85 });
    p.texto(String(D.data.getFullYear()), xB, 300, { tam: 40, peso: 600, alpha: 0.85 });
    linhas.forEach(([rot, a, b], i) => {
      const y = 400 + i * 120;
      p.texto(MAIUSC(rot), M, y, { tam: 30, peso: 600, cor: p.acento, espaco: 2 });
      p.texto(MAIUSC(a), xA, y, { tam: 72, peso: 700, alpha: 0.75 });
      p.texto(MAIUSC(b), xB, y, { tam: 72, peso: 700 });
    });
    p.seta(xA + 290, 400 + ((linhas.length - 1) * 120) / 2 - 20, xB - 40);
    const dif = tA - tB;
    const yF = 400 + linhas.length * 120 + 40;
    p.triangulo(xB + 10, yF - 26, 22, dif >= 0 ? "cima" : "baixo", dif >= 0 ? "#3BD16F" : VERMELHO);
    p.texto(relogio(Math.abs(dif)), xB + 34, yF, { tam: 84, peso: 700 });
    p.texto(MAIUSC(dif >= 0 ? t("Mais rápido") : t("Mais lento")), xB + 34, yF + 44, { tam: 32, peso: 600, cor: p.acento, espaco: 2 });
    return c;
  }
  const lista = recordesBatidos(D);
  const c = novaTela(330 + lista.length * 130);
  const p = pincel(c, op);
  p.grade();
  p.texto(MAIUSC(t("Recordes batidos")), M, 110, { tam: 34, peso: 600, espaco: 1 });
  p.texto(limparNome(D.a.n), M, 170, { tam: 54, peso: 600, cor: p.acento, espaco: 3, max: LARGURA - 2 * M });
  p.texto(MAIUSC(t("Antes")), 330, 260, { tam: 30, peso: 600, alpha: 0.75, espaco: 2 });
  p.texto(MAIUSC(t("Agora")), 600, 260, { tam: 30, peso: 600, alpha: 0.75, espaco: 2 });
  lista.forEach((r, i) => {
    const y = 360 + i * 130;
    p.texto(MAIUSC(NOMES_ESFORCO[r.nome] || r.nome), M, y, { tam: 48, peso: 700, cor: p.acento, max: 260 });
    p.texto(relogio(r.antes), 330, y, { tam: 64, peso: 700, alpha: 0.7 });
    p.texto(relogio(r.agora), 600, y, { tam: 64, peso: 700 });
    p.triangulo(850, y - 22, 18, "cima", "#3BD16F");
    p.texto(relogio(r.antes - r.agora), 870, y, { tam: 56, peso: 700 });
  });
  return c;
}

function figCadenciaPotencia(D, op) {
  const s = D.x.serie;
  const c = novaTela(900);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  const blocos = [
    { titulo: t("Cadência"), dados: s.cad.map((v) => (v ? v * 2 : null)), cor: p.acento, valores: [[t("Média"), `${Math.round((D.a.cad || 0) * 2)} PPM`], [t("Máxima"), `${Math.round((D.x.cad_max || 0) * 2)} PPM`]] },
    { titulo: t("Potência"), dados: s.w, cor: BRANCO, valores: [[t("Média"), `${D.a.w || "–"} W`], [t("Ponderada"), `${D.x.w_ponderada || "–"} W`], [t("Máxima"), `${D.x.w_max || "–"} W`]] },
  ];
  blocos.forEach((b, i) => {
    const y = 130 + i * 380;
    p.caixa(M, y, LARGURA - 2 * M, 340, { larg: 2, alpha: 0.85 });
    p.texto(MAIUSC(b.titulo), M + 24, y + 52, { tam: 36, peso: 600, espaco: 2 });
    let xx = LARGURA - M - 24;
    for (const [rot, val] of [...b.valores].reverse()) {
      const wv = p.texto(val, xx, y + 52, { tam: 40, peso: 700, alinhar: "right" });
      const wr = p.texto(`${MAIUSC(rot)} `, xx - wv - 6, y + 52, { tam: 26, peso: 500, alinhar: "right", alpha: 0.6, espaco: 1 });
      xx -= wv + wr + 34;
    }
    // o gráfico: média móvel de 5 pontos (a cadência vem em números inteiros e ficaria em degraus) e
    // sem os 2% mais altos e mais baixos, para um pico não achatar tudo
    b.dados = b.dados.map((v, j) => {
      if (!v) return null;
      const janela = b.dados.slice(Math.max(0, j - 2), j + 3).filter(Boolean);
      return janela.reduce((a, z) => a + z, 0) / janela.length;
    });
    const vals = b.dados.filter(Boolean).sort((a, z) => a - z);
    const lo = vals[Math.floor(vals.length * 0.02)];
    const hi = vals[Math.floor(vals.length * 0.98)];
    const r = { x: M + 24, y: y + 90, w: LARGURA - 2 * M - 48, h: 220 };
    const dMax = s.d.at(-1) || 1;
    const pts = s.d.map((d, j) => (b.dados[j] ? [r.x + (d / dMax) * r.w, r.y + r.h - ((Math.min(hi, Math.max(lo, b.dados[j])) - lo) / (hi - lo || 1)) * r.h] : null)).filter(Boolean);
    p.linha(pts, { cor: b.cor, larg: 2.5 });
  });
  return c;
}

function figCondicoes(D, op) {
  const itens = [
    { valor: hora(D.data), rotulo: t("Saída") },
    MEDIDAS.temperatura(D),
    D.a.lugar?.cidade ? { valor: D.a.lugar.cidade, rotulo: t("Cidade") } : null,
    D.tenis ? { valor: D.tenis, rotulo: t("Tênis") } : null,
    D.a.ap ? { valor: D.a.ap, rotulo: t("Relógio") } : null,
    MEDIDAS.calorias(D),
  ].filter(Boolean).slice(0, 4);
  const c = novaTela(150 + Math.ceil(itens.length / 2) * 196);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  itens.forEach((med, i) => {
    const y = 225 + Math.floor(i / 2) * 196;
    numero(p, med, i % 2 ? LARGURA - M : M, y, i % 2 ? "right" : "left", { tam: 96, max: 470 });
  });
  return c;
}

// ------------------------------------------------------- as 5 figuras novas
// um triângulo para baixo com nome e número ao lado, como os pontos de passagem das artes
function marcador(p, x, y, nome, valor, lado = "direita") {
  p.triangulo(x, y - 22, 26, "baixo", p.acento);
  const dir = lado === "direita";
  const tx = dir ? x + 28 : x - 28;
  p.texto(MAIUSC(nome), tx, y - 26, { tam: 30, peso: 600, espaco: 1.5, alinhar: dir ? "left" : "right" });
  p.texto(valor, tx, y + 8, { tam: 26, peso: 500, alpha: 0.8, alinhar: dir ? "left" : "right" });
}

// "Dados do percurso": a tabela de cima e o perfil de altimetria enchendo a parte de baixo
function figDadosPercurso(D, op) {
  const s = serieDe(D);
  const alts = s.alt.filter((v) => v != null);
  const aMin = D.x?.alt_min ?? Math.min(...alts);
  const aMax = D.x?.alt_max ?? Math.max(...alts);
  const linhas = [
    [t("Distância total"), distTxt(D.a.m)],
    [t("Tempo"), relogio(tempoDe(D.a))],
    [t("Subida acumulada"), MAIUSC(elev(D.a.el || 0))],
    [t("Altitude mínima"), MAIUSC(elev(aMin))],
    [t("Altitude máxima"), MAIUSC(elev(aMax))],
  ];
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  const x0 = 150;
  const x1 = LARGURA - 150;
  p.texto(MAIUSC(t("Dados do percurso")), x0, 84, { tam: 32, peso: 500, espaco: 2 });
  p.texto(limparNome(D.a.n), x1, 84, { tam: 32, peso: 600, cor: p.acento, espaco: 2, alinhar: "right", max: 440 });
  p.texto(dataTxt(D.data), x1, 124, { tam: 30, peso: 500, alpha: 0.6, espaco: 2, alinhar: "right" });
  let y = 160;
  for (const [rot, val] of linhas) {
    p.linha([[x0, y], [x1, y]], { larg: 1.5, alpha: 0.55, comSombra: false });
    p.texto(MAIUSC(rot), x0, y + 50, { tam: 32, peso: 500, espaco: 2 });
    p.texto(val, x1, y + 50, { tam: 32, peso: 500, espaco: 2, alinhar: "right" });
    y += 76;
  }
  // o perfil: de ponta a ponta, sem margem, como nas artes
  const base = c.height;
  const topo = 880;
  const dMax = s.d.at(-1) || 1;
  const x = (d) => (d / dMax) * LARGURA;
  const hi = Math.max(aMax, aMin + 30);
  const yA = (a) => base - 60 - ((a - aMin) / (hi - aMin)) * (base - 60 - topo);
  const pts = s.d.map((d, i) => [x(d), yA(s.alt[i] ?? aMin)]);
  p.area([[0, pts[0][1]], ...pts, [LARGURA, pts.at(-1)[1]]], base, { cor: p.acento, alpha: 1 });
  p.linha(pts, { cor: p.acento, larg: 3 });
  // a largada e o ponto mais alto
  const R = D.a.rota ? rotaMedida(D) : null;
  const juntas = R && Math.hypot(R.pts[0][0] - R.pts.at(-1)[0], R.pts[0][1] - R.pts.at(-1)[1]) < 0.003;
  marcador(p, 36, pts[0][1] - 18, juntas ? t("Largada e chegada") : t("Largada"), MAIUSC(elev(s.alt.find((v) => v != null))));
  // o ponto mais alto: o lugar vem da série; o número, o mesmo da tabela (o do Strava)
  const iMax = s.alt.indexOf(Math.max(...alts));
  const xm = x(s.d[iMax]);
  if (xm > 260) marcador(p, Math.min(xm, LARGURA - 24), pts[iMax][1] - 18, t("Ponto mais alto"), MAIUSC(elev(aMax)), xm > LARGURA - 300 ? "esquerda" : "direita");
  return c;
}

// "Últimos 30 dias": os km de cada dia até o treino, contra os 30 dias antes disso
function figUltimos30(D, op) {
  const grupo = grupoDe(D.a.t);
  const fim = new Date(D.data.getFullYear(), D.data.getMonth(), D.data.getDate());
  const dia = (n) => new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() - n);
  const kmDia = new Map();
  for (const a of D.atividades) if (a.grupo === grupo) kmDia.set(a.dia, (kmDia.get(a.dia) || 0) + a.m / 1000);
  const dias = Array.from({ length: 30 }, (_, i) => dia(29 - i));
  const valores = dias.map((d) => kmDia.get(chaveDia(d)) || 0);
  const total = valores.reduce((a, b) => a + b, 0);
  const antes = Array.from({ length: 30 }, (_, i) => kmDia.get(chaveDia(dia(30 + i))) || 0).reduce((a, b) => a + b, 0);
  const c = novaTela(820);
  const p = pincel(c, op);
  p.grade();
  p.texto(MAIUSC(grupo === "corrida" ? t("Corrida em 30 dias") : t("Treino em 30 dias")), M, 84, { tam: 40, peso: 700, espaco: 1 });
  const bloco = (x, rotulo, valor, seta) => {
    p.texto(rotulo, x, 150, { tam: 32, peso: 500, alpha: 0.9 });
    const w = p.texto(num(distValor(valor * 1000)), x, 262, { tam: 120, peso: 700 });
    const wu = p.texto(U(), x + w + 8, 262, { tam: 48, peso: 600 });
    if (seta) {
      const sx = x + w + wu + 40;
      const cima = seta === "cima";
      p.linha([[sx, cima ? 258 : 190], [sx, cima ? 190 : 258]], { larg: 7 });
      p.linha([[sx - 20, cima ? 210 : 238], [sx, cima ? 190 : 258], [sx + 20, cima ? 210 : 238]], { larg: 7 });
    }
  };
  bloco(M, t("Últimos 30 dias"), total, Math.abs(total - antes) < 0.5 ? null : total > antes ? "cima" : "baixo");
  bloco(560, t("30 dias anteriores"), antes, null);
  // as barras, uma por dia; o dia do treino fica em branco
  const r = { x: M, y: 340, w: 860, h: 360 };
  const maxKm = Math.max(10, ...valores);
  const passoEixo = maxKm > 30 ? 10 : 5;
  const topoEixo = Math.ceil(maxKm / passoEixo) * passoEixo;
  const yV = (v) => r.y + r.h - (v / topoEixo) * r.h;
  for (let v = 0; v <= topoEixo; v += passoEixo * (topoEixo / passoEixo > 4 ? 2 : 1)) {
    p.texto(`${num(distValor(v * 1000))} ${U()}`, r.x + r.w + 24, yV(v) + 10, { tam: 26, peso: 500, alpha: 0.85 });
  }
  const gap = 8;
  const bw = (r.w - gap * 29) / 30;
  valores.forEach((v, i) => {
    if (v <= 0) return;
    const bx = r.x + i * (bw + gap);
    const by = yV(v);
    const ehHoje = i === 29;
    const g = p.ctx.createLinearGradient(0, by, 0, r.y + r.h);
    g.addColorStop(0, ehHoje ? BRANCO : p.acento);
    g.addColorStop(1, ehHoje ? "rgba(255,255,255,0.35)" : `${p.acento}55`);
    p.ctx.save();
    p.ctx.fillStyle = g;
    p.ctx.fillRect(bx, by, bw, r.y + r.h - by);
    p.ctx.restore();
  });
  for (let i = 0; i < 30; i += 7) p.texto(MAIUSC(dataCurta(dias[i])), r.x + i * (bw + gap) + bw / 2, r.y + r.h + 46, { tam: 28, peso: 500, alinhar: "center", alpha: 0.9 });
  return c;
}

// ---------------------------------------------- rotas giradas e encaixadas
// A rota em metros (x para o leste, y para o sul), girada por `ang` e encaixada na caixa sem distorcer.
// Devolve os trechos em pixels e a função que leva um ponto (lat, lng) para a figura.
export function rotaNaCaixa(R, caixa, ang = 0) {
  const lat0 = R.pts.reduce((a, q) => a + q[0], 0) / R.pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const [co, se] = [Math.cos(ang), Math.sin(ang)];
  const f0 = ([la, lo]) => {
    const x = lo * k * 111320;
    const y = -la * 110540;
    return [x * co - y * se, x * se + y * co];
  };
  const todos = R.pts.map(f0);
  const xs = todos.map((q) => q[0]);
  const ys = todos.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const esc = Math.min(caixa.w / (x1 - x0 || 1), caixa.h / (y1 - y0 || 1));
  const ox = caixa.x + (caixa.w - (x1 - x0) * esc) / 2;
  const oy = caixa.y + (caixa.h - (y1 - y0) * esc) / 2;
  const fn = (q) => {
    const [x, y] = f0(q);
    return [ox + (x - x0) * esc, oy + (y - y0) * esc];
  };
  return { fn, trechos: R.trechos.map((tr) => tr.map(fn)), esc };
}
// o giro (de 5 em 5 graus) em que a rota fica maior dentro da caixa
export function anguloQueEncaixa(R, caixa) {
  let melhor = { ang: 0, esc: 0 };
  for (let g = 0; g < 180; g += 5) {
    const ang = (g * Math.PI) / 180;
    const { esc } = rotaNaCaixa(R, caixa, ang);
    if (esc > melhor.esc * 1.02) melhor = { ang, esc };
  }
  return melhor.ang;
}
// o giro que deixa a rota em pé: da largada (em cima) para a chegada (embaixo); numa volta, o eixo mais longo
function anguloEmPe(R) {
  const lat0 = R.pts[0][0];
  const k = Math.cos((lat0 * Math.PI) / 180);
  const pl = R.pts.map(([la, lo]) => [lo * k * 111320, -la * 110540]);
  const [a, b] = [pl[0], pl.at(-1)];
  const reta = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (reta > R.total * 0.25) return Math.PI / 2 - Math.atan2(b[1] - a[1], b[0] - a[0]);
  const mx = pl.reduce((s, q) => s + q[0], 0) / pl.length;
  const my = pl.reduce((s, q) => s + q[1], 0) / pl.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of pl) {
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
    sxy += (x - mx) * (y - my);
  }
  return Math.PI / 2 - 0.5 * Math.atan2(2 * sxy, sxx - syy);
}
const voltaFechada = (R) => Math.hypot(R.pts[0][0] - R.pts.at(-1)[0], R.pts[0][1] - R.pts.at(-1)[1]) < 0.003;

// o alvo vermelho das artes ("START LINE", "FINISH")
function alvo(p, x, y, rotulo, lado = "direita") {
  p.bola(x, y, 10, { cor: VERMELHO });
  p.linha([[x - 17, y], [x - 12, y]], { cor: VERMELHO, larg: 2.5 });
  p.linha([[x + 12, y], [x + 17, y]], { cor: VERMELHO, larg: 2.5 });
  p.linha([[x, y - 17], [x, y - 12]], { cor: VERMELHO, larg: 2.5 });
  p.linha([[x, y + 12], [x, y + 17]], { cor: VERMELHO, larg: 2.5 });
  const dir = lado === "direita";
  p.texto(MAIUSC(rotulo), dir ? x + 28 : x - 28, y + 10, { tam: 28, peso: 500, espaco: 1.5, alinhar: dir ? "left" : "right" });
}

// descida: o Strava só dá a subida; pela altitude da largada e da chegada, descida = subida − (fim − começo)
function descida(D) {
  const alts = serieDe(D)?.alt?.filter((v) => v != null);
  if (!alts?.length || D.a.el == null) return null;
  return Math.max(0, D.a.el - (alts.at(-1) - alts[0]));
}
const melhorKm = (D) => {
  const inteiras = parciais(D).filter((x) => x.inteira);
  return inteiras.length ? inteiras.reduce((a, b) => (b.ritmo < a.ritmo ? b : a)) : null;
};

// linhas "RÓTULO valor" (o rótulo apagado, o valor branco), como nas artes da Coros
function listaDeNumeros(p, linhas, x, y, { alinhar = "left", passo = 50, tam = 34 } = {}) {
  linhas.forEach(([rot, val, destaque], i) => {
    const yy = y + i * passo;
    const r = MAIUSC(rot);
    const wr = p.medir(`${r}  `, { tam, peso: 500, espaco: 1 });
    const wv = p.medir(val, { tam, peso: 600 });
    const x0 = alinhar === "left" ? x : x - wr - wv;
    p.texto(r, x0, yy, { tam, peso: 500, espaco: 1, alpha: destaque ? 1 : 0.55, cor: destaque ? p.acento : BRANCO });
    p.texto(val, x0 + wr, yy, { tam, peso: 600, cor: destaque ? p.acento : BRANCO });
  });
}

// a altimetria em linha fina, com um ponto marcado (a altitude máxima ou a mínima) por uma linha pontilhada
function perfilFino(p, D, caixa, marcar = "max") {
  const s = serieDe(D);
  const alts = s.alt.filter((v) => v != null);
  const lo = Math.min(...alts);
  const hi = Math.max(lo + 30, Math.max(...alts));
  const dMax = s.d.at(-1) || 1;
  const pts = s.d.map((d, i) => [caixa.x + (d / dMax) * caixa.w, caixa.y + caixa.h - (((s.alt[i] ?? lo) - lo) / (hi - lo)) * caixa.h]);
  p.linha(pts, { cor: p.acento, larg: 2.5 });
  const alvoAlt = marcar === "max" ? Math.max(...alts) : lo;
  const i = s.alt.indexOf(alvoAlt);
  const [mx, my] = pts[i];
  const yRot = Math.min(my - 70, caixa.y - 30);
  p.linha([[mx, my - 6], [mx, yRot + 10]], { cor: p.acento, larg: 2, traco: [2, 6], comSombra: false });
  p.triangulo(mx, yRot + 4, 12, "baixo", p.acento);
  const texto = marcar === "max" ? t("Altitude máxima: {v}", { v: MAIUSC(elev(D.x?.alt_max ?? alvoAlt)) }) : t("Altitude mínima: {v}", { v: MAIUSC(elev(D.x?.alt_min ?? alvoAlt)) });
  const dir = mx < LARGURA - 360;
  p.texto(MAIUSC(texto), dir ? mx + 16 : mx - 16, yRot + 12, { tam: 26, peso: 500, cor: p.acento, espaco: 1, alinhar: dir ? "left" : "right" });
}

// a cor de um trecho, com u de 0 (o mais lento) a 1 (o mais rápido): branco apagado, branco, destaque
function corDoRitmo(acento, u) {
  if (u < 0.5) return `rgba(255,255,255,${(0.22 + (u / 0.5) * 0.68).toFixed(2)})`;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(acento.slice(i, i + 2), 16));
  const e = (u - 0.5) / 0.5;
  const m = (a, z) => Math.round(a + (z - a) * e);
  return `rgba(${m(255, r)},${m(255, g)},${m(255, b)},${(0.9 + 0.1 * e).toFixed(2)})`;
}

// "Rota pelo ritmo": a rota girada para ocupar a figura, cada trecho pintado pela posição do seu ritmo
// entre todos os do treino; o km mais rápido e o mais lento marcados; a escala com o ritmo de cada marca
function figRotaRitmo(D, op) {
  const R = rotaMedida(D);
  const s = serieDe(D);
  const vel = s.v.map((v, i) => {
    const janela = s.v.slice(Math.max(0, i - 2), i + 3).filter((x) => x > 0.8);
    return janela.length ? janela.reduce((a, b) => a + b, 0) / janela.length : null;
  });
  const ordem = vel.filter(Boolean).sort((a, b) => a - b);
  const quantil = (q) => ordem[Math.min(ordem.length - 1, Math.floor(q * ordem.length))];
  const posicao = (v) => {
    let a = 0;
    let z = ordem.length;
    while (a < z) {
      const m = (a + z) >> 1;
      if (ordem[m] < v) a = m + 1;
      else z = m;
    }
    return a / Math.max(1, ordem.length - 1);
  };
  let j = 0;
  const velEm = (d) => {
    while (j < s.d.length - 1 && s.d[j + 1] <= d) j++;
    return vel[j] ?? vel.find(Boolean);
  };
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  p.texto(dataTxt(D.data), M, 92, { tam: 34, peso: 600, cor: p.acento, espaco: 2 });
  p.texto(limparNome(D.a.n), M, 150, { tam: 56, peso: 700, espaco: 1, max: LARGURA - 2 * M });
  p.texto(MAIUSC(t("O ritmo em cada trecho")), M, 194, { tam: 28, peso: 500, alpha: 0.75, espaco: 2 });
  const caixa = { x: 80, y: 250, w: 920, h: 760 };
  const G = rotaNaCaixa(R, caixa, anguloQueEncaixa(R, caixa));
  if (op.sombra) for (const tr of G.trechos) p.linha(tr, { cor: "rgba(0,0,0,0.45)", larg: 15, comSombra: false });
  let k = 0;
  for (const tr of G.trechos) {
    for (let i = 1; i < tr.length; i++) {
      k++;
      const u = posicao(velEm((R.acum[k] / R.total) * D.a.m) || ordem[0]);
      p.linha([tr[i - 1], tr[i]], { cor: corDoRitmo(p.acento, u), larg: 9, comSombra: false });
    }
    k++;
  }
  // o km mais rápido e o mais lento, com o rótulo fora da rota
  const inteiras = parciais(D).filter((x) => x.inteira);
  const rapido = inteiras.reduce((a, b) => (b.ritmo < a.ritmo ? b : a), inteiras[0]);
  const lento = inteiras.reduce((a, b) => (b.ritmo > a.ritmo ? b : a), inteiras[0]);
  // o rótulo vai para o lugar livre mais perto: sem encostar na rota (que é grossa), no outro rótulo
  // ou no outro ponto; uma linha fina liga o ponto ao rótulo
  const linha = amostrar(G.trechos);
  const marcas = [[rapido, t("Km mais rápido"), p.acento], ...(lento && lento !== rapido ? [[lento, t("Km mais lento"), BRANCO]] : [])]
    .filter(([x]) => x)
    .map(([x, rot, cor]) => {
      const [px, py] = G.fn(pontoNa(R, ((x.i + 0.5) * 1000) / D.a.m));
      return { x, rot: MAIUSC(rot), cor, px, py, caixa: caixaDoPonto(px, py, 16) };
    });
  const ocupados = marcas.map((m) => m.caixa);
  const area = { x: 20, y: caixa.y - 40, w: LARGURA - 40, h: caixa.h + 90 };
  const desenhos = [];
  for (const m of marcas) {
    const l2 = `KM ${m.x.i + 1}  ${ritmoKm(m.x.ritmo)}`;
    const w = Math.max(p.medir(m.rot, { tam: 26, peso: 600, espaco: 1.5 }), p.medir(l2, { tam: 32, peso: 700 })) + 4;
    const b = lugarDoRotulo(m.px, m.py, w, 70, { linha, ocupados: ocupados.filter((o) => o !== m.caixa), area, folga: 16, distancias: [30, 60, 100, 150, 210, 280] });
    if (!b) continue;
    ocupados.push(b);
    desenhos.push(() => {
      guia(p, m.px, m.py, b);
      const al = b.dx < 0 ? "right" : b.dx > 0 ? "left" : "center";
      const tx = al === "right" ? b.x + b.w : al === "left" ? b.x : b.x + b.w / 2;
      p.texto(m.rot, tx, b.y + 24, { tam: 26, peso: 600, espaco: 1.5, cor: m.cor, alinhar: al });
      p.texto(l2, tx, b.y + 64, { tam: 32, peso: 700, alinhar: al });
    });
  }
  desenhos.forEach((f) => f());
  for (const m of marcas) p.bola(m.px, m.py, 11, { cor: m.cor });
  // a escala: a barra com 5 marcas e o ritmo em cada uma (a cor vem da posição, não da diferença em s/km)
  const lx = 150;
  const lw = LARGURA - 300;
  const ly = 1110;
  p.texto(MAIUSC(t("Ritmo")), lx, ly - 22, { tam: 26, peso: 600, espaco: 2, alpha: 0.85 });
  const g = p.ctx.createLinearGradient(lx, 0, lx + lw, 0);
  g.addColorStop(0, corDoRitmo(p.acento, 0));
  g.addColorStop(0.5, corDoRitmo(p.acento, 0.5));
  g.addColorStop(1, corDoRitmo(p.acento, 1));
  p.ctx.save();
  p.ctx.fillStyle = g;
  p.ctx.fillRect(lx, ly, lw, 16);
  p.ctx.restore();
  [0, 0.25, 0.5, 0.75, 1].forEach((q, i) => {
    const x = lx + q * lw;
    p.linha([[x, ly + 20], [x, ly + 32]], { larg: 2, alpha: 0.8, comSombra: false });
    p.texto(relogio(1000 / quantil(Math.min(0.98, Math.max(0.02, q)))), x, ly + 66, { tam: 28, peso: 600, alinhar: i === 0 ? "left" : i === 4 ? "right" : "center" });
  });
  p.texto(MAIUSC(t("Mais lento")), lx, ly + 104, { tam: 24, peso: 500, alpha: 0.7, espaco: 1.5 });
  p.texto(MAIUSC(t("Mais rápido")), lx + lw, ly + 104, { tam: 24, peso: 600, cor: p.acento, espaco: 1.5, alinhar: "right" });
  p.texto(`${MAIUSC(t("Média"))} ${ritmoKm(tempoDe(D.a) / (D.a.m / 1000))}`, lx + lw / 2, ly + 104, { tam: 24, peso: 600, alinhar: "center", alpha: 0.9, espaco: 1.5 });
  return c;
}

// "Rota e números" (como a do Monte Rosa Trail): a rota grande saindo pela borda, os alvos vermelhos da
// largada e da chegada, a lista de números e a altimetria em linha fina com a altitude mínima
function figRotaPlacar(D, op) {
  const R = rotaMedida(D);
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  // a rota ocupa a coluna da esquerda (girada para ficar o maior possível) e pode sair pela borda
  const caixaRota = { x: -90, y: 30, w: 530, h: 1150 };
  const G = rotaNaCaixa(R, caixaRota, anguloQueEncaixa(R, caixaRota));
  for (const tr of G.trechos) p.linha(tr, { cor: p.acento, larg: 3.5 });
  const ini = G.fn(R.pts[0]);
  const fim = G.fn(R.pts.at(-1));
  const dentro = (q) => q[0] > 30 && q[0] < LARGURA - 30;
  // o rótulo do alvo vai para a esquerda quando, à direita, ele bateria na lista de números
  const lado = (q) => (q[0] > 250 ? "esquerda" : "direita");
  if (voltaFechada(R)) {
    if (dentro(ini)) alvo(p, ini[0], ini[1], t("Largada e chegada"), lado(ini));
  } else {
    if (dentro(ini)) alvo(p, ini[0], ini[1], t("Largada"), lado(ini));
    if (dentro(fim)) alvo(p, fim[0], fim[1], t("Chegada"), lado(fim));
  }
  const x0 = 500;
  p.texto(limparNome(D.a.n), x0, 815, { tam: 68, peso: 700, alpha: 0.82, max: LARGURA - x0 - M });
  const desc = descida(D);
  const linhas = [
    [D.a.prova && D.a.e ? t("Tempo de prova") : t("Tempo em movimento"), relogio(tempoDe(D.a)), true],
    [t("Distância"), distTxt(D.a.m)],
    [t("Subida"), MAIUSC(elev(D.a.el || 0))],
    desc != null ? [t("Descida"), MAIUSC(elev(desc))] : null,
    [t("Ritmo médio"), ritmoTxt(ritmoDe(D.a.m, tempoDe(D.a)))],
    D.a.hr ? [t("FC média"), `${D.a.hr} BPM`] : null,
  ].filter(Boolean);
  listaDeNumeros(p, linhas, x0, 882, { passo: 48, tam: 34 });
  if (serieDe(D)?.alt?.some((v) => v != null)) perfilFino(p, D, { x: 260, y: 1215, w: LARGURA - 260, h: 110 }, "min");
  return c;
}

// "Painel do percurso" (como a do Sea Otter Classic): a rota grande e um painel escuro translúcido com
// os dados (o painel continua legível sobre qualquer foto). Sem o nome da pessoa (pedido do Victor): o
// nome do treino e a data já estão no painel.
function figPainel(D, op) {
  const R = rotaMedida(D);
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  const linhas = [
    [t("Distância total"), distTxt(D.a.m)],
    [t("Subida acumulada"), MAIUSC(elev(D.a.el || 0))],
    [t("Tempo"), relogio(tempoDe(D.a))],
    [t("Ritmo médio"), ritmoTxt(ritmoDe(D.a.m, tempoDe(D.a)))],
    D.a.hr ? [t("FC média"), `${D.a.hr} BPM`] : MEDIDAS.cadencia(D) ? [t("Cadência"), MEDIDAS.cadencia(D).valor] : null,
  ].filter(Boolean);
  const px = 420;
  const pw = LARGURA - px - 150 + 120;
  const py = 1350 - 70 - (130 + linhas.length * 66);
  const ph = 130 + linhas.length * 66;
  // a rota acima do painel, sem passar por baixo dele
  const G = rotaNaCaixa(R, { x: 50, y: 120, w: 760, h: Math.min(760, py - 40 - 120) });
  for (const tr of G.trechos) p.linha(tr, { cor: p.acento, larg: 3.5 });
  const [sx, sy] = G.fn(R.pts[0]);
  p.quadrado(sx, sy, 16, BRANCO);
  p.caixa(px, py, pw, ph, { larg: 0, preencher: "rgba(28,28,30,0.78)", alphaFundo: 1, raio: 6 });
  const xi = px + 24;
  const xf = px + pw - 24;
  p.texto(MAIUSC(t("Dados do percurso")), xi, py + 56, { tam: 30, peso: 500, espaco: 1.5, max: 230 });
  p.texto(limparNome(D.a.n), xf, py + 48, { tam: 30, peso: 600, cor: p.acento, espaco: 1.5, alinhar: "right", max: pw - 300 });
  p.texto(dataTxt(D.data), xf, py + 86, { tam: 28, peso: 500, espaco: 1.5, alinhar: "right", alpha: 0.85 });
  let y = py + 118;
  for (const [rot, val] of linhas) {
    p.linha([[xi, y], [xf, y]], { larg: 1.5, alpha: 0.35, comSombra: false });
    p.texto(MAIUSC(rot), xi, y + 44, { tam: 28, peso: 500, espaco: 1.5 });
    p.texto(val, xf, y + 44, { tam: 28, peso: 500, espaco: 1.5, alinhar: "right" });
    y += 66;
  }
  return c;
}

// "Rota vertical" (como a do Black Canyon 100K): a rota em pé no meio, da largada à chegada, e os números
// em duas colunas dos lados; uma moldura fina em volta
function figRotaVertical(D, op) {
  const R = rotaMedida(D);
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  p.caixa(M, M, LARGURA - 2 * M, c.height - 2 * M, { larg: 1.5, alpha: 0.35 });
  // a rota numa faixa estreita no meio; os números ficam nas laterais, sem encostar nela
  const G = rotaNaCaixa(R, { x: 430, y: 190, w: 220, h: 1000 }, anguloEmPe(R));
  for (const tr of G.trechos) p.linha(tr, { larg: 2.5 });
  const ini = G.fn(R.pts[0]);
  const fim = G.fn(R.pts.at(-1));
  p.bola(ini[0], ini[1], 7, { cor: BRANCO });
  if (voltaFechada(R)) {
    // o rótulo vai para o lado de fora da rota: em cima se a largada está na metade de cima
    const ys = G.trechos.flat().map((q) => q[1]);
    const emCima = ini[1] < (Math.min(...ys) + Math.max(...ys)) / 2;
    p.texto(MAIUSC(t("Largada e chegada")), ini[0], emCima ? Math.min(...ys) - 30 : Math.max(...ys) + 56, { tam: 32, peso: 600, alinhar: "center" });
  } else {
    p.bola(fim[0], fim[1], 7, { cor: BRANCO });
    p.texto(MAIUSC(t("Largada")), ini[0], ini[1] - 30, { tam: 32, peso: 600, alinhar: "center" });
    p.texto(MAIUSC(t("Chegada")), fim[0], fim[1] + 56, { tam: 32, peso: 600, alinhar: "center" });
  }
  // o nome em até duas linhas (um nome longo encolheria demais numa só)
  quebrar(p, limparNome(D.a.n), 290, 28, 4).slice(0, 2).forEach((l, i) => p.texto(l, 150, 480 + i * 38, { tam: 28, peso: 500, cor: p.acento, espaco: 4, max: 300 }));
  const wt = p.medir(relogio(tempoDe(D.a)), { tam: 28, peso: 600, espaco: 3 });
  p.texto(relogio(tempoDe(D.a)), LARGURA - 150, 480, { tam: 28, peso: 600, cor: p.acento, espaco: 3, alinhar: "right" });
  p.texto(MAIUSC(D.a.prova && D.a.e ? t("Tempo de prova") : t("Tempo")), LARGURA - 150 - wt - 30, 480, { tam: 28, peso: 500, cor: p.acento, espaco: 4, alinhar: "right" });
  const mk = melhorKm(D);
  const escolher = (lista) => lista.filter(Boolean).slice(0, 4);
  const esquerda = escolher([
    [t("Ritmo médio"), ritmoTxt(ritmoDe(D.a.m, tempoDe(D.a)))],
    D.a.hrx ? [t("FC máxima"), `${D.a.hrx} BPM`] : null,
    MEDIDAS.cadencia(D) ? [t("Cadência"), MEDIDAS.cadencia(D).valor] : null,
    MEDIDAS.potencia(D) ? [t("Potência média"), MEDIDAS.potencia(D).valor] : null,
    MEDIDAS.calorias(D) ? [t("Calorias"), MEDIDAS.calorias(D).valor] : null,
  ]);
  const direita = escolher([
    mk ? [t("Melhor km"), relogio(mk.ritmo)] : null,
    D.a.hr ? [t("FC média"), `${D.a.hr} BPM`] : null,
    [t("Subida"), MAIUSC(elev(D.a.el || 0))],
    MEDIDAS.esforco(D) ? [t("Esforço relativo"), MEDIDAS.esforco(D).valor] : null,
    [t("Distância"), distTxt(D.a.m)],
  ]);
  listaDeNumeros(p, esquerda, 100, 925, { passo: 50, tam: 28 });
  listaDeNumeros(p, direita, LARGURA - 100, 925, { passo: 50, tam: 28, alinhar: "right" });
  return c;
}

// quanto o treino pesou perto dos outros: a posição do esforço relativo entre os treinos do mesmo tipo
// nos 90 dias até ele (0 = o mais leve, 1 = o mais pesado)
function posicaoDoEsforco(D) {
  const re = D.a.re;
  if (!re) return null;
  const grupo = grupoDe(D.a.t);
  const desde = D.data.getTime() - 90 * 864e5;
  const outros = D.atividades.filter((a) => a.grupo === grupo && a.re && a.data.getTime() >= desde && a.data.getTime() <= D.data.getTime() + 864e5 && String(a.id) !== String(D.a.id)).map((a) => a.re);
  if (outros.length < 5) return null;
  return { pos: outros.filter((v) => v < re).length / outros.length, n: outros.length };
}

// o cartão escuro do app, com a barra de leve a pesado (como o "pace strategy" da Coros)
function cartaoEsforco(p, x, y, w, D, pos) {
  const h = 250;
  const ctx = p.ctx;
  p.caixa(x, y, w, h, { larg: 0, preencher: "rgba(6,6,6,0.88)", alphaFundo: 1, raio: 28 });
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = `500 26px Manrope, ${FONTE}`;
  ctx.fillText(`${t("Esforço relativo")} | ${t("Ritmo médio")}`, x + 32, y + 52);
  ctx.fillStyle = BRANCO;
  ctx.font = `700 66px Manrope, ${FONTE}`;
  const v1 = num(D.a.re);
  ctx.fillText(v1, x + 32, y + 128);
  const w1 = ctx.measureText(v1).width;
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.fillRect(x + 32 + w1 + 24, y + 78, 2, 56);
  ctx.fillStyle = BRANCO;
  ctx.font = `700 58px Manrope, ${FONTE}`;
  const ritmo = relogio(tempoDe(D.a) / (D.a.m / 1000));
  ctx.fillText(ritmo, x + 32 + w1 + 50, y + 128);
  const wr = ctx.measureText(ritmo).width;
  ctx.font = `500 30px Manrope, ${FONTE}`;
  ctx.fillText("/km", x + 32 + w1 + 50 + wr + 6, y + 128);
  // a barra colorida, com o fim listrado
  const bx = x + 32;
  const bw = w - 64;
  const by = y + 168;
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  [["#2EE6D6", 0], ["#7BE35A", 0.35], ["#F2E640", 0.6], ["#F59A3A", 0.8], ["#EE3E63", 1]].forEach(([cor, q]) => g.addColorStop(q, cor));
  ctx.fillStyle = g;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx, by, bw, 18, 9);
  else ctx.rect(bx, by, bw, 18);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx + bw * 0.88, by - 10, bw * 0.12, 38);
  ctx.clip();
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 3;
  for (let sx = bx + bw * 0.88 - 40; sx < bx + bw + 40; sx += 10) {
    ctx.beginPath();
    ctx.moveTo(sx, by + 28);
    ctx.lineTo(sx + 20, by - 10);
    ctx.stroke();
  }
  ctx.restore();
  const mx = bx + Math.min(0.98, Math.max(0.02, pos)) * bw;
  ctx.fillStyle = "#111";
  ctx.beginPath();
  ctx.arc(mx, by + 9, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = BRANCO;
  ctx.beginPath();
  ctx.arc(mx, by + 9, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = `500 24px Manrope, ${FONTE}`;
  ctx.fillText(t("Leve"), bx, y + 226);
  const wp = ctx.measureText(t("Pesado")).width;
  ctx.fillText(t("Pesado"), bx + bw - wp, y + 226);
  ctx.restore();
  return h;
}

// "Esforço" (como a da Emelie, com a estratégia de ritmo): o cartão de leve a pesado, a frase sobre o
// treino, uma seta à mão e a altimetria em linha fina com a altitude máxima
function figEsforco(D, op) {
  const E = posicaoDoEsforco(D);
  const c = novaTela(1350);
  const p = pincel(c, op);
  p.grade();
  const x = 110;
  const y = 700;
  const w = 560;
  const h = cartaoEsforco(p, x, y, w, D, E.pos);
  // a seta à mão: uma curva que vem da direita e aponta para o cartão
  const ctx = p.ctx;
  const [ax, ay] = [x + w + 34, y + h * 0.62];
  ctx.save();
  if (op.sombra) {
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 10;
  }
  ctx.strokeStyle = BRANCO;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + w + 190, y + h + 90);
  ctx.bezierCurveTo(x + w + 230, y + h - 30, x + w + 120, y + h * 0.45, ax, ay);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ax + 24, ay - 10);
  ctx.lineTo(ax, ay);
  ctx.lineTo(ax + 18, ay + 18);
  ctx.stroke();
  ctx.restore();
  const pct = Math.round(E.pos * 100);
  const frase = E.pos >= 0.5
    ? t("Mais pesado que {p}% dos treinos dos últimos 90 dias.", { p: pct })
    : t("Mais leve que {p}% dos treinos dos últimos 90 dias.", { p: 100 - pct });
  const linhas = quebrar(p, MAIUSC(`${t("Esforço relativo de {v}.", { v: num(D.a.re) })} ${frase}`), 560, 36);
  linhas.forEach((l, i) => p.texto(l, x, y + h + 70 + i * 42, { tam: 36, peso: 500, cor: p.acento, espaco: 1 }));
  if (serieDe(D)?.alt?.some((v) => v != null)) perfilFino(p, D, { x: 0, y: 1150, w: LARGURA, h: 150 }, "max");
  return c;
}

// quebra um texto em linhas que cabem na largura
function quebrar(p, texto, largura, tam, espaco = 1) {
  const saida = [];
  let atual = "";
  for (const palavra of texto.split(/\s+/)) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (atual && p.medir(tentativa, { tam, peso: 500, espaco }) > largura) {
      saida.push(atual);
      atual = palavra;
    } else atual = tentativa;
  }
  if (atual) saida.push(atual);
  return saida;
}

// ------------------------------------------- splits no estilo da pista
// As parciais com a cadência de cada km (da série, em passos por minuto) e a posição do km pelo ritmo
// (1 = o km mais rápido; o pedaço final, menor que 1 km, fica sem posição).
function parciaisComTudo(D) {
  const lista = parciais(D);
  const s = serieDe(D);
  const cad = s?.cad ? mediaPorKm(s, "cad", lista.length) : null;
  const ordem = lista.filter((x) => x.inteira).sort((a, b) => a.ritmo - b.ritmo);
  return lista.map((x, i) => ({ ...x, cad: cad?.[i] ? Math.round(cad[i] * 2) : null, pos: x.inteira ? ordem.indexOf(x) + 1 : null }));
}
const kmDaParcial = (x) => (x.inteira ? `${num(Math.round(x.km))} KM` : `${num(x.km, 2)} KM`);
const ROT_PISTA = () => ({ parcial: MAIUSC(t("Parcial")), fc: MAIUSC(t("FC méd.")), cad: MAIUSC(t("Cad. méd.")), ppm: MAIUSC(t("ppm")) });

// Distribui grupos ("RÓTULO valor") de ponta a ponta da largura, como nas transmissões: o primeiro
// encostado na esquerda, o último na direita. A letra diminui até sobrar um respiro entre eles.
function emLinha(p, linhas, { tam = 32, respiro = 28, x0 = M, x1 = LARGURA - M } = {}) {
  // `linhas`: lista de linhas; cada linha é uma lista de colunas [{ rotulo, valor, cor }]; as colunas
  // têm a mesma largura em todas as linhas, para os valores ficarem alinhados
  const nCols = linhas[0].length;
  let k = tam;
  let larguras;
  const medir = (s) => (s ? p.medir(s, { tam: k, peso: 400, fam: DIN }) : 0);
  for (; k > 14; k -= 1) {
    larguras = Array.from({ length: nCols }, (_, j) => Math.max(...linhas.map((l) => {
      const c = l[j];
      return c ? medir(c.rotulo) + (c.rotulo && c.valor ? k * 0.35 : 0) + medir(c.valor) : 0;
    })));
    const sobra = x1 - x0 - larguras.reduce((a, b) => a + b, 0);
    if (sobra / Math.max(1, nCols - 1) >= respiro) break;
  }
  const vao = (x1 - x0 - larguras.reduce((a, b) => a + b, 0)) / Math.max(1, nCols - 1);
  const xs = larguras.map((_, j) => x0 + larguras.slice(0, j).reduce((a, b) => a + b, 0) + vao * j);
  return {
    tam: k,
    desenhar(linha, y) {
      linha.forEach((c, j) => {
        if (!c) return;
        let x = xs[j];
        if (c.rotulo) x += p.texto(c.rotulo, x, y, { tam: k, peso: 400, fam: DIN, alpha: 0.5 }) + k * 0.35;
        if (c.valor) p.texto(c.valor, x, y, { tam: k, peso: 400, fam: DIN, cor: c.cor || BRANCO });
      });
    },
  };
}

// "Splits por km" (como a placa do 5000 m do Europeu): o nome do treino numa faixa cinza e uma linha por
// km com a parcial, a posição do km pelo ritmo, a FC e a cadência. O km mais rápido fica em verde.
function figSplits(D, op) {
  const lista = parciaisComTudo(D);
  const R = ROT_PISTA();
  const temHr = lista.some((x) => x.hr);
  const temCad = lista.some((x) => x.cad);
  const passo = 50;
  const y0 = 160;
  const c = novaTela(y0 + (lista.length - 1) * passo + 56);
  const p = pincel(c, op);
  p.grade();
  // a faixa de cima: a distância em cinza e o nome em branco, sobre um fundo cinza
  const tamC = 34;
  const dist = distTxt(D.a.m); // treino sozinho: sempre duas casas, como no Strava
  const wD = p.medir(dist, { tam: tamC, peso: 400, fam: DIN });
  const nome = limparNome(D.a.n);
  const maxNome = LARGURA - 2 * M - wD - 40;
  const wN = Math.min(maxNome, p.medir(nome, { tam: tamC, peso: 400, fam: DIN }));
  p.caixa(M - 6, 72 - 32, wD + wN + 36, 44, { larg: 0, preencher: "#8E9196", alphaFundo: 0.55 });
  p.texto(dist, M + 4, 72, { tam: tamC, peso: 400, fam: DIN, alpha: 0.75 });
  p.texto(nome, M + wD + 22, 72, { tam: tamC, peso: 400, fam: DIN, max: maxNome });
  const linhas = lista.map((x) => {
    const cor = x.pos === 1 ? VERDE : BRANCO;
    return [
      { valor: kmDaParcial(x), cor: p.acento },
      { rotulo: R.parcial, valor: relogio(x.s), cor },
      { valor: x.pos ? `#${x.pos}` : "–", cor },
      temHr ? { rotulo: R.fc, valor: x.hr ? `${x.hr} BPM` : "–", cor } : null,
      temCad ? { rotulo: R.cad, valor: x.cad ? `${x.cad}` : "–", cor } : null,
    ].filter((col, j) => j < 3 || col);
  });
  const grade = emLinha(p, linhas, { tam: 32 });
  linhas.forEach((l, i) => grade.desenhar(l, y0 + i * passo));
  return c;
}

// "Melhor km" (como a faixa da volta final): entre duas linhas finas, o km mais rápido, o tempo dele,
// a FC e a cadência.
function figMelhorKm(D, op) {
  const lista = parciaisComTudo(D);
  const b = lista.find((x) => x.pos === 1);
  const R = ROT_PISTA();
  const c = novaTela(190);
  const p = pincel(c, op);
  p.grade();
  const linha = [
    { rotulo: MAIUSC(t("Melhor km")), valor: `KM ${num(Math.round(b.km))}`, cor: p.acento },
    { rotulo: MAIUSC(t("Tempo")), valor: relogio(b.s) },
    b.hr ? { rotulo: R.fc, valor: `${b.hr} BPM` } : null,
    b.cad ? { rotulo: R.cad, valor: `${b.cad} ${R.ppm}` } : null,
  ].filter(Boolean);
  p.linha([[M, 40], [LARGURA - M, 40]], { larg: 2, alpha: 0.85 });
  p.linha([[M, 150], [LARGURA - M, 150]], { larg: 2, alpha: 0.85 });
  emLinha(p, [linha], { tam: 34, respiro: 40 }).desenhar(linha, 107);
  return c;
}

// ------------------------------------------------------------- The Final Hundred
// A figura do desafio da DOPA (100 km em 7 dias): a logo deles, o total da semana até este treino em
// número grande, a régua dos 100 km, a grade dos sete dias (como o simulador da página do desafio),
// os números do treino, o número de peito e o "Earned. Never given.". Só aparece nos treinos da
// semana do desafio (ou com ?semana=AAAA-MM-DD no endereço, para ver antes).
const VALEM_FH = new Set(["Run", "TrailRun", "VirtualRun"]);
const valeFh = (a) => VALEM_FH.has(a.t) && !a.ma && a.m > 0;
const somaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

function semanaFh(D) {
  const cfg = D.fh;
  if (!cfg?.inicio) return null;
  const teste = new URLSearchParams(location.search).get("semana");
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(teste || "") ? teste : cfg.inicio;
  const dias = Array.from({ length: 7 }, (_, i) => chaveDia(somaDias(new Date(`${inicio}T12:00`), i)));
  const hoje = chaveDia(D.data);
  if (!dias.includes(hoje)) return null;
  return { cfg, dias, hoje, meta: (cfg.meta_km || 100) * 1000 };
}

function prontaFh(D) {
  const S = semanaFh(D);
  return !!S && VALEM_FH.has(D.a.t) && !D.a.ma && D.a.m > 0;
}

// a logo da DOPA na cor pedida (o arquivo é branco; a cor entra por cima, só onde há logo)
function logoNaCor(img, cor, h) {
  const w = Math.round((img.naturalWidth / img.naturalHeight) * h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = cor;
  ctx.fillRect(0, 0, w, h);
  return c;
}

// a cara da página do desafio: Inter fina e grande, rótulos em Geist Mono espaçado, preto e branco com
// linhas finas, a grade com cruzinhas nos cantos e o amarelo da DOPA só no destaque
const INTER = 'Inter, Manrope, sans-serif';
const MONO = '"Geist Mono", ui-monospace, Menlo, monospace';
const AMARELO_DOPA = "#FDD052";

function figFinalHundred(D, op) {
  const S = semanaFh(D);
  const fimTreino = D.data.getTime() + 1000;
  // as corridas da semana até este treino (inclusive), com a do próprio treino garantida
  const lista = D.atividades.filter((a) => valeFh(a) && S.dias.includes(a.dia) && a.data.getTime() < fimTreino && a.id !== D.a.id);
  const todas = [...lista, { m: D.a.m, dia: S.hoje }];
  const porDia = S.dias.map((k) => todas.filter((a) => a.dia === k).reduce((s, a) => s + a.m, 0));
  const total = porDia.reduce((s, m) => s + m, 0);
  const idx = S.dias.indexOf(S.hoje);
  const feito = total >= S.meta * 0.995;
  const ano = S.cfg.inicio.slice(0, 4);

  const H = 1160;
  const c = novaTela(H);
  const p = pincel(c, op);
  const { ctx } = p;
  const mono = (s, x, y, o = {}) => p.texto(MAIUSC(s), x, y, { tam: 24, peso: 500, fam: MONO, espaco: 4, alpha: 0.75, ...o });
  const fina = (x0, y0, x1, y1, alpha = 0.35) => p.linha([[x0, y0], [x1, y1]], { larg: 1.5, alpha, comSombra: false });

  // a grade da página (linhas bem apagadas) e as cruzinhas nos quatro cantos
  if (op.grade) {
    for (let x = M; x <= LARGURA - M; x += (LARGURA - 2 * M) / 8) fina(x, M, x, H - M, 0.12);
    for (let y = M; y <= H - M; y += (H - 2 * M) / 9) fina(M, y, LARGURA - M, y, 0.12);
  }
  for (const [x, y] of [[M, M], [LARGURA - M, M], [M, H - M], [LARGURA - M, H - M]]) {
    p.linha([[x - 14, y], [x + 14, y]], { larg: 2, alpha: 0.9 });
    p.linha([[x, y - 14], [x, y + 14]], { larg: 2, alpha: 0.9 });
  }

  // topo, como a cabeça do número de peito: a logo à esquerda, o desafio em mono à direita
  const X0 = M + 40, X1 = LARGURA - M - 40;
  if (logoDopa?.complete && logoDopa.naturalWidth) {
    const lg = logoNaCor(logoDopa, BRANCO, 52);
    ctx.save();
    if (op.sombra) Object.assign(ctx, { shadowColor: "rgba(0,0,0,0.55)", shadowBlur: 14, shadowOffsetY: 2 });
    ctx.drawImage(lg, X0, 92);
    ctx.restore();
  } else p.texto("DOPA", X0, 140, { tam: 60, peso: 500, fam: INTER, espaco: 12 });
  mono(`The Final Hundred · ${ano}`, X1, 132, { alinhar: "right", tam: 26, alpha: 1, peso: 500 });
  fina(X0, 186, X1, 186, 0.5);

  // o dia e o treino
  const dia = `${t("Dia")} ${idx + 1} / 7 · ${DIAS_CURTOS[(new Date(`${S.hoje}T12:00`).getDay() + 6) % 7]} ${S.hoje.slice(8, 10)}.${S.hoje.slice(5, 7)}`;
  mono(dia, X0, 246, { alpha: 0.9 });
  mono(limparNome(D.a.n), X1, 246, { alinhar: "right", max: 420, alpha: 0.6 });

  // o total da semana, grande e fino, com "KM DE 100" em mono ao lado (como o simulador da página)
  const valor = num(total / 1000, total >= 99500 ? 0 : 1);
  const w = p.texto(valor, X0 - 10, 470, { tam: 230, peso: 300, fam: INTER, espaco: -6 });
  mono(`km ${t("de")} ${num(S.meta / 1000)}`, X0 + w + 24, 466, { tam: 28, alpha: 0.85 });
  // a conta dos dias, como "12 + 15 + 0 + 14..." no simulador
  const conta = porDia.slice(0, idx + 1).map((m) => num(m / 1000, Number.isInteger(Math.round(m / 100) / 10) ? 0 : 1)).join(" + ");
  mono(conta, X0, 552, { tam: 24, alpha: 0.65, espaco: 3, max: X1 - X0 });

  // a barra fina dos 100 km: o que já foi em branco, o treino de hoje em amarelo
  const by = 600, bh = 14;
  const xKm = (m) => X0 + (Math.min(m, S.meta) / S.meta) * (X1 - X0);
  p.caixa(X0, by, X1 - X0, bh, { larg: 0, preencher: BRANCO, alphaFundo: 0.18 });
  const antes = total - Math.min(D.a.m, total);
  p.caixa(X0, by, xKm(antes) - X0, bh, { larg: 0, preencher: BRANCO, alphaFundo: 0.95 });
  p.caixa(xKm(antes), by, Math.max(3, xKm(total) - xKm(antes)), bh, { larg: 0, preencher: AMARELO_DOPA, alphaFundo: 1 });
  mono("0", X0, by + 50, { tam: 22, alpha: 0.6 });
  mono(`${num(S.meta / 1000)} km`, X1, by + 50, { tam: 22, alpha: 0.6, alinhar: "right" });

  // a frase, em Inter, como "Faltam 6 km." na página
  const falta = Math.max(0, S.meta - total);
  const frase = feito ? t("100 km feitos. A moeda é sua.") : `${t("Faltam")} ${num(falta / 1000, 1)} km.`;
  p.texto(frase, X0, 712, { tam: 44, peso: 400, fam: INTER, max: X1 - X0, cor: feito ? AMARELO_DOPA : BRANCO });

  // os números do treino em três colunas com divisórias, como "100 | 7 | 14.12" no topo da página
  fina(X0, 768, X1, 768, 0.5);
  fina(X0, 948, X1, 948, 0.5);
  const col = (X1 - X0) / 3;
  const tres = [
    [num(distValor(D.a.m), 2), `${rotuloDist()} ${t("hoje")}`],
    [relogio(tempoDe(D.a)), t("Tempo")],
    [D.a.m && D.a.s ? relogio(ritmoDe(D.a.m, tempoDe(D.a))) : "–", `${t("Ritmo")} /${rotuloDist()}`],
  ];
  tres.forEach(([v, r], i) => {
    const x = X0 + i * col + (i ? 28 : 0);
    if (i) fina(X0 + i * col, 768, X0 + i * col, 948, 0.5);
    p.texto(v, x, 870, { tam: 86, peso: 300, fam: INTER, max: col - 40 });
    mono(r, x, 912, { tam: 22 });
  });

  // o pé: o número de peito e o lema, em mono
  mono("Nº", X0, 1040, { tam: 24, alpha: 0.75 });
  p.texto(S.cfg.numero || "", X0 + 56, 1046, { tam: 64, peso: 400, fam: INTER, espaco: 6 });
  mono("Earned. Never given.", X1, 1040, { alinhar: "right", tam: 26, alpha: 1, cor: AMARELO_DOPA });
  return c;
}

// ------------------------------------------------------------- recorde pessoal
// Os recordes pessoais do treino (calculados na sincronização: cada trecho comparado com todos os
// feitos antes, só com as corridas do site). As distâncias em milhas só para quem escolheu milhas.
const recordesDoTreino = (D) => (D.a.recordes || []).filter((r) => getUnidade() === "mi" || !/mile/.test(r.nome));

// "3 s" para menos de um minuto; "1:05" daí para cima
const difTxt = (s) => (s < 60 ? `${num(s)} S` : relogio(s));
const mesAno = (d) => `${MAIUSC(MESES_CURTOS[d.getMonth()])} ${d.getFullYear()}`;

// A escada do recorde numa distância até este treino: cada vez que o melhor tempo caiu. Usa os trechos
// da página Evolução e, na meia e na maratona, o tempo oficial das provas (como a tabela de recordes).
function escadaDoRecorde(D, nome, agora) {
  const corridas = D.atividades.filter((a) => a.grupo === "corrida");
  const porId = new Map(corridas.map((a) => [a.id, a]));
  const lista = esforcosEm(D.evolucao, corridas, porId, nome).filter((x) => x.id !== D.a.id && x.data <= D.data);
  lista.push({ data: D.data, t: agora, id: D.a.id });
  const degraus = [];
  for (const x of lista) if (!degraus.length || x.t < degraus.at(-1).t) degraus.push(x);
  return degraus;
}

function figRecorde(D, op) {
  const lista = recordesDoTreino(D);
  // o recorde principal é o da maior distância; os outros vão numa linha no pé
  const R = lista.reduce((a, b) => (b.dist > a.dist ? b : a));
  const outros = lista.filter((r) => r !== R);
  const degraus = escadaDoRecorde(D, R.nome, R.t);
  const comEscada = degraus.length >= 2;
  const H = 820 + (comEscada ? 300 : 0) + (outros.length ? 190 : 0);
  const c = novaTela(H);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);

  // o selo, como as faixas das artes: "RECORDE PESSOAL" no fundo da cor de destaque
  const selo = MAIUSC(t("Recorde pessoal"));
  const wSelo = p.medir(selo, { tam: 40, peso: 700, espaco: 3 });
  p.caixa(M - 6, 140, wSelo + 28, 58, { larg: 0, preencher: p.acento });
  p.texto(selo, M + 8, 184, { tam: 40, peso: 700, espaco: 3, cor: "#111111" });
  p.texto("PR", LARGURA - M, 190, { tam: 72, peso: 700, alinhar: "right", cor: p.acento, espaco: 2 });

  // a distância e o tempo, grandes
  const dist = MAIUSC(NOMES_ESFORCO[R.nome] || R.nome);
  p.texto(dist, M - 4, 340, { tam: 130, peso: 700, cor: p.acento, max: LARGURA - 2 * M });
  // o teste de 3 km avisado no título do treino: "3 KM TESTE"
  if (R.teste) {
    const x = M - 4 + p.medir(dist, { tam: 130, peso: 700 }) + 34;
    p.texto(MAIUSC(t("Teste")), x, 340, { tam: 130, peso: 700, max: LARGURA - M - x });
  }
  p.texto(relogio(R.t), M - 10, 600, { tam: 290, peso: 700, max: LARGURA - 2 * M });

  // três números: o ritmo, quanto melhorou e o recorde de antes
  const y3 = 730;
  const ritmo = ritmoTxt(R.t / distValor(R.dist));
  p.texto(ritmo, M, y3, { tam: 68, peso: 700, max: 320 });
  p.texto(MAIUSC(t("Ritmo")), M, y3 + 42, { tam: 28, peso: 600, espaco: 1.5, alpha: 0.92 });
  if (R.antes) {
    const [tAntes, dAntes] = R.antes;
    const xm = LARGURA / 2 - 40;
    p.triangulo(xm + 14, y3 - 24, 24, "cima", "#3BD16F");
    p.texto(`-${difTxt(tAntes - R.t)}`, xm + 38, y3, { tam: 68, peso: 700, max: 260 });
    p.texto(MAIUSC(t("Mais rápido")), xm, y3 + 42, { tam: 28, peso: 600, espaco: 1.5, alpha: 0.92 });
    p.texto(relogio(tAntes), LARGURA - M, y3, { tam: 68, peso: 700, alinhar: "right", alpha: 0.6 });
    p.texto(`${MAIUSC(t("Antes"))} · ${dataTxt(new Date(`${dAntes}T12:00`))}`, LARGURA - M, y3 + 42, { tam: 28, peso: 600, espaco: 1.5, alpha: 0.92, alinhar: "right", max: 400 });
  } else {
    p.texto(MAIUSC(t("Primeira vez")), LARGURA - M, y3, { tam: 68, peso: 700, alinhar: "right", cor: p.acento });
    p.texto(MAIUSC(t("nesta distância")), LARGURA - M, y3 + 42, { tam: 28, peso: 600, espaco: 1.5, alpha: 0.92, alinhar: "right" });
  }

  let y = 820;
  // a escada: cada vez que o recorde caiu, até este treino (o mais rápido fica mais alto)
  if (comEscada) {
    p.linha([[M, y], [LARGURA - M, y]], { larg: 2, alpha: 0.85 });
    p.texto(MAIUSC(t("Evolução do recorde")), M, y + 52, { tam: 28, peso: 600, espaco: 1.5, alpha: 0.92 });
    p.texto(MAIUSC(t("{n}º recorde nesta distância", { n: degraus.length })), LARGURA - M, y + 52, { tam: 28, peso: 600, espaco: 1.5, cor: p.acento, alinhar: "right" });
    const cx0 = M + 10, cx1 = LARGURA - M - 30, cy0 = y + 96, cy1 = y + 232;
    const t0 = degraus[0].data.getTime(), t1 = D.data.getTime();
    const tMax = degraus[0].t, tMin = R.t;
    const X = (d) => cx0 + ((d.getTime() - t0) / Math.max(1, t1 - t0)) * (cx1 - cx0);
    const Y = (s) => cy1 - ((tMax - s) / Math.max(1, tMax - tMin)) * (cy1 - cy0);
    const pts = [];
    degraus.forEach((x, i) => {
      if (i) pts.push([X(x.data), Y(degraus[i - 1].t)]);
      pts.push([X(x.data), Y(x.t)]);
    });
    p.linha(pts, { larg: 4 });
    degraus.slice(0, -1).forEach((x) => p.bola(X(x.data), Y(x.t), 7, { cor: BRANCO }));
    p.bola(X(D.data), Y(R.t), 14);
    p.texto(relogio(tMax), cx0, cy1 + 44, { tam: 26, peso: 600, alpha: 0.8 });
    p.texto(mesAno(degraus[0].data), cx0 + p.medir(relogio(tMax), { tam: 26, peso: 600 }) + 16, cy1 + 44, { tam: 26, peso: 600, alpha: 0.6, espaco: 1 });
    p.texto(mesAno(D.data), LARGURA - M, cy1 + 44, { tam: 26, peso: 600, alpha: 0.6, espaco: 1, alinhar: "right" });
    y += 300;
  }

  // os outros recordes do mesmo treino, numa linha só
  if (outros.length) {
    p.linha([[M, y], [LARGURA - M, y]], { larg: 2, alpha: 0.85 });
    p.texto(MAIUSC(t("Também neste treino")), M, y + 52, { tam: 28, peso: 600, espaco: 1.5, alpha: 0.92 });
    // os maiores primeiro (no máximo quatro), cada um com a distância embaixo
    const quatro = outros.slice(-4).reverse();
    const col = (LARGURA - 2 * M) / 4;
    quatro.forEach((r, i) => {
      p.texto(relogio(r.t), M + i * col, y + 118, { tam: 60, peso: 700, max: col - 24 });
      p.texto(MAIUSC(NOMES_ESFORCO[r.nome] || r.nome), M + i * col, y + 152, { tam: 28, peso: 600, espaco: 1.5, cor: p.acento, max: col - 24 });
    });
  }
  return c;
}

// --------------------------------------------------------------- catálogo
// `pronta(D)`: se o treino tem o que a figura precisa. Uma figura nova pode entrar com `nova: true`:
// fica escondida no site e só aparece com ?figuras=novas no endereço do treino, até ser aprovada.
// ------------------------------------------------------------------ figuras de leitura do treino
// As figuras que contam o que o treino significa: a semana, o que dá para correr hoje, o 80/20, a base
// aeróbica, a posição entre corridas parecidas, a forma e a fadiga, os tiros, o ritmo no plano e o
// mesmo percurso feito antes. As contas vêm de analise.js.
const corridasDe = (D) => D.atividades.filter((a) => a.grupo === "corrida");
const sinal = (s) => (s > 0 ? "+" : s < 0 ? "−" : "");
const relogioSinal = (s) => `${sinal(Math.round(s))}${relogio(Math.abs(Math.round(s)))}`;
const pctTxt = (v) => `${num(Math.round(v))}%`;
// posição: "4º" em português e espanhol, "#4" em inglês
const emIngles = LOCALE.startsWith("en");
const ordem = (n) => (emIngles ? `#${n}` : `${n}º`);
// variação percentual com a seta: "▲ 12%"
function variacaoTxt(atual, antes) {
  if (!antes) return null;
  const v = (atual / antes - 1) * 100;
  if (Math.abs(v) < 0.5) return { dir: "igual", texto: "0%" };
  return { dir: v > 0 ? "cima" : "baixo", texto: pctTxt(Math.abs(v)) };
}
function blocoComparacao(p, x, y, rotulo, atual, antes, detalhe) {
  p.texto(MAIUSC(rotulo), x, y, { tam: 28, peso: 500, espaco: 1.5, alpha: 0.72, max: 470 });
  const v = variacaoTxt(atual, antes);
  if (!v) {
    p.texto(MAIUSC(t("Sem treino")), x, y + 64, { tam: 52, peso: 700, alpha: 0.6 });
    return;
  }
  if (v.dir !== "igual") p.triangulo(x + 18, y + 44, 30, v.dir, v.dir === "cima" ? p.acento : BRANCO);
  p.texto(v.texto, x + (v.dir === "igual" ? 0 : 48), y + 64, { tam: 64, peso: 700, cor: v.dir === "cima" ? p.acento : BRANCO });
  if (detalhe) p.texto(MAIUSC(detalhe), x, y + 106, { tam: 26, peso: 500, alpha: 0.7, max: 470 });
}

// 1. Semana: os sete dias da semana do treino, com a anterior e a mesma semana do ano passado
function semanaDoTreino(D) {
  const grupo = grupoDe(D.a.t);
  const ini = inicioSemana(D.data);
  const dia = (base, n) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
  const daSemana = (i0) => {
    const fim = dia(i0, 7);
    return D.atividades.filter((a) => a.grupo === grupo && a.data >= i0 && a.data < fim);
  };
  const lista = daSemana(ini);
  const dias = Array.from({ length: 7 }, (_, i) => dia(ini, i));
  const anoPassado = dia(ini, -364);
  const soma = (l) => l.reduce((t0, a) => t0 + a.m, 0);
  return {
    grupo, ini, dias,
    porDia: dias.map((d) => lista.filter((a) => a.dia === chaveDia(d)).reduce((t0, a) => t0 + a.m, 0)),
    m: soma(lista), s: lista.reduce((t0, a) => t0 + a.s, 0), n: lista.length,
    antes: soma(daSemana(dia(ini, -7))),
    anoPassado: D.atividades.some((a) => a.data < anoPassado) ? soma(daSemana(anoPassado)) : null,
    anoAntes: anoPassado.getFullYear(),
  };
}
function figSemana(D, op) {
  const W = semanaDoTreino(D);
  const c = novaTela(1130);
  const p = pincel(c, op);
  p.grade();
  const fim = W.dias[6];
  const titulo = W.ini.getMonth() === fim.getMonth()
    ? t("Semana de {a} a {b} {mes}", { a: W.ini.getDate(), b: fim.getDate(), mes: MESES_CURTOS[fim.getMonth()] })
    : t("Semana de {a} {m1} a {b} {m2}", { a: W.ini.getDate(), m1: MESES_CURTOS[W.ini.getMonth()], b: fim.getDate(), m2: MESES_CURTOS[fim.getMonth()] });
  p.texto(MAIUSC(titulo), M, 84, { tam: 34, peso: 600, cor: p.acento, espaco: 2, max: 700 });
  p.texto(MAIUSC(W.grupo === "corrida" ? t("Corrida") : t("Caminhada")), LARGURA - M, 84, { tam: 34, peso: 600, cor: p.acento, espaco: 2, alinhar: "right" });
  const w = p.texto(num(distValor(W.m), 1), M - 4, 270, { tam: 190, peso: 700 });
  p.texto(U(), M + w + 10, 270, { tam: 64, peso: 600 });
  const resumo = [plural(W.n, W.grupo === "corrida" ? "{n} corrida" : "{n} caminhada", W.grupo === "corrida" ? "{n} corridas" : "{n} caminhadas"), relogio(W.s)].join("  ·  ");
  p.texto(MAIUSC(resumo), M, 330, { tam: 36, peso: 600, alpha: 0.9 });
  // as barras de segunda a domingo; o dia deste treino em branco
  const r = { x: M, y: 420, w: LARGURA - 2 * M, h: 330 };
  const maior = Math.max(...W.porDia, 1000);
  const gap = 26;
  const bw = (r.w - gap * 6) / 7;
  W.porDia.forEach((m, i) => {
    const x = r.x + i * (bw + gap);
    const hoje = chaveDia(W.dias[i]) === D.a.dia;
    p.caixa(x, r.y, bw, r.h, { larg: 0, preencher: BRANCO, alphaFundo: 0.08 });
    if (m > 0) {
      const h = Math.max(8, (m / maior) * r.h);
      p.caixa(x, r.y + r.h - h, bw, h, { larg: 0, preencher: hoje ? BRANCO : p.acento, alphaFundo: 1 });
      p.texto(num(distValor(m), 1), x + bw / 2, r.y + r.h - h - 16, { tam: 30, peso: 700, alinhar: "center" });
    }
    p.texto(MAIUSC(DIAS_CURTOS[i]), x + bw / 2, r.y + r.h + 48, { tam: 30, peso: 600, alinhar: "center", alpha: hoje ? 1 : 0.75, cor: hoje ? p.acento : BRANCO });
  });
  const y = 900;
  blocoComparacao(p, M, y, t("Contra a semana anterior"), W.m, W.antes, W.antes ? distTxt(W.antes, 1) : "");
  if (W.anoPassado != null) blocoComparacao(p, 560, y, t("Contra a mesma semana de {ano}", { ano: W.anoAntes }), W.m, W.anoPassado, W.anoPassado ? distTxt(W.anoPassado, 1) : "");
  return c;
}

// 2. Hoje eu faria: os tempos equivalentes pelo VDOT da melhor marca dos 12 meses até o treino
function vdotDoTreino(D) {
  const corridas = corridasDe(D);
  const porId = new Map(D.atividades.map((a) => [a.id, a]));
  const ate = new Date(D.data.getFullYear(), D.data.getMonth(), D.data.getDate() + 1).getTime();
  return vdotAtual(D.evolucao, corridas, porId, ate);
}
function figHojeFaria(D, op) {
  const base = vdotDoTreino(D);
  const c = novaTela(1080);
  const p = pincel(c, op);
  p.grade();
  const recente = Date.now() - D.data.getTime() < 14 * 864e5;
  p.texto(MAIUSC(recente ? t("Hoje eu faria") : t("Nesta época eu faria")), M, 150, { tam: 96, peso: 700, max: LARGURA - 2 * M });
  p.texto(MAIUSC(t("Tempos equivalentes pela melhor marca dos últimos 12 meses")), M, 206, { tam: 28, peso: 500, alpha: 0.75, espaco: 1, max: LARGURA - 2 * M });
  const linhas = [["5K", 5000], ["10K", 10000], ["Half-Marathon", 21097.5], ["Marathon", 42195]];
  linhas.forEach(([nome, m], i) => {
    const y = 330 + i * 150;
    const tempo = tempoEquivalente(base.vdot, m);
    const alvo = nome === "Marathon";
    p.linha([[M, y - 76], [LARGURA - M, y - 76]], { larg: 2, alpha: 0.4, comSombra: false });
    p.texto(MAIUSC(NOMES_ESFORCO[nome] || nome), M, y + 6, { tam: 46, peso: 600, espaco: 1, cor: alvo ? p.acento : BRANCO });
    p.texto(ritmoTxt(ritmoDe(m, tempo)), M, y + 48, { tam: 28, peso: 500, alpha: 0.7 });
    p.texto(relogio(tempo), LARGURA - M, y + 30, { tam: 104, peso: 700, alinhar: "right", cor: alvo ? p.acento : BRANCO });
  });
  const de = t("Base: {d} em {tempo} ({data})", { d: NOMES_ESFORCO[base.nome] || base.nome, tempo: relogio(base.t), data: dataLonga(base.data) });
  p.texto(MAIUSC(de), M, 960, { tam: 30, peso: 600, max: LARGURA - 2 * M });
  p.texto(MAIUSC(t("VDOT {v} · fórmula de Jack Daniels", { v: num(base.vdot, 1) })), M, 1006, { tam: 26, peso: 500, alpha: 0.65, espaco: 1 });
  return c;
}

// 3. 80/20: o tempo em cada zona de FC nas corridas dos 28 dias até o treino
function zonasDoMes(D) {
  const fim = new Date(D.data.getFullYear(), D.data.getMonth(), D.data.getDate() + 1);
  const ini = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() - 28);
  const lista = corridasDe(D).filter((a) => a.z && a.data >= ini && a.data < fim);
  const z = [0, 0, 0, 0, 0];
  for (const a of lista) a.z.forEach((s, i) => (z[Math.min(4, i)] += s));
  const total = z.reduce((a, b) => a + b, 0);
  return { z, total, n: lista.length };
}
function figOitentaVinte(D, op) {
  const Z = zonasDoMes(D);
  const leve = ((Z.z[0] + Z.z[1]) / Z.total) * 100;
  const c = novaTela(1000);
  const p = pincel(c, op);
  p.grade();
  p.texto("80/20", M - 4, 200, { tam: 190, peso: 700 });
  p.texto(MAIUSC(t("Corridas dos últimos 28 dias")), M, 256, { tam: 30, peso: 600, espaco: 1.5, alpha: 0.85 });
  p.texto(MAIUSC(t("Até {data}", { data: dataLonga(D.data) })), LARGURA - M, 256, { tam: 30, peso: 600, espaco: 1.5, alpha: 0.85, alinhar: "right" });
  p.texto(pctTxt(leve), M, 420, { tam: 140, peso: 700, cor: p.acento });
  p.texto(MAIUSC(t("Leve (Z1 e Z2)")), M, 470, { tam: 30, peso: 600, espaco: 1.5 });
  p.texto(pctTxt(100 - leve), LARGURA - M, 420, { tam: 140, peso: 700, alinhar: "right" });
  p.texto(MAIUSC(t("Forte (Z3 a Z5)")), LARGURA - M, 470, { tam: 30, peso: 600, espaco: 1.5, alinhar: "right" });
  // a barra com a marca dos 80%
  const bx = M, by = 566, bw = LARGURA - 2 * M, bh = 56;
  let x = bx;
  Z.z.forEach((s, i) => {
    const w = (s / Z.total) * bw;
    if (w <= 0) return;
    p.caixa(x, by, w, bh, { larg: 0, preencher: i < 2 ? p.acento : BRANCO, alphaFundo: [0.55, 1, 0.5, 0.75, 1][i] });
    x += w;
  });
  const x80 = bx + bw * 0.8;
  p.linha([[x80, by - 22], [x80, by + bh + 22]], { larg: 4, cor: VERMELHO });
  p.texto("80%", x80, by - 32, { tam: 28, peso: 700, alinhar: "center", cor: BRANCO });
  const nomes = ZONAS_NOMES();
  Z.z.forEach((s, i) => {
    const y = 716 + i * 52;
    p.texto(`Z${i + 1}`, M, y, { tam: 34, peso: 700, cor: i < 2 ? p.acento : BRANCO });
    p.texto(MAIUSC(nomes[i] || ""), M + 70, y, { tam: 30, peso: 500, alpha: 0.8 });
    p.texto(relogio(s), LARGURA - M - 130, y, { tam: 34, peso: 600, alinhar: "right" });
    p.texto(pctTxt((s / Z.total) * 100), LARGURA - M, y, { tam: 34, peso: 700, alinhar: "right", alpha: 0.85 });
  });
  p.texto(MAIUSC(plural(Z.n, "{n} corrida com FC", "{n} corridas com FC")), M, 975, { tam: 26, peso: 500, alpha: 0.6, espaco: 1 });
  return c;
}

// 4. Base aeróbica: o desacoplamento do treino, primeira contra segunda metade
function figBase(D, op) {
  const d = desacoplamento(serieDe(D));
  const c = novaTela(1000);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  p.texto(MAIUSC(t("Base aeróbica")), M, 180, { tam: 72, peso: 700 });
  const v = Math.abs(d.pct) < 0.05 ? 0 : d.pct;
  const w = p.texto(num(v, 1), M - 4, 400, { tam: 220, peso: 700, cor: p.acento });
  p.texto("%", M + w + 6, 400, { tam: 96, peso: 700, cor: p.acento });
  p.texto(MAIUSC(t("Desacoplamento ritmo/FC")), M, 452, { tam: 32, peso: 600, espaco: 1.5 });
  const veredito = v < 0 ? t("Segunda metade mais eficiente") : v < 5 ? t("Base firme: abaixo de 5%") : v < 8 ? t("Base em construção") : t("A FC subiu para o mesmo ritmo");
  p.texto(MAIUSC(veredito), M, 506, { tam: 34, peso: 700, cor: p.acento, max: LARGURA - 2 * M });
  // as duas metades
  const col = (x, titulo, vel, hr, alinhar) => {
    p.texto(MAIUSC(titulo), x, 620, { tam: 30, peso: 600, alpha: 0.8, espaco: 1.5, alinhar });
    p.texto(ritmoTxt(ritmoDe(1000, 1000 / vel)), x, 700, { tam: 64, peso: 700, alinhar });
    p.texto(`${num(hr)} BPM`, x, 768, { tam: 52, peso: 600, alinhar, alpha: 0.9 });
  };
  col(M, t("1ª metade"), d.v1, d.hr1, "left");
  col(LARGURA - M, t("2ª metade"), d.v2, d.hr2, "right");
  p.seta(430, 690, 650);
  // a régua de 0 a 10%, com a referência dos 5%
  const rx = M, ry = 870, rw = LARGURA - 2 * M;
  p.caixa(rx, ry, rw, 14, { larg: 0, preencher: BRANCO, alphaFundo: 0.25 });
  const pos = Math.max(0, Math.min(10, v)) / 10;
  p.caixa(rx, ry, rw * pos, 14, { larg: 0, preencher: p.acento, alphaFundo: 1 });
  p.linha([[rx + rw / 2, ry - 14], [rx + rw / 2, ry + 28]], { larg: 3, cor: VERMELHO });
  p.texto("0%", rx, ry + 60, { tam: 26, peso: 500, alpha: 0.7 });
  p.texto("5%", rx + rw / 2, ry + 60, { tam: 26, peso: 600, alinhar: "center" });
  p.texto("10%", rx + rw, ry + 60, { tam: 26, peso: 500, alpha: 0.7, alinhar: "right" });
  return c;
}

// 5. Ranking pessoal: a posição do treino entre as corridas de distância parecida
function figRanking(D, op) {
  const pos = entreParecidas(D.a, corridasDe(D));
  const lo = D.a.m * 0.85, hi = D.a.m * 1.15;
  const lista = corridasDe(D).filter((x) => !x.ma && x.m >= lo && x.m <= hi && x.s > 0).sort((x, y) => x.s / x.m - y.s / y.m);
  const c = novaTela(1160);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  const w = p.texto(emIngles ? `#${pos.posRitmo}` : `${pos.posRitmo}`, M - 6, 330, { tam: 260, peso: 700, cor: p.acento, max: 340 });
  if (!emIngles) p.texto("º", M + w, 230, { tam: 110, peso: 700, cor: p.acento });
  const frase = t("Ritmo mais rápido entre {n} corridas de {de} a {ate} km", { n: pos.total, de: pos.de, ate: pos.ate });
  quebrar(p, MAIUSC(frase), LARGURA - 400 - M, 44, 1).slice(0, 3).forEach((l, i) => p.texto(l, 400, 180 + i * 54, { tam: 44, peso: 700, max: LARGURA - 400 - M }));
  const mostrar = lista.slice(0, 6);
  if (!mostrar.some((x) => x.id === D.a.id)) mostrar.splice(5, 1, D.a);
  mostrar.forEach((x, i) => {
    const y = 470 + i * 104;
    const eu = x.id === D.a.id;
    const n = lista.findIndex((z) => z.id === x.id) + 1;
    if (eu) p.caixa(M - 12, y - 66, LARGURA - 2 * M + 24, 96, { larg: 2.5, cor: p.acento, alpha: 1 });
    p.texto(ordem(n), M + 8, y, { tam: 48, peso: 700, cor: eu ? p.acento : BRANCO });
    p.texto(MAIUSC(dataLonga(x.data)), M + 120, y - 6, { tam: 32, peso: 600, alpha: eu ? 1 : 0.85 });
    p.texto(distTxt(x.m, 1), M + 120, y + 22, { tam: 24, peso: 500, alpha: 0.65 });
    p.texto(ritmoTxt(ritmoDe(x.m, x.s)), LARGURA - M - 8, y, { tam: 46, peso: 700, alinhar: "right", cor: eu ? p.acento : BRANCO });
  });
  if (pos.posFc) p.texto(MAIUSC(t("{n}ª FC média mais baixa entre {total}", { n: pos.posFc, total: pos.totalFc })), M, 1120, { tam: 28, peso: 600, alpha: 0.8, espaco: 1 });
  return c;
}

// 6. Forma e fadiga: as duas linhas da carga nos 120 dias até o treino
function figForma(D, op) {
  const todos = formaFadiga(corridasDe(D), D.data);
  const dias = todos.slice(-120);
  const hoje = dias.at(-1);
  const c = novaTela(1040);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  p.texto(MAIUSC(t("Forma e fadiga")), M, 180, { tam: 72, peso: 700 });
  const bloco = (x, rot, valor, cor, alinhar) => {
    p.texto(MAIUSC(rot), x, 260, { tam: 28, peso: 600, alpha: 0.8, espaco: 1.5, alinhar });
    p.texto(valor, x, 360, { tam: 104, peso: 700, cor, alinhar });
  };
  bloco(M, t("Forma"), num(hoje.forma), p.acento, "left");
  bloco(LARGURA / 2, t("Fadiga"), num(hoje.fadiga), BRANCO, "center");
  bloco(LARGURA - M, t("Equilíbrio"), `${sinal(Math.round(hoje.equilibrio))}${num(Math.abs(hoje.equilibrio))}`, BRANCO, "right");
  const r = { x: M, y: 430, w: LARGURA - 2 * M, h: 440 };
  const maior = Math.max(10, ...dias.map((x) => Math.max(x.forma, x.fadiga))) * 1.1;
  const X = (i) => r.x + (i / (dias.length - 1)) * r.w;
  const Y = (v) => r.y + r.h - (v / maior) * r.h;
  p.linha([[r.x, r.y + r.h], [r.x + r.w, r.y + r.h]], { larg: 2, alpha: 0.5, comSombra: false });
  const forma = dias.map((x, i) => [X(i), Y(x.forma)]);
  p.area(forma, r.y + r.h, { cor: p.acento, alpha: 0.35 });
  p.linha(dias.map((x, i) => [X(i), Y(x.fadiga)]), { larg: 3, alpha: 0.9 });
  p.linha(forma, { cor: p.acento, larg: 6 });
  p.bola(...forma.at(-1), 10);
  // os meses embaixo
  dias.forEach((x, i) => {
    if (x.data.getDate() !== 1) return;
    p.linha([[X(i), r.y + r.h], [X(i), r.y + r.h + 14]], { larg: 2, alpha: 0.6, comSombra: false });
    p.texto(MAIUSC(MESES_CURTOS[x.data.getMonth()]), X(i) + 8, r.y + r.h + 44, { tam: 26, peso: 600, alpha: 0.8 });
  });
  p.texto(MAIUSC(t("Forma: carga dos últimos 42 dias. Fadiga: dos últimos 7.")), M, 960, { tam: 26, peso: 500, alpha: 0.7, max: LARGURA - 2 * M });
  p.texto(MAIUSC(t("Pelo esforço relativo do Strava, só corridas")), M, 1000, { tam: 26, peso: 500, alpha: 0.55, max: LARGURA - 2 * M });
  return c;
}

// 7. Tiros: cada repetição do intervalado, pelas voltas do relógio
function nomeDosTiros(tiros) {
  const ds = tiros.map((x) => x.m).sort((a, b) => a - b);
  const mediana = ds[Math.floor(ds.length / 2)];
  const ts = tiros.map((x) => x.se || x.s).sort((a, b) => a - b);
  // todos com o mesmo tempo (±3 s): os tiros eram por tempo
  if (ts.at(-1) - ts[0] <= 6 && ds.at(-1) - ds[0] > 60) return `${tiros.length} × ${relogio(ts[Math.floor(ts.length / 2)])}`;
  const m = mediana >= 950 ? `${num(Math.round(mediana / 100) / 10, mediana % 1000 > 50 && mediana % 1000 < 950 ? 1 : 0)} KM` : `${num(Math.round(mediana / 50) * 50)} M`;
  return `${tiros.length} × ${m}`;
}
function figTiros(D, op) {
  const v = voltasUteis(D.a);
  const tiros = v.filter((x) => x.tiro);
  const linhas = Math.min(tiros.length, 12);
  const c = novaTela(470 + linhas * 74);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  p.texto(nomeDosTiros(tiros), M - 4, 230, { tam: 150, peso: 700, max: LARGURA - 2 * M });
  const media = tiros.reduce((a, x) => a + x.s, 0) / tiros.reduce((a, x) => a + x.m / 1000, 0);
  const rapido = Math.min(...tiros.map((x) => x.ritmo));
  listaDeNumeros(p, [[t("Média dos tiros"), ritmoKm(media), true], [t("Mais rápido"), ritmoKm(rapido)]], M, 300, { passo: 46, tam: 32 });
  const rx = 470, rw = 300;
  const lentos = Math.max(...tiros.map((x) => x.ritmo));
  tiros.slice(0, linhas).forEach((x, i) => {
    const y = 440 + i * 74;
    p.texto(`${i + 1}`, M, y, { tam: 40, peso: 700, cor: p.acento });
    p.texto(x.m < 1000 ? `${num(x.m)} M` : distTxt(x.m), M + 70, y, { tam: 34, peso: 600 });
    p.texto(relogio(x.se || x.s), M + 260, y, { tam: 34, peso: 600, alpha: 0.85 });
    // barra: maior = mais rápido
    const f = lentos > rapido ? 0.35 + 0.65 * ((lentos - x.ritmo) / (lentos - rapido)) : 1;
    p.caixa(rx, y - 26, rw, 22, { larg: 0, preencher: BRANCO, alphaFundo: 0.12 });
    p.caixa(rx, y - 26, rw * f, 22, { larg: 0, preencher: x.ritmo === rapido ? BRANCO : p.acento, alphaFundo: 1 });
    p.texto(ritmoKm(x.ritmo), LARGURA - M - (x.hr ? 120 : 0), y, { tam: 34, peso: 700, alinhar: "right" });
    if (x.hr) p.texto(`${x.hr}`, LARGURA - M, y, { tam: 34, peso: 600, alinhar: "right", alpha: 0.75 });
  });
  if (tiros.some((x) => x.hr)) p.texto("BPM", LARGURA - M, 384, { tam: 24, peso: 600, alpha: 0.6, alinhar: "right" });
  return c;
}

// 8. Ritmo no plano: o ritmo de cada km e o mesmo esforço sem as subidas, com a altimetria embaixo
function figGap(D, op) {
  const g = ritmoAjustado(serieDe(D));
  const c = novaTela(1080);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  p.texto(MAIUSC(t("Ritmo no plano")), M, 180, { tam: 72, peso: 700 });
  const w = p.texto(relogio(g.ajustado), M - 4, 340, { tam: 160, peso: 700, cor: p.acento });
  p.texto(`/${U()}`, M + w + 8, 340, { tam: 56, peso: 600, cor: p.acento });
  p.texto(MAIUSC(t("Ritmo ajustado à subida")), M, 392, { tam: 30, peso: 600, espaco: 1.5 });
  p.texto(ritmoKm(g.ritmo), LARGURA - M, 300, { tam: 64, peso: 700, alinhar: "right" });
  p.texto(MAIUSC(t("Ritmo real")), LARGURA - M, 344, { tam: 28, peso: 600, alinhar: "right", alpha: 0.75, espaco: 1.5 });
  const kms = g.kms;
  const r = { x: M + 70, y: 460, w: LARGURA - 2 * M - 70, h: 340 };
  const vals = kms.flatMap((k) => [k.ritmo, k.ajustado]);
  // um km com parada não pode achatar o resto: a escala vai até 75 s acima da mediana, e o que passa fica na borda
  const med = [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)];
  const lo = Math.min(...vals) - 8, hi = Math.min(Math.max(...vals), med + 75) + 8;
  const X = (i) => r.x + (kms.length === 1 ? r.w / 2 : (i / (kms.length - 1)) * r.w);
  const Y = (v) => r.y + ((Math.min(v, hi) - lo) / (hi - lo)) * r.h; // mais rápido em cima
  [lo + 8, (lo + hi) / 2, hi - 8].forEach((v) => p.texto(relogio(v), r.x - 16, Y(v) + 10, { tam: 24, peso: 500, alpha: 0.7, alinhar: "right" }));
  p.linha(kms.map((k, i) => [X(i), Y(k.ritmo)]), { larg: 3, alpha: 0.85 });
  p.linha(kms.map((k, i) => [X(i), Y(k.ajustado)]), { cor: p.acento, larg: 6 });
  kms.forEach((k, i) => { if (kms.length <= 25 || i % 2 === 0) p.texto(`${k.km}`, X(i), r.y + r.h + 40, { tam: 24, peso: 500, alpha: 0.7, alinhar: "center" }); });
  p.texto("KM", r.x - 16, r.y + r.h + 40, { tam: 24, peso: 500, alpha: 0.7, alinhar: "right" });
  if (serieDe(D)?.alt?.some((v) => v != null)) perfilFino(p, D, { x: r.x, y: 960, w: r.w, h: 70 }, "max");
  return c;
}

// 9. Mesmo percurso: o treino contra a última vez no mesmo caminho, km a km
function figMesmaRota(D, op) {
  const A = D.mesma.anterior;
  const hoje = parciais(D).filter((x) => x.inteira);
  const antes = (D.mesma.parciais || []).filter((x) => x.m >= 950 && x.s);
  const n = Math.min(hoje.length, antes.length, 22);
  const c = novaTela(560 + n * 52);
  const p = pincel(c, op);
  p.grade();
  cabecalho(p, D, 80);
  p.texto(MAIUSC(t("Mesmo percurso")), M, 176, { tam: 64, peso: 700 });
  const dif = D.a.s - A.s * (D.a.m / A.m);
  const w = p.texto(relogioSinal(dif), M - 4, 330, { tam: 150, peso: 700, cor: dif <= 0 ? p.acento : BRANCO });
  p.texto(MAIUSC(dif <= 0 ? t("Mais rápido") : t("Mais lento")), M + w + 24, 270, { tam: 34, peso: 700 });
  p.texto(MAIUSC(t("que em {data}", { data: dataLonga(A.data) })), M + w + 24, 314, { tam: 30, peso: 500, alpha: 0.8 });
  listaDeNumeros(p, [[t("Hoje"), `${relogio(D.a.s)}  ·  ${ritmoTxt(ritmoDe(D.a.m, D.a.s))}`, true], [dataCurta(A.data), `${relogio(A.s)}  ·  ${ritmoTxt(ritmoDe(A.m, A.s))}`]], M, 400, { passo: 46, tam: 32 });
  // km a km: barra para a esquerda (laranja) quando hoje foi mais rápido
  const meio = LARGURA / 2 + 60;
  const difs = Array.from({ length: n }, (_, i) => hoje[i].s - antes[i].s);
  const escala = Math.max(5, ...difs.map(Math.abs));
  p.linha([[meio, 500], [meio, 520 + n * 52]], { larg: 2, alpha: 0.6, comSombra: false });
  difs.forEach((d, i) => {
    const y = 540 + i * 52;
    p.texto(`KM ${i + 1}`, M, y + 2, { tam: 28, peso: 600, alpha: 0.85 });
    const bw = (Math.abs(d) / escala) * 300;
    if (bw > 0) p.caixa(d < 0 ? meio - bw : meio, y - 22, Math.max(3, bw), 26, { larg: 0, preencher: d < 0 ? p.acento : BRANCO, alphaFundo: d < 0 ? 1 : 0.7 });
    p.texto(Math.abs(d) < 1 ? "=" : `${d < 0 ? "−" : "+"}${num(Math.abs(Math.round(d)))} S`, d < 0 ? meio + 16 : meio - 16, y + 2, { tam: 26, peso: 700, alinhar: d < 0 ? "left" : "right" });
  });
  if (D.mesma.vezes > 1) p.texto(MAIUSC(t("{n}ª vez neste percurso", { n: D.mesma.vezes + 1 })), M, 560 + n * 52 - 20, { tam: 26, peso: 500, alpha: 0.6, espaco: 1 });
  return c;
}

// quando cada figura nova pode ser feita
const temSerieFc = (D) => serieDe(D)?.hr?.filter(Boolean).length > 10;
const FIGURAS_LEITURA = {
  // as que só aparecem quando o treino tem o que contar
  contexto: [
    { id: "tiros", nome: () => t("Tiros"), pronta: (D) => D.a.tp === "intervalado" && (voltasUteis(D.a) || []).filter((x) => x.tiro).length >= 3, desenhar: figTiros },
    { id: "mesmarota", nome: () => t("Mesmo percurso"), pronta: (D) => !!D.mesma?.anterior && (D.mesma.parciais || []).filter((x) => x.m >= 950).length >= 2 && parciais(D).filter((x) => x.inteira).length >= 2, desenhar: figMesmaRota },
    { id: "base", nome: () => t("Base aeróbica"), pronta: (D) => D.a.tp !== "intervalado" && D.a.s >= 40 * 60 && temSerieFc(D) && !!desacoplamento(serieDe(D)), desenhar: figBase },
    { id: "ranking", nome: () => t("Ranking pessoal"), pronta: (D) => { const r = entreParecidas(D.a, corridasDe(D)); return !!r && D.a.tp !== "intervalado" && r.total >= 8 && r.posRitmo <= 5; }, desenhar: figRanking },
    { id: "gap", nome: () => t("Ritmo no plano"), pronta: (D) => { const g = ritmoAjustado(serieDe(D)); return !!g && D.a.m >= 3000 && g.kms.length >= 3 && ((D.a.el || 0) >= 50 || Math.abs(g.ritmo - g.ajustado) >= 4); }, desenhar: figGap },
  ],
  // as que valem para qualquer corrida
  sempre: [
    { id: "semana", nome: () => t("Semana"), pronta: (D) => ["corrida", "caminhada"].includes(grupoDe(D.a.t)) && D.atividades.length > 0, desenhar: figSemana },
    { id: "hojefaria", nome: () => t("Hoje eu faria"), pronta: (D) => grupoDe(D.a.t) === "corrida" && !!vdotDoTreino(D), desenhar: figHojeFaria },
    { id: "oitentavinte", nome: () => "80/20", pronta: (D) => { if (grupoDe(D.a.t) !== "corrida") return false; const z = zonasDoMes(D); return z.n >= 3 && z.total >= 2 * 3600; }, desenhar: figOitentaVinte },
    { id: "forma", nome: () => t("Forma e fadiga"), pronta: (D) => grupoDe(D.a.t) === "corrida" && corridasDe(D).length >= 20, desenhar: figForma },
  ],
};

export const FIGURAS = [
  { id: "recorde", nome: () => t("Recorde pessoal"), pronta: (D) => recordesDoTreino(D).length > 0, desenhar: figRecorde },
  { id: "finalhundred", nome: () => "The Final Hundred", pronta: prontaFh, desenhar: figFinalHundred },
  { id: "resumo", nome: () => t("Resumo"), pronta: (D) => D.a.m > 0 && D.a.s > 0, desenhar: (D, op) => figResumo(D, op, ["tempo", "distancia", "ritmo", "fc", "subida", "cadencia", "potencia", "calorias"]) },
  { id: "destaque", nome: () => t("Distância em destaque"), pronta: (D) => D.a.m > 0 && D.a.s > 0, desenhar: figDestaque },
  { id: "tecnico", nome: () => t("Resumo técnico"), pronta: (D) => medidas(D, ["esforco", "potencia", "potenciaPond", "cadencia", "fcmax", "energia", "calorias", "temperatura"], 6).length >= 4, desenhar: (D, op) => figResumo(D, op, ["esforco", "potencia", "potenciaPond", "cadencia", "fcmax", "energia", "calorias", "temperatura"]) },
  { id: "parciais", nome: () => t("Parciais"), pronta: (D) => parciais(D).length >= 2, desenhar: figParciais },
  { id: "barras", nome: () => t("Ritmo por km"), pronta: (D) => parciais(D).filter((x) => x.inteira).length >= 3, desenhar: figBarras },
  { id: "altimetria", nome: () => t("Altimetria e FC"), pronta: (D) => serieDe(D)?.alt?.some((v) => v != null), desenhar: figAltimetria },
  { id: "curvafc", nome: () => t("Curva de FC"), pronta: (D) => serieDe(D)?.hr?.filter(Boolean).length > 10, desenhar: figCurvaFc },
  { id: "zonas", nome: () => t("Zonas de FC"), pronta: (D) => serieDe(D)?.hr?.filter(Boolean).length > 10 && D.zonas?.length >= 3, desenhar: figZonas },
  { id: "rota", nome: () => t("Rota com marcos"), pronta: (D) => !!D.a.rota && D.a.m >= 2000 && parciais(D).length >= 2, desenhar: figRotaMarcos },
  { id: "trecho", nome: () => t("Melhor trecho"), pronta: (D) => !!D.a.rota && parciais(D).filter((x) => x.inteira).length >= 3, desenhar: figMelhorTrecho },
  { id: "esforcos", nome: () => t("Melhores esforços"), pronta: (D) => (D.a.esforcos || []).filter((e) => e.t).length >= 2, desenhar: figEsforcos },
  { id: "antes", nome: () => t("Antes e agora"), pronta: (D) => !!D.anterior || recordesBatidos(D).length > 0, desenhar: figAntesAgora },
  { id: "cadencia", nome: () => t("Cadência e potência"), pronta: (D) => D.x?.serie?.cad?.some(Boolean) && D.x?.serie?.w?.some(Boolean), desenhar: figCadenciaPotencia },
  { id: "condicoes", nome: () => t("Condições"), pronta: () => true, desenhar: figCondicoes },
  { id: "percurso", nome: () => t("Dados do percurso"), pronta: (D) => serieDe(D)?.alt?.some((v) => v != null), desenhar: figDadosPercurso },
  { id: "trintadias", nome: () => t("Últimos 30 dias"), pronta: (D) => D.atividades.length > 0, desenhar: figUltimos30 },
  { id: "rotaritmo", nome: () => t("Rota pelo ritmo"), pronta: (D) => !!D.a.rota && serieDe(D)?.v?.filter((v) => v > 0.8).length > 20 && parciais(D).filter((x) => x.inteira).length >= 2, desenhar: figRotaRitmo },
  { id: "rotaplacar", nome: () => t("Rota e números"), pronta: (D) => !!D.a.rota && D.a.m >= 1000, desenhar: figRotaPlacar },
  { id: "painel", nome: () => t("Painel do percurso"), pronta: (D) => !!D.a.rota && D.a.m >= 1000, desenhar: figPainel },
  { id: "rotavertical", nome: () => t("Rota vertical"), pronta: (D) => !!D.a.rota && D.a.m >= 1000, desenhar: figRotaVertical },
  { id: "esforco", nome: () => t("Esforço"), pronta: (D) => !!posicaoDoEsforco(D) && D.a.m > 0, desenhar: figEsforco },
  { id: "splits", nome: () => t("Splits por km"), pronta: (D) => parciais(D).filter((x) => x.inteira).length >= 2, desenhar: figSplits },
  { id: "melhorkm", nome: () => t("Melhor km"), pronta: (D) => parciais(D).filter((x) => x.inteira).length >= 2, desenhar: figMelhorKm },
];
// as figuras de leitura: as que dependem do treino logo depois do resumo, as que valem sempre no fim
FIGURAS.splice(FIGURAS.findIndex((f) => f.id === "resumo") + 1, 0, ...FIGURAS_LEITURA.contexto);
FIGURAS.push(...FIGURAS_LEITURA.sempre);

// o PNG da figura (para baixar, copiar ou compartilhar)
let logoDopa = null;

export const pngDe = (canvas) => new Promise((r) => canvas.toBlob(r, "image/png"));
export const jpgDe = (canvas, q = 0.92) => new Promise((r) => canvas.toBlob(r, "image/jpeg", q));

// espera a letra condensada carregar: sem ela, o canvas desenharia com a letra reserva
export async function carregarFonte() {
  if (!document.fonts?.load) return;
  // a página inicial não pede a letra condensada no <head>: vem aqui, só quando a janela abre
  if (![...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href.includes("Barlow+Condensed"))) {
    const folha = Object.assign(document.createElement("link"), {
      rel: "stylesheet",
      href: "https://fonts.googleapis.com/css2?family=Barlow:wght@400&family=Barlow+Condensed:wght@500;600;700&display=swap",
    });
    await new Promise((r) => {
      folha.onload = folha.onerror = r;
      document.head.append(folha);
    });
  }
  // a logo da DOPA, da figura do The Final Hundred
  if (!logoDopa) {
    logoDopa = new Image();
    logoDopa.src = "assets/img/dopa.png";
  }
  // as letras da página do desafio da DOPA: Inter e Geist Mono
  if (![...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href.includes("Geist+Mono"))) {
    const folha = Object.assign(document.createElement("link"), {
      rel: "stylesheet",
      href: "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@500&family=Inter:wght@300;400&display=swap",
    });
    await new Promise((r) => {
      folha.onload = folha.onerror = r;
      document.head.append(folha);
    });
  }
  await Promise.all([
    logoDopa.decode().catch(() => {}),
    document.fonts.load('300 40px Inter'),
    document.fonts.load('400 40px Inter'),
    document.fonts.load('500 40px "Geist Mono"'),
    ...[500, 600, 700].map((p) => document.fonts.load(`${p} 40px "Barlow Condensed"`)),
    // a Barlow sem condensar, dos splits no estilo da pista
    document.fonts.load('400 40px "Barlow"'),
    // o cartão da figura "Esforço" imita o app e usa a letra do site
    ...[500, 700].map((p) => document.fonts.load(`${p} 40px Manrope`)),
  ]);
}
