// Contas de treino usadas em várias páginas: o VDOT (Daniels e Gilbert) e os ritmos que saem dele, a
// carga de treino (forma e fadiga), o desacoplamento ritmo/FC, o tempo em cada zona de FC, o ritmo
// ajustado à subida, a posição entre corridas parecidas e o reconhecimento de um mesmo percurso.
// Só contas: nada aqui mexe na página.
import { chaveDia, trechosRota } from "./comum.js";
import { DISTANCIAS, esforcosEm, riegel } from "./previsao.js";

// ------------------------------------------------------------------ VDOT
// O VDOT é o "VO2máx de desempenho" das tabelas de Jack Daniels: a mesma conta transforma uma marca em
// um número e o número em tempos equivalentes para outras distâncias e em ritmos de treino.
// velocidade em metros por minuto
const vo2 = (v) => -4.6 + 0.182258 * v + 0.000104 * v * v;
// a fração do VO2máx que dá para sustentar por `min` minutos
const fracaoMax = (min) => 0.8 + 0.1894393 * Math.exp(-0.012778 * min) + 0.2989558 * Math.exp(-0.1932605 * min);

export function vdotDe(metros, segundos) {
  if (!(metros > 0 && segundos > 0)) return null;
  const min = segundos / 60;
  return vo2(metros / min) / fracaoMax(min);
}

// o tempo em `metros` de quem tem este VDOT (busca binária: o VDOT cai quando o tempo sobe)
export function tempoEquivalente(vdot, metros) {
  let lo = (metros / 1000) * 90; // 1:30 por km
  let hi = (metros / 1000) * 900; // 15:00 por km
  for (let i = 0; i < 60; i++) {
    const meio = (lo + hi) / 2;
    if (vdotDe(metros, meio) > vdot) lo = meio;
    else hi = meio;
  }
  return (lo + hi) / 2;
}

// a velocidade (m/min) em que o consumo é `alvo` ml/kg/min
const velocidadeDoVo2 = (alvo) => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (alvo + 4.6))) / (2 * 0.000104);
const segPorKm = (vMin) => 60000 / vMin;

// Os ritmos de treino de Daniels, em segundos por km: leve de 62% a 70% do VDOT, limiar a 88%,
// intervalado a 97,5% e repetição a 105%; o de maratona é o ritmo do tempo equivalente na maratona.
export function ritmosDeTreino(vdot) {
  if (!vdot) return null;
  const r = (f) => segPorKm(velocidadeDoVo2(f * vdot));
  return {
    leve: [r(0.62), r(0.7)], // do mais lento ao mais rápido
    maratona: tempoEquivalente(vdot, 42195) / 42.195,
    limiar: r(0.88),
    intervalado: r(0.975),
    repeticao: r(1.05),
  };
}

// as distâncias da tabela de equivalência (em metros)
export const DISTANCIAS_EQUIVALENCIA = [["1K", 1000], ["1 mile", 1609.344], ["3K", 3000], ["5K", 5000], ["10K", 10000], ["15K", 15000], ["Half-Marathon", 21097.5], ["Marathon", 42195]];
export const equivalencias = (vdot) => DISTANCIAS_EQUIVALENCIA.map(([nome, m]) => ({ nome, m, t: tempoEquivalente(vdot, m) }));

// O VDOT de agora: o maior entre as melhores marcas de 5 km para cima dos 12 meses até `ate`. Distâncias
// curtas ficam de fora (exageram o fôlego para provas longas), e um trecho de GPS impossível também.
const BASES_VDOT = new Set(["5K", "10K", "15K", "Half-Marathon", "30K", "Marathon"]);
export function vdotAtual(E, corridas, porId, ate = Date.now()) {
  const desde = ate - 365 * 864e5;
  let melhor = null;
  for (const [nome, d] of DISTANCIAS) {
    if (!BASES_VDOT.has(nome)) continue;
    for (const x of esforcosEm(E, corridas, porId, nome)) {
      const quando = x.data.getTime();
      if (quando < desde || quando > ate) continue;
      const v = vdotDe(d, x.t);
      if (v && v < 85 && (!melhor || v > melhor.vdot)) melhor = { vdot: v, nome, m: d, t: x.t, id: x.id, data: x.data, oficial: !!x.oficial };
    }
  }
  return melhor;
}

// A previsão para uma prova como faixa: o tempo equivalente pelo VDOT e as contas de Riegel a partir do
// melhor 5 km, 10 km e meia dos últimos 12 meses. A faixa vai do mais rápido ao mais lento deles.
export function faixaDePrevisao(E, corridas, porId, distAlvo, previsoesRiegel, ate = Date.now()) {
  const base = vdotAtual(E, corridas, porId, ate);
  const valores = (previsoesRiegel || []).map((p) => ({ origem: p.nome, t: p.previsto }));
  if (base) valores.push({ origem: "vdot", t: tempoEquivalente(base.vdot, distAlvo) });
  if (!valores.length) return null;
  const ts = valores.map((v) => v.t);
  return { de: Math.min(...ts), ate: Math.max(...ts), valores, base };
}
export { riegel };

// ------------------------------------------------------------------ séries
// o tempo de cada ponto da série: o real, se veio, ou a conta pela velocidade (séries antigas)
export function temposDaSerie(s) {
  if (s.t?.length === s.d.length) return s.t;
  const saida = [0];
  for (let i = 1; i < s.d.length; i++) {
    const v = ((s.v?.[i] || 0) + (s.v?.[i - 1] || 0)) / 2;
    saida.push(saida[i - 1] + (v > 0.3 ? (s.d[i] - s.d[i - 1]) / v : 0));
  }
  return saida;
}

// Desacoplamento: quanto a relação ritmo/FC piora da primeira para a segunda metade do treino. Os 10%
// iniciais ficam de fora (aquecimento), e os trechos parados também. Menos de 5% é a referência comum
// de base aeróbica firme. Não vale para treinos curtos: precisa de 20 minutos ou mais.
export function desacoplamento(s) {
  if (!s?.d?.length || !s.hr?.some(Boolean)) return null;
  const tt = temposDaSerie(s);
  const total = tt.at(-1) || 0;
  if (total < 20 * 60) return null;
  const ini = total * 0.1;
  const meio = ini + (total - ini) / 2;
  const m = [{ d: 0, t: 0, b: 0 }, { d: 0, t: 0, b: 0 }];
  for (let i = 1; i < s.d.length; i++) {
    const dt = tt[i] - tt[i - 1];
    const dd = s.d[i] - s.d[i - 1];
    const hr = s.hr[i];
    if (!hr || dt <= 0 || dd / dt < 0.8) continue;
    const quando = (tt[i] + tt[i - 1]) / 2;
    if (quando < ini) continue;
    const x = m[quando < meio ? 0 : 1];
    x.d += dd;
    x.t += dt;
    x.b += hr * dt;
  }
  if (m[0].t < 300 || m[1].t < 300) return null;
  const [a, b] = m.map((x) => ({ v: x.d / x.t, hr: x.b / x.t }));
  const ef1 = a.v / a.hr;
  const ef2 = b.v / b.hr;
  return { pct: ((ef1 - ef2) / ef1) * 100, v1: a.v, v2: b.v, hr1: a.hr, hr2: b.hr };
}

// segundos em cada zona de FC (as zonas do Strava: a última não tem teto)
export function tempoNasZonas(s, zonas) {
  const lista = (zonas || []).filter((z) => z.max !== 0);
  if (!s?.d?.length || !s.hr?.some(Boolean) || lista.length < 3) return null;
  const tt = temposDaSerie(s);
  const z = lista.map(() => 0);
  for (let i = 1; i < s.d.length; i++) {
    const dt = tt[i] - tt[i - 1];
    const hr = s.hr[i];
    if (!hr || dt <= 0 || dt > 180) continue;
    let k = lista.findIndex((x) => x.max < 0 || hr < x.max);
    if (k < 0) k = lista.length - 1;
    z[k] += dt;
  }
  return z.some(Boolean) ? z : null;
}

// Ritmo ajustado à subida: o ritmo que o mesmo esforço daria no plano. A curva é uma aproximação do
// custo de correr em cada inclinação (em %): subir 10% custa uns 38% a mais; descer até uns 10% ajuda
// (o mínimo fica perto de -10%, uns 12% mais barato) e, mais íngreme que isso, volta a custar.
export const custoDaInclinacao = (g) => {
  const x = Math.max(-30, Math.min(30, g));
  return 1 + 0.025 * x + 0.0013 * x * x;
};
export function ritmoAjustado(s) {
  if (!s?.d?.length || !s.alt?.some((v) => v != null)) return null;
  const tt = temposDaSerie(s);
  // a altitude passa por uma média de 5 pontos: o ruído do barômetro (ou do GPS) não vira ladeira
  const alt = s.alt.map((_, i) => {
    const janela = s.alt.slice(Math.max(0, i - 2), i + 3).filter((v) => v != null);
    return janela.length ? janela.reduce((a, b) => a + b, 0) / janela.length : null;
  });
  const kms = [];
  let t = 0, real = 0, plano = 0;
  for (let i = 1; i < s.d.length; i++) {
    const dd = s.d[i] - s.d[i - 1];
    const dt = tt[i] - tt[i - 1];
    if (dd <= 0 || dt <= 0) continue;
    const g = alt[i] != null && alt[i - 1] != null && dd >= 5 ? ((alt[i] - alt[i - 1]) / dd) * 100 : 0;
    const equiv = dd * custoDaInclinacao(g);
    const k = Math.floor((s.d[i] + s.d[i - 1]) / 2 / 1000);
    kms[k] ||= { km: k + 1, t: 0, real: 0, plano: 0, sobe: 0 };
    kms[k].t += dt;
    kms[k].real += dd;
    kms[k].plano += equiv;
    if (alt[i] != null && alt[i - 1] != null && alt[i] > alt[i - 1]) kms[k].sobe += alt[i] - alt[i - 1];
    t += dt;
    real += dd;
    plano += equiv;
  }
  if (real < 1000 || !t) return null;
  const lista = kms.filter((x) => x && x.real >= 300).map((x) => ({ ...x, ritmo: x.t / (x.real / 1000), ajustado: x.t / (x.plano / 1000) }));
  return { kms: lista, ritmo: t / (real / 1000), ajustado: t / (plano / 1000) };
}

// ------------------------------------------------------------------ carga
// A carga de cada dia, só com corridas: o esforço relativo do Strava (pela FC) e, nas corridas sem ele,
// o tempo em movimento vezes a mediana de pontos por minuto das que têm o número. Caminhadas ficam de
// fora de propósito: uma mudança de casa de 4 horas valeria mais que um mês de treino.
export function cargasPorDia(corridas) {
  const porMin = corridas.filter((a) => a.re && a.s > 600).map((a) => a.re / (a.s / 60)).sort((x, y) => x - y);
  const k = porMin.length >= 5 ? porMin[Math.floor(porMin.length / 2)] : 1.2;
  const porDia = new Map();
  for (const a of corridas) {
    const c = a.re || (a.s / 60) * k;
    const dia = chaveDia(a.data);
    porDia.set(dia, (porDia.get(dia) || 0) + c);
  }
  return { porDia, porMinuto: k };
}

// Forma (média exponencial de 42 dias da carga) e fadiga (de 7 dias), dia a dia, do primeiro treino até
// `ate`. O equilíbrio é forma menos fadiga: negativo no meio de um bloco duro, positivo descansado.
export function formaFadiga(corridas, ate = new Date()) {
  if (!corridas.length) return [];
  const { porDia } = cargasPorDia(corridas);
  const ini = new Date(Math.min(...corridas.map((a) => a.data.getTime())));
  const d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate(), 12);
  const fim = new Date(ate.getFullYear(), ate.getMonth(), ate.getDate(), 12);
  const saida = [];
  let forma = 0, fadiga = 0;
  for (; d <= fim; d.setDate(d.getDate() + 1)) {
    const carga = porDia.get(chaveDia(d)) || 0;
    forma += (carga - forma) / 42;
    fadiga += (carga - fadiga) / 7;
    saida.push({ data: new Date(d), carga, forma, fadiga, equilibrio: forma - fadiga });
  }
  return saida;
}

// Monotonia (Foster): média ÷ desvio da carga dos 7 dias; tensão: carga da semana × monotonia. Semanas
// com carga alta e todos os dias parecidos são as de mais cansaço acumulado. `dias` vem de formaFadiga.
export function monotonia(dias, i = dias.length - 1) {
  const semana = dias.slice(Math.max(0, i - 6), i + 1).map((x) => x.carga);
  if (semana.length < 7) return null;
  const soma = semana.reduce((a, b) => a + b, 0);
  const media = soma / 7;
  const desvio = Math.sqrt(semana.reduce((a, b) => a + (b - media) ** 2, 0) / 7);
  const mono = desvio > 0 ? media / desvio : null;
  return { soma, monotonia: mono, tensao: mono ? soma * mono : null };
}

// Razão aguda:crônica: carga dos últimos 7 dias contra a média semanal dos últimos 28. Popular, mas
// contestada como preditor de lesão; aqui só como curiosidade.
export function razaoAgudaCronica(dias, i = dias.length - 1) {
  if (i < 27) return null;
  const soma = (n) => dias.slice(i - n + 1, i + 1).reduce((a, x) => a + x.carga, 0);
  const cronica = soma(28) / 4;
  return cronica > 0 ? soma(7) / cronica : null;
}

// ------------------------------------------------------------------ comparações
// A posição do treino entre as corridas de distância parecida (15% para cada lado): pelo ritmo (do mais
// rápido) e pela FC média (da mais baixa). Corridas inseridas à mão ficam de fora.
export function entreParecidas(a, corridas) {
  if (!a?.m || !a.s || a.ma) return null;
  const lo = a.m * 0.85;
  const hi = a.m * 1.15;
  const lista = corridas.filter((x) => !x.ma && x.m >= lo && x.m <= hi && x.s > 0);
  if (lista.length < 5 || !lista.some((x) => x.id === a.id)) return null;
  const porRitmo = [...lista].sort((x, y) => x.s / x.m - y.s / y.m);
  const comFc = lista.filter((x) => x.hr);
  const porFc = [...comFc].sort((x, y) => x.hr - y.hr);
  return {
    total: lista.length,
    posRitmo: porRitmo.findIndex((x) => x.id === a.id) + 1,
    totalFc: comFc.length,
    posFc: a.hr ? porFc.findIndex((x) => x.id === a.id) + 1 : 0,
    de: Math.max(1, Math.round(lo / 1000)),
    ate: Math.round(hi / 1000),
  };
}

// metros entre dois pontos [lat, lng] (conta plana: serve para distâncias curtas)
const metros = (p, q) => {
  const k = Math.cos(((p[0] + q[0]) / 2) * (Math.PI / 180));
  return Math.hypot((p[0] - q[0]) * 110540, (p[1] - q[1]) * 111320 * k);
};

// n pontos espalhados por igual ao longo da rota (que pode vir em trechos)
function amostrarRota(trechos, n) {
  const pts = trechos.flat();
  if (pts.length < 2) return null;
  const acum = [0];
  for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + metros(pts[i - 1], pts[i]));
  const total = acum.at(-1);
  if (!total) return null;
  const saida = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const alvo = (total * k) / (n - 1);
    while (j < acum.length - 2 && acum[j + 1] < alvo) j++;
    const f = acum[j + 1] > acum[j] ? (alvo - acum[j]) / (acum[j + 1] - acum[j]) : 0;
    saida.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]);
  }
  return saida;
}

// O mesmo percurso feito antes: corridas anteriores com distância até 6% diferente, largada perto e a
// rota passando pelos mesmos lugares na mesma ordem (média de menos de 120 m entre 24 pontos da rota).
// `rotas`: Map do id para o texto da rota (data/rotas.json). Devolve a mais recente e quantas vezes.
export function mesmaRota(a, corridas, rotas) {
  const texto = rotas?.get(a.id);
  if (!texto || !a.ll || a.m < 1000) return null;
  const minha = amostrarRota(trechosRota(texto), 24);
  if (!minha) return null;
  const iguais = [];
  for (const x of corridas) {
    if (x.id === a.id || x.data >= a.data || x.ma || !x.ll || Math.abs(x.m - a.m) > a.m * 0.06) continue;
    if (metros(x.ll, a.ll) > 500) continue;
    const t = rotas.get(x.id);
    if (!t) continue;
    const outra = amostrarRota(trechosRota(t), 24);
    if (!outra) continue;
    const media = minha.reduce((s, p, i) => s + metros(p, outra[i]), 0) / minha.length;
    if (media < 120) iguais.push(x);
  }
  if (!iguais.length) return null;
  iguais.sort((x, y) => y.data - x.data);
  return { anterior: iguais[0], vezes: iguais.length };
}

// ------------------------------------------------------------------ calor
// Quanto o calor muda a eficiência (metros por batimento), descontando a forma do momento: sem esse
// desconto, os meses quentes que vêm depois de meses de treino parecem "ajudar". Regressão com duas
// variáveis (temperatura e forma) no logaritmo da eficiência; devolve a variação em % por °C e o
// intervalo de 95%. Só corridas de 5 km ou mais, sem provas e sem as inseridas à mão.
export function efeitoDoCalor(corridas, dias) {
  const formaDoDia = new Map(dias.map((x) => [chaveDia(x.data), x.forma]));
  const pts = [];
  for (const a of corridas) {
    const temp = a.cl?.[0];
    if (temp == null || !a.hr || a.ma || a.prova || a.in || a.m < 5000 || !a.s) continue;
    const f = formaDoDia.get(chaveDia(a.data));
    if (f == null) continue;
    pts.push([temp, f, Math.log(a.m / a.s / a.hr)]);
  }
  if (pts.length < 40) return null;
  // mínimos quadrados: y = b0 + b1·temp + b2·forma
  const X = pts.map(([x1, x2]) => [1, x1, x2]);
  const y = pts.map((p) => p[2]);
  const XtX = [0, 1, 2].map((i) => [0, 1, 2].map((j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
  const Xty = [0, 1, 2].map((i) => X.reduce((s, r, k) => s + r[i] * y[k], 0));
  const inv = inversa3(XtX);
  if (!inv) return null;
  const b = [0, 1, 2].map((i) => inv[i].reduce((s, v, j) => s + v * Xty[j], 0));
  const residuo = y.reduce((s, v, k) => s + (v - (b[0] + b[1] * X[k][1] + b[2] * X[k][2])) ** 2, 0);
  const sigma2 = residuo / (pts.length - 3);
  const erro = Math.sqrt(sigma2 * inv[1][1]);
  const pct = (x) => (Math.exp(x) - 1) * 100;
  const temps = pts.map((p) => p[0]).sort((p, q) => p - q);
  return { n: pts.length, porGrau: pct(b[1]), de: pct(b[1] - 1.96 * erro), ate: pct(b[1] + 1.96 * erro), tempMin: temps[0], tempMax: temps.at(-1) };
}

function inversa3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}
