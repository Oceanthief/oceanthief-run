// Funções usadas por todas as páginas: idioma, dados, formatos, unidades, tema e dicas.
import TRADUCOES from "./traducoes.js";

// ----------------------------------------------------------------- idioma
// O texto em português é a própria chave: t("Recordes") vira "Records" em inglês.
// Sem tradução, aparece o português.
export const IDIOMAS = { pt: "pt-BR", en: "en-US", es: "es-ES" };
const CHAVE_IDIOMA = "strava-site:idioma";
export const idioma = escolherIdioma();
export const LOCALE = IDIOMAS[idioma];
document.documentElement.lang = LOCALE;

// ?lang=en no endereço > a escolha guardada > o idioma do navegador > inglês
function escolherIdioma() {
  const daUrl = new URLSearchParams(location.search).get("lang");
  if (IDIOMAS[daUrl]) {
    gravarPreferencia(CHAVE_IDIOMA, daUrl);
    return daUrl;
  }
  const salvo = lerPreferencia(CHAVE_IDIOMA, null);
  if (IDIOMAS[salvo]) return salvo;
  for (const l of navigator.languages || [navigator.language || ""]) {
    const c = String(l).slice(0, 2).toLowerCase();
    if (IDIOMAS[c]) return c;
  }
  return "en";
}

export function trocarIdioma(novo) {
  if (!IDIOMAS[novo] || novo === idioma) return;
  gravarPreferencia(CHAVE_IDIOMA, novo);
  const url = new URL(location.href);
  url.searchParams.delete("lang");
  location.href = url.href;
}

// "zona|Ritmo": o que vem antes da barra só separa frases iguais em português com traduções diferentes
export function t(texto, vars) {
  let s = idioma === "pt" ? null : TRADUCOES[idioma]?.[texto];
  if (s == null) s = texto.includes("|") ? texto.slice(texto.indexOf("|") + 1) : texto;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

// singular ou plural: plural(3, "{n} treino", "{n} treinos")
export const plural = (n, um, varios) => t(n === 1 ? um : varios, { n: num(n) });

// textos do perfil.json e do plano.json: {"pt": ..., "en": ..., "es": ...} ou só o português
export function tr(v) {
  if (v && typeof v === "object" && !Array.isArray(v) && ("pt" in v || "en" in v || "es" in v)) return v[idioma] ?? v.pt ?? v.en ?? v.es;
  return v;
}
// o mesmo, e o português que estiver no dicionário também é traduzido
export const tx = (v) => {
  const x = tr(v);
  return typeof x === "string" ? t(x) : x;
};

// textos fixos do HTML: data-t traduz o texto do elemento; data-t-aria, o aria-label
for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t || el.textContent.trim());
for (const el of document.querySelectorAll("[data-t-aria]")) el.setAttribute("aria-label", t(el.getAttribute("aria-label")));

// ---------------------------------------------------------------- esportes
export const GRUPOS = {
  corrida: { nome: t("Corrida"), tipos: ["Run", "TrailRun", "VirtualRun"] },
  pedal: { nome: t("Pedal"), tipos: ["Ride", "GravelRide", "MountainBikeRide", "VirtualRide", "EBikeRide", "EMountainBikeRide", "Velomobile", "Handcycle"] },
  natacao: { nome: t("Natação"), tipos: ["Swim"] },
  caminhada: { nome: t("Caminhada"), tipos: ["Walk", "Hike", "Snowshoe"] },
  forca: { nome: t("Força e outros treinos"), tipos: ["WeightTraining", "Workout", "Crossfit", "HighIntensityIntervalTraining", "Yoga", "Pilates", "StairStepper", "Elliptical", "Rowing", "VirtualRow"] },
  outros: { nome: t("Outros"), tipos: [] },
};

const NOMES_TIPO = {
  Run: t("Corrida"), TrailRun: t("Trail"), VirtualRun: t("Esteira"), Ride: t("Pedal"), GravelRide: t("Gravel"),
  MountainBikeRide: t("Mountain bike"), VirtualRide: t("Rolo"), EBikeRide: t("Bike elétrica"), Swim: t("Natação"),
  Walk: t("Caminhada"), Hike: t("Trilha"), WeightTraining: t("Musculação"), Workout: t("Treino"), Crossfit: t("Crossfit"),
  HighIntensityIntervalTraining: t("HIIT"), Yoga: t("Yoga"), Pilates: t("Pilates"), Rowing: t("Remo"), VirtualRow: t("Remo indoor"),
  Elliptical: t("Elíptico"), StairStepper: t("Escada"), Soccer: t("Futebol"), Tennis: t("Tênis"), Surfing: t("Surfe"),
  StandUpPaddling: t("Stand up paddle"), Kayaking: t("Caiaque"), Canoeing: t("Canoa"), AlpineSki: t("Esqui"), Snowboard: t("Snowboard"),
};

export function grupoDe(tipo) {
  for (const [chave, g] of Object.entries(GRUPOS)) if (g.tipos.includes(tipo)) return chave;
  return "outros";
}

export const NOMES_ESFORCO = {
  "400m": "400 m", "1/2 mile": t("½ milha"), "1K": "1 km", "1 mile": t("1 milha"), "3K": "3 km", "2 mile": t("2 milhas"), "5K": "5 km",
  "10K": "10 km", "15K": "15 km", "10 mile": t("10 milhas"), "20K": "20 km", "Half-Marathon": t("Meia maratona"),
  "30K": "30 km", "Marathon": t("Maratona"), "50K": "50 km",
};

export const CONDICOES = [
  [t("Céu limpo"), (c) => c === 0], [t("Poucas nuvens"), (c) => c === 1 || c === 2], [t("Nublado"), (c) => c === 3],
  [t("Neblina"), (c) => c === 45 || c === 48], [t("Garoa"), (c) => c >= 51 && c <= 57], [t("Chuva"), (c) => (c >= 61 && c <= 67) || (c >= 80 && c <= 82)],
  [t("Neve"), (c) => (c >= 71 && c <= 77) || c === 85 || c === 86], [t("Tempestade"), (c) => c >= 95],
];
export const nomeCondicao = (c) => (c == null ? "" : CONDICOES.find(([, f]) => f(c))?.[0] || "");

export const nomeTipo = (tipo) => NOMES_TIPO[tipo] || tipo.replace(/([a-z])([A-Z])/g, "$1 $2");

// Os nomes que o Strava dá sozinho ("Morning Run", "Caminhada matinal") saem no idioma da conta, e a conta
// mudou de língua no meio do caminho. Aqui eles aparecem no idioma de quem visita. Nome escrito à mão fica
// como está; um emoji no fim ("Morning Run 🐢") não conta como nome escrito.
const ESPORTES_AUTO = {
  run: { en: "Run", pt: ["Corrida", "f"], es: ["Carrera", "f"] },
  walk: { en: "Walk", pt: ["Caminhada", "f"], es: ["Caminata", "f"] },
  forca: { en: "Weight Training", pt: ["Musculação", "f"], es: ["Entrenamiento de fuerza", "m"] },
  treino: { en: "Workout", pt: ["Treino", "m"], es: ["Entrenamiento", "m"] },
  swim: { en: "Swim", pt: ["Natação", "f"], es: ["Natación", "f"] },
  futebol: { en: "Football (Soccer)", pt: ["Futebol", "m"], es: ["Fútbol", "m"] },
  ride: { en: "Ride", pt: ["Pedal", "m"], es: ["Salida en bici", "f"] },
  hike: { en: "Hike", pt: ["Trilha", "f"], es: ["Excursión", "f"] },
};
const PERIODOS_AUTO = {
  manha: { en: "Morning", pt: { f: "matinal", m: "matinal" }, es: { f: "matutina", m: "matutino" } },
  almoco: { en: "Lunch", pt: "na hora do almoço", es: "al mediodía" },
  tarde: { en: "Afternoon", pt: { f: "vespertina", m: "vespertino" }, es: "por la tarde" },
  fim: { en: "Evening", pt: "ao entardecer", es: "al atardecer" },
  noite: { en: "Night", pt: { f: "noturna", m: "noturno" }, es: { f: "nocturna", m: "nocturno" } },
};
const EN_ESPORTE = { "Run": "run", "Walk": "walk", "Weight Training": "forca", "Workout": "treino", "Swim": "swim", "Football (Soccer)": "futebol", "Soccer": "futebol", "Ride": "ride", "Hike": "hike" };
const EN_PERIODO = { Morning: "manha", Lunch: "almoco", Afternoon: "tarde", Evening: "fim", Night: "noite" };
const PT_ESPORTE = { "corrida": "run", "caminhada": "walk", "musculação": "forca", "treino de musculação": "forca", "treino": "treino", "natação": "swim", "futebol": "futebol", "pedal": "ride", "trilha": "hike" };
const PT_PERIODO = { "matinal": "manha", "na hora do almoço": "almoco", "vespertina": "tarde", "vespertino": "tarde", "ao entardecer": "fim", "noturna": "noite", "noturno": "noite" };
const RE_AUTO_EN = new RegExp(`^(${Object.keys(EN_PERIODO).join("|")}) (${Object.keys(EN_ESPORTE).map((s) => s.replace(/[()]/g, "\\$&")).join("|")})(\\s+[^\\p{L}\\p{N}]*)?$`, "u");
const RE_AUTO_PT = new RegExp(`^(${Object.keys(PT_ESPORTE).sort((a, b) => b.length - a.length).join("|")}) (${Object.keys(PT_PERIODO).join("|")})(\\s+[^\\p{L}\\p{N}]*)?$`, "iu");

export function nomeTreino(nome) {
  const texto = String(nome ?? "");
  let esporte, periodo, resto;
  let m = RE_AUTO_EN.exec(texto);
  if (m) [esporte, periodo, resto] = [EN_ESPORTE[m[2]], EN_PERIODO[m[1]], m[3]];
  else if ((m = RE_AUTO_PT.exec(texto))) [esporte, periodo, resto] = [PT_ESPORTE[m[1].toLowerCase()], PT_PERIODO[m[2].toLowerCase()], m[3]];
  else return texto;
  const e = ESPORTES_AUTO[esporte];
  const p = PERIODOS_AUTO[periodo];
  if (idioma === "en") return `${p.en} ${e.en}${resto || ""}`;
  const [palavra, genero] = e[idioma] || e.pt;
  const quando = p[idioma] ?? p.pt;
  return `${palavra} ${typeof quando === "string" ? quando : quando[genero]}${resto || ""}`;
}
export const corGrupo = (g) => `var(--c-${g})`;

// o país no idioma da página, pelo código ("BR" vira Brasil, Brazil ou Brasil)
const fmtRegiao = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames([LOCALE], { type: "region" }) : null;
export function nomePais(lugar) {
  if (lugar?.cc && fmtRegiao) {
    try {
      return fmtRegiao.of(String(lugar.cc).toUpperCase());
    } catch {
      /* código desconhecido: usa o nome guardado */
    }
  }
  return lugar?.pais || "";
}

// ------------------------------------------------------------------ datas
export function dataLocal(texto) {
  const [d, h = "00:00"] = texto.split("T");
  const [ano, mes, dia] = d.split("-").map(Number);
  const [hh, mm] = h.split(":").map(Number);
  return new Date(ano, mes - 1, dia, hh, mm);
}

export const chaveDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function inicioSemana(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // semana começa na segunda
  return x;
}

const fmtDataCurta = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
const fmtDataLonga = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" });
const fmtDiaSemana = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });
const fmtHora = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" });
const fmtDiaCurto = new Intl.DateTimeFormat(LOCALE, { weekday: "short" });
const fmtMesCurto = new Intl.DateTimeFormat(LOCALE, { month: "short" });

const limpar = (s) => s.replace(/\./g, "").replace(/ de /g, " ");
export const dataCurta = (d) => limpar(fmtDataCurta.format(d));
export const dataLonga = (d) => limpar(fmtDataLonga.format(d));
export const diaSemana = (d) => fmtDiaSemana.format(d);
export const hora = (d) => fmtHora.format(d);
// de segunda a domingo (5 de janeiro de 2026 foi uma segunda-feira)
const semanaBase = Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 5 + i));
export const DIAS_CURTOS = semanaBase.map((d) => fmtDiaCurto.format(d).replace(/\./g, ""));
export const DIAS_LONGOS = semanaBase.map((d) => fmtDiaSemana.format(d).replace(/-feira$/, ""));
export const MESES_CURTOS = Array.from({ length: 12 }, (_, i) => fmtMesCurto.format(new Date(2026, i, 15)).replace(/\./g, ""));

export function quandoRelativo(d) {
  const hoje = new Date();
  const dias = Math.round((new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  if (dias === 0) return t("hoje, {hora}", { hora: hora(d) });
  if (dias === 1) return t("ontem, {hora}", { hora: hora(d) });
  if (dias < 7) return `${diaSemana(d)}, ${hora(d)}`;
  return d.getFullYear() === hoje.getFullYear() ? dataCurta(d) : dataLonga(d);
}

// ----------------------------------------------------- provas sem data e nomes
export const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const fmtMesAno = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" });

// prova ainda sem data: "previsao" pode ser um mês ("2027-07"), um semestre ("2027-S2") ou só o ano ("2027")
export function periodoPrevisto(prev) {
  const texto = String(prev || "").trim();
  let m = /^(\d{4})-(\d{2})$/.exec(texto);
  if (m) {
    const ini = new Date(+m[1], +m[2] - 1, 1);
    const nome = fmtMesAno.format(ini);
    return { ini, fim: new Date(+m[1], +m[2], 1), texto: nome.charAt(0).toLocaleUpperCase(LOCALE) + nome.slice(1), mes: true };
  }
  m = /^(\d{4})-S([12])$/i.exec(texto);
  if (m) {
    const primeiro = m[2] === "1";
    return {
      ini: new Date(+m[1], primeiro ? 0 : 6, 1),
      fim: new Date(+m[1], primeiro ? 6 : 12, 1),
      texto: primeiro ? t("1º semestre de {ano}", { ano: m[1] }) : t("2º semestre de {ano}", { ano: m[1] }),
    };
  }
  m = /^(\d{4})$/.exec(texto);
  if (m) return { ini: new Date(+m[1], 0, 1), fim: new Date(+m[1] + 1, 0, 1), texto: m[1] };
  return null;
}

// as edições anteriores de uma prova alvo: os treinos marcados como prova cujo nome bate com "busca"
export function edicoesDaProva(alvo, atividades) {
  if (!alvo?.busca) return [];
  let re;
  try {
    re = new RegExp(semAcento(alvo.busca), "i");
  } catch {
    return [];
  }
  return atividades.filter((a) => a.prova && a.grupo === "corrida" && re.test(semAcento(a.n))).sort((x, y) => x.data - y.data);
}

// --------------------------------------------------------------- números
// "always": em espanhol, 3658 também vira 3.658, como 21.245
const nf0 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0, useGrouping: "always" });
const nf1 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
export const num = (n, casas = 0) =>
  casas === 0 ? nf0.format(n) : new Intl.NumberFormat(LOCALE, { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: "always" }).format(n);
export const num1 = (n) => nf1.format(n);

// -------------------------------------------------------------- unidades
const CHAVE_UNIDADE = "strava-site:unidade";
let unidade = lerPreferencia(CHAVE_UNIDADE, "km");
const ouvintesUnidade = new Set();

export const getUnidade = () => unidade;
export function setUnidade(u) {
  unidade = u;
  gravarPreferencia(CHAVE_UNIDADE, u);
  ouvintesUnidade.forEach((f) => f(u));
}
export const aoMudarUnidade = (f) => ouvintesUnidade.add(f);

const MILHA = 1609.344;
export const rotuloDist = () => (unidade === "mi" ? "mi" : "km");
export const distValor = (m) => (unidade === "mi" ? m / MILHA : m / 1000);

// Somas e totais: as casas decimais acompanham o tamanho do número (1,55 km, 32,5 km, 1.050 km),
// para nunca arredondar uma caminhada de 1,55 km para "2 km".
function casasDist(v) {
  const a = Math.abs(v);
  return a >= 99.95 ? 0 : a >= 9.995 ? 1 : 2;
}

export function dist(m, casas) {
  const v = distValor(m);
  return `${num(v, casas ?? casasDist(v))} ${rotuloDist()}`;
}

// Um treino sozinho: sempre duas casas, o mesmo número que aparece no Strava e na página do treino.
export const distTreino = (m) => dist(m, 2);

export function elev(m) {
  return unidade === "mi" ? `${num(m * 3.28084)} ${t("pés")}` : `${num(m)} m`;
}

export function duracao(s) {
  // arredonda o total antes de separar: 1 h 59 min 40 s vira "2 h", não "1 h 60"
  const total = Math.round(s / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function relogio(s) {
  s = Math.round(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
}

// pace em s/km (ou s/mi)
export function paceSeg(metros, segundos) {
  if (!metros || !segundos) return null;
  return segundos / distValor(metros);
}

export function pace(metros, segundos) {
  const p = paceSeg(metros, segundos);
  if (!p || !isFinite(p)) return "–";
  return `${relogio(p)} /${rotuloDist()}`;
}

export function velocidade(metros, segundos) {
  if (!metros || !segundos) return "–";
  return `${num1(distValor(metros) / (segundos / 3600))} ${unidade === "mi" ? "mph" : "km/h"}`;
}

// ritmo do jeito que cada esporte fala
export function ritmo(a) {
  const g = a.grupo ?? grupoDe(a.t);
  if (!a.m || !a.s) return "";
  if (g === "pedal") return velocidade(a.m, a.s);
  if (g === "natacao") return `${relogio(a.s / (a.m / 100))} /100 m`;
  return pace(a.m, a.s);
}

// ------------------------------------------------------------------ tema
const CHAVE_TEMA = "strava-site:tema";
const ouvintesTema = new Set();

export function temaAtual() {
  return document.documentElement.dataset.tema;
}

export function iniciarTema() {
  const salvo = lerPreferencia(CHAVE_TEMA, null);
  const sistema = window.matchMedia?.("(prefers-color-scheme: light)").matches ? "claro" : "escuro";
  document.documentElement.dataset.tema = salvo || sistema;
}

export function alternarTema() {
  const novo = temaAtual() === "claro" ? "escuro" : "claro";
  document.documentElement.dataset.tema = novo;
  gravarPreferencia(CHAVE_TEMA, novo);
  ouvintesTema.forEach((f) => f(novo));
}
export const aoMudarTema = (f) => ouvintesTema.add(f);

function lerPreferencia(chave, padrao) {
  try {
    return localStorage.getItem(chave) || padrao;
  } catch {
    return padrao;
  }
}

function gravarPreferencia(chave, valor) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    /* navegação privada: segue sem lembrar */
  }
}

// ------------------------------------------------------------------ dados
export async function buscarJSON(caminho, opcional = false) {
  try {
    const resp = await fetch(caminho, { cache: "no-cache" });
    if (!resp.ok) throw new Error(`${resp.status}`);
    return await resp.json();
  } catch (erro) {
    if (opcional) return null;
    throw new Error(t("Não consegui abrir {caminho} ({erro}).", { caminho, erro: erro.message }));
  }
}

export function prepararAtividades(lista) {
  return lista.map((a) => {
    const data = dataLocal(a.d);
    return { ...a, n: nomeTreino(a.n), data, dia: chaveDia(data), ano: data.getFullYear(), grupo: grupoDe(a.t) };
  });
}

export async function carregarTudo() {
  const [site, perfil, plano] = await Promise.all([
    buscarJSON("data/site.json"),
    buscarJSON("config/perfil.json", true),
    buscarJSON("config/plano.json", true),
  ]);
  site.atividades = prepararAtividades(site.atividades);
  for (const r of site.recordes || []) for (const x of r.top || []) x.n = nomeTreino(x.n);
  // "rascunho": true no plano.json esconde as semanas (a prova e a contagem continuam)
  if (plano?.rascunho) plano.semanas = [];
  return { site, perfil: perfil || {}, plano };
}

export function nomeSite(site, perfil) {
  const a = site.atleta || {};
  return perfil.nome_site || [a.nome, a.sobrenome].filter(Boolean).join(" ") || "Meu Strava";
}

// o nome curto do cabeçalho, como "Victor R."
export function nomeTopo(site, perfil) {
  if (perfil.nome_topo) return perfil.nome_topo;
  const a = site.atleta || {};
  if (a.nome) return a.sobrenome ? `${a.nome} ${a.sobrenome[0]}.` : a.nome;
  return nomeSite(site, perfil);
}

export function decodificarRota(texto) {
  const pontos = [];
  let i = 0, lat = 0, lng = 0;
  while (i < texto.length) {
    for (let eixo = 0; eixo < 2; eixo++) {
      let resultado = 0, desloc = 0, b;
      do {
        b = texto.charCodeAt(i++) - 63;
        resultado |= (b & 0x1f) << desloc;
        desloc += 5;
      } while (b >= 0x20);
      const delta = resultado & 1 ? ~(resultado >> 1) : resultado >> 1;
      if (eixo === 0) lat += delta;
      else lng += delta;
    }
    pontos.push([lat / 1e5, lng / 1e5]);
  }
  return pontos;
}

// a rota pode vir em trechos separados por espaço: as partes dentro das zonas de privacidade ficam de fora
export const trechosRota = (texto) =>
  String(texto || "")
    .split(" ")
    .filter(Boolean)
    .map(decodificarRota)
    .filter((p) => p.length > 1);

// --------------------------------------------------------------- HTML
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

// No site publicado, cada treino tem a sua página (t/123.html), com nome, distância e tempo na prévia do
// link (WhatsApp, Instagram...). O workflow cria essas páginas e marca o HTML com <meta name="previas">;
// fora dele (no computador), o link continua sendo atividade.html?id=123.
const COM_PREVIAS = !!document.querySelector('meta[name="previas"]');
export const linkTreino = (id) => (COM_PREVIAS ? `t/${encodeURIComponent(id)}.html` : `atividade.html?id=${encodeURIComponent(id)}`);

// No celular, listas compridas mostram só as primeiras e um botão para o resto. No computador, tudo
// aparece (é só CSS: o botão e os itens escondidos dependem da largura). "chave" lembra quem já abriu,
// para a lista não fechar de novo quando a seção é redesenhada; "aoAbrir" redesenha o que precisa medir
// a largura (gráficos escondidos são desenhados sem largura).
const listasAbertas = new Set();
export function recolherNoCelular(lista, { quantos, chave, aoAbrir } = {}) {
  if (!lista) return;
  const proximo = lista.nextElementSibling;
  if (proximo?.classList.contains("ver-mais-cel")) proximo.remove();
  const itens = [...lista.children];
  itens.forEach((el, i) => el.classList.toggle("extra-cel", i >= quantos));
  const escondidos = itens.length - quantos;
  if (escondidos < 2 || listasAbertas.has(chave)) {
    lista.classList.remove("recolhe-cel");
    return;
  }
  lista.classList.add("recolhe-cel");
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = "mais ver-mais-cel";
  botao.textContent = t("Mostrar mais {n}", { n: escondidos });
  botao.onclick = () => {
    listasAbertas.add(chave);
    lista.classList.remove("recolhe-cel");
    botao.remove();
    aoAbrir?.();
  };
  lista.after(botao);
}

// abas: [{valor, rotulo}] → botões com aria-pressed
export function abas(el, opcoes, atual, aoEscolher) {
  el.innerHTML = opcoes
    .map((o) => `<button type="button" data-valor="${esc(o.valor)}" aria-pressed="${o.valor === atual}">${o.cor ? `<i class="ponto" style="background:${o.cor}"></i>` : ""}${esc(o.rotulo)}</button>`)
    .join("");
  el.onclick = (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    $$("button", el).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    aoEscolher(b.dataset.valor);
  };
}

// ------------------------------------------------------------------ dicas
export function iniciarDicas() {
  const dica = document.createElement("div");
  dica.className = "dica";
  dica.setAttribute("role", "tooltip");
  document.body.append(dica);
  let alvo = null;
  const posicionar = (x, y) => {
    const r = dica.getBoundingClientRect();
    let left = x + 14, top = y - r.height - 12;
    if (left + r.width > innerWidth - 8) left = x - r.width - 14;
    if (top < 8) top = y + 18;
    dica.style.left = `${Math.max(8, left)}px`;
    dica.style.top = `${top}px`;
  };
  document.addEventListener("pointermove", (ev) => {
    const el = ev.target.closest?.("[data-dica]");
    if (!el) {
      if (alvo) dica.classList.remove("visivel");
      alvo = null;
      return;
    }
    if (el !== alvo) {
      alvo = el;
      dica.textContent = el.dataset.dica;
      dica.classList.add("visivel");
    }
    posicionar(ev.clientX, ev.clientY);
  });
  document.addEventListener("pointerleave", () => dica.classList.remove("visivel"));
  document.addEventListener("focusin", (ev) => {
    const el = ev.target.closest?.("[data-dica]");
    if (!el) return;
    const r = el.getBoundingClientRect();
    dica.textContent = el.dataset.dica;
    dica.classList.add("visivel");
    posicionar(r.left + r.width / 2, r.top);
  });
  document.addEventListener("focusout", () => dica.classList.remove("visivel"));
}

// ------------------------------------------------------- cabeçalho comum
const ICONE_AJUSTES = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>`;
const ICONE_MENU = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`;
const NOMES_IDIOMA = { pt: "Português", en: "English", es: "Español" };

// O cabeçalho: as páginas do site, um botão "Seções" (na página que tem seções) e um só botão de
// preferências (idioma, km/mi e tema). Em telas estreitas, páginas e seções ficam no botão "Menu".
// O Plano só entra na lista quando o plano está publicado; a Saúde, quando "saude": true no perfil.json;
// o Final Hundred, quando o perfil.json tem "final_hundred".
export function montarTopo({ nome, secoes = [], pagina = "", plano = false, saude = false, final = false }) {
  const paginas = [
    ["./", t("Início"), "inicio"],
    ["provas.html", t("Provas"), "provas"],
    ["evolucao.html", t("Evolução"), "evolucao"],
    ["pontos.html", t("O ano em pontos"), "pontos"],
    ["conquistas.html", t("Conquistas"), "conquistas"],
    ...(plano ? [["plano.html", t("Plano"), "plano"]] : []),
    ...(saude || pagina === "saude" ? [["saude.html", t("Saúde"), "saude"]] : []),
    // o desafio de dezembro de 2026 (final_hundred no perfil.json)
    ...(final || pagina === "final" ? [["final-hundred.html", "Final Hundred", "final"]] : []),
  ];
  const linkPagina = ([href, txt, id]) => `<a href="${href}"${id === pagina ? ' aria-current="page"' : ""}>${esc(txt)}</a>`;
  const topo = $(".topo");
  const opcoes = (grupo, itens, atual) =>
    `<div class="alternador" role="group" aria-label="${esc(grupo)}">${itens
      .map(([valor, rotulo, extra = ""]) => `<button type="button" data-valor="${valor}" aria-pressed="${valor === atual}"${extra}>${esc(rotulo)}</button>`)
      .join("")}</div>`;
  topo.innerHTML = `
    <div class="recipiente">
      <a class="marca" href="./">${esc(nome)}</a>
      <nav class="paginas" aria-label="${esc(t("Páginas"))}">${paginas.map(linkPagina).join("")}</nav>
      <div class="ajustes">
        <button type="button" class="botao-topo botao-menu${secoes.length ? "" : " so-estreito"}" aria-expanded="false" aria-controls="menu-secoes">${ICONE_MENU}<span class="rot-largo">${t("Seções")}</span><span class="rot-estreito">${t("Menu")}</span></button>
        <div class="preferencias">
          <button type="button" class="botao-topo" id="botao-pref" aria-expanded="false" aria-controls="painel-pref" title="${esc(t("Preferências"))}">${ICONE_AJUSTES}<span><span class="so-leitor">${esc(t("Preferências"))}: </span>${idioma.toUpperCase()}</span></button>
          <div class="painel-pref" id="painel-pref" hidden>
            <p>${t("Idioma")}</p>
            <div data-grupo="idioma">${opcoes(t("Idioma"), Object.keys(IDIOMAS).map((l) => [l, NOMES_IDIOMA[l], ` lang="${IDIOMAS[l]}"`]), idioma)}</div>
            <p>${t("Distância")}</p>
            <div data-grupo="unidade">${opcoes(t("Unidade de distância"), [["km", "km"], ["mi", t("milhas")]], unidade)}</div>
            <p>${t("Tema")}</p>
            <div data-grupo="tema">${opcoes(t("Tema"), [["escuro", t("Escuro")], ["claro", t("Claro")]], temaAtual())}</div>
          </div>
        </div>
      </div>
      <nav class="menu" id="menu-secoes" aria-label="${esc(t("Menu"))}">
        <div class="menu-paginas">${paginas.map(linkPagina).join("")}</div>
        ${secoes.length ? `<p class="menu-rotulo">${t("Nesta página")}</p><div class="menu-lista">${secoes.map(([href, txt]) => `<a href="${href}">${esc(txt)}</a>`).join("")}</div>` : ""}
      </nav>
    </div>`;

  // na página com foto de abertura, o cabeçalho fica transparente até a página rolar
  const marcar = () => topo.classList.toggle("rolou", window.scrollY > 24);
  window.addEventListener("scroll", marcar, { passive: true });
  marcar();

  const botaoPref = $("#botao-pref", topo);
  const painel = $("#painel-pref", topo);
  const botaoMenu = $(".botao-menu", topo);
  const fecharTudo = (excecao) => {
    if (excecao !== "pref") {
      painel.hidden = true;
      botaoPref.setAttribute("aria-expanded", "false");
    }
    if (excecao !== "menu" && botaoMenu) {
      topo.classList.remove("menu-aberto");
      botaoMenu.setAttribute("aria-expanded", "false");
    }
  };
  botaoPref.onclick = (ev) => {
    ev.stopPropagation();
    const abrir = painel.hidden;
    fecharTudo("pref");
    painel.hidden = !abrir;
    botaoPref.setAttribute("aria-expanded", String(abrir));
  };
  if (botaoMenu) {
    botaoMenu.onclick = (ev) => {
      ev.stopPropagation();
      const abrir = !topo.classList.contains("menu-aberto");
      fecharTudo("menu");
      topo.classList.toggle("menu-aberto", abrir);
      botaoMenu.setAttribute("aria-expanded", String(abrir));
    };
  }
  $("#menu-secoes", topo).onclick = (ev) => {
    if (ev.target.closest("a")) fecharTudo();
  };
  painel.onclick = (ev) => ev.stopPropagation();
  document.addEventListener("click", () => fecharTudo());
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") fecharTudo();
  });

  const marcarEscolha = (grupo, b) => $$(`[data-grupo="${grupo}"] button`, topo).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  $$('[data-grupo="idioma"] button', topo).forEach((b) => (b.onclick = () => trocarIdioma(b.dataset.valor)));
  $$('[data-grupo="unidade"] button', topo).forEach((b) => {
    b.onclick = () => {
      marcarEscolha("unidade", b);
      setUnidade(b.dataset.valor);
    };
  });
  $$('[data-grupo="tema"] button', topo).forEach((b) => {
    b.onclick = () => {
      marcarEscolha("tema", b);
      if (temaAtual() !== b.dataset.valor) alternarTema();
    };
  });
}


// a marca do Strava (Simple Icons, domínio público)
const LOGO_STRAVA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169"/></svg>`;

// O endereço que o GoatCounter guarda para a página: só o caminho, sem ?lang, ?utm_… e os modos de
// teste (a origem do ?utm_ ele lê à parte, em "Campaigns"). O treino conta sempre como t/<id>.html,
// venha a pessoa da página de prévia ou de atividade.html?id=. A página de visitas não conta (null).
export function caminhoContado(loc = location) {
  let p = loc.pathname.replace(/index\.html$/, "");
  if (/\/visitas\.html$/.test(p)) return null;
  const id = new URLSearchParams(loc.search).get("id");
  if (/\/atividade\.html$/.test(p) && /^\d+$/.test(id || "")) p = p.replace(/atividade\.html$/, `t/${id}.html`);
  return p || "/";
}

// Conta um clique como evento no GoatCounter (sem cookies; só no site publicado). `nome` é o evento
// ("seguir-strava"), `detalhe` o que diferencia (a página, a figura).
export function contarEvento(nome, detalhe = "") {
  try {
    window.goatcounter?.count?.({ path: detalhe ? `${nome}/${detalhe}` : nome, title: nome, event: true });
  } catch {}
}

// a página em que a pessoa está, para os eventos: "inicio", "provas", "treino"...
export function paginaAtual(loc = location) {
  const p = caminhoContado(loc) ?? loc.pathname;
  if (/\/t\/\d+\.html$/.test(p) || /atividade\.html$/.test(p)) return "treino";
  return p.split("/").pop().replace(/\.html$/, "") || "inicio";
}

// contador de visitas sem cookies (GoatCounter); só liga com "goatcounter" no perfil.json. O total no
// rodapé só aparece a partir de "visitas_a_partir_de" (1.000 se faltar): um número pequeno diz pouco.
function contarVisitas(codigo, minimo = 1000) {
  if (!/^[a-z0-9-]+$/.test(codigo || "") || /^(localhost|127\.)/.test(location.hostname)) return;
  const base = `https://${codigo}.goatcounter.com`;
  window.goatcounter = { ...(window.goatcounter || {}), path: () => caminhoContado() };
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.dataset.goatcounter = `${base}/count`;
  document.head.append(s);
  fetch(`${base}/counter/TOTAL.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const n = Number(String(d?.count ?? "").replace(/\D/g, ""));
      const el = $("#visitas");
      if (el && n && n >= minimo) {
        el.textContent = plural(n, "{n} visita", "{n} visitas");
        el.hidden = false;
      }
    })
    .catch(() => {});
}

export function montarRodape(site, perfil) {
  const gerado = site?.gerado_em ? new Date(site.gerado_em) : null;
  const links = perfil?.links || {};
  const stravaUrl = links.strava || (site?.atleta?.id ? `https://www.strava.com/athletes/${site.atleta.id}` : "https://www.strava.com");
  const feitoPor = perfil?.feito_por ?? "";
  $(".rodape").innerHTML = `
    <div class="recipiente fim-pagina">
      ${perfil?.nome_site ? `<p class="marca-rodape" aria-hidden="true">${esc(perfil.nome_site)}</p>` : ""}
      <p class="powered">${LOGO_STRAVA}<span>Powered by Strava</span></p>
      ${feitoPor ? `<p class="feito-por">Made by: ${esc(feitoPor)}</p>` : ""}
      <a class="seguir-strava" href="${esc(stravaUrl)}" target="_blank" rel="noopener">${LOGO_STRAVA}<span>Follow me on</span><b>Strava</b></a>
      ${perfil?.goatcounter ? `<p class="visitas" id="visitas" hidden></p>` : ""}
      <div class="creditos">
        <p>${gerado ? esc(t("Dados atualizados em {data}, às {hora}. O site se atualiza sozinho a cada treino registrado no Strava.", { data: dataLonga(gerado), hora: hora(gerado) })) : ""}</p>
        <p>${t("Mapas ©")} <a href="https://www.openstreetmap.org/copyright">${t("colaboradores do OpenStreetMap")}</a>. ${t("Clima:")} <a href="https://open-meteo.com">Open-Meteo</a>.${links.instagram ? ` <a href="${esc(links.instagram)}">Instagram</a>.` : ""}</p>
      </div>
    </div>`;
  $(".rodape .seguir-strava")?.addEventListener("click", () => contarEvento("seguir-strava", paginaAtual()));
  contarVisitas(perfil?.goatcounter, perfil?.visitas_a_partir_de ?? 1000);
}

// relógio da próxima prova
const timers = new WeakMap();
export function contagemRegressiva(el, alvo) {
  clearInterval(timers.get(el));
  const pintar = () => {
    let s = Math.max(0, Math.floor((alvo - new Date()) / 1000));
    const d = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60);
    el.innerHTML = `<span>${d}<small>d</small></span><span>${h}<small>h</small></span><span>${m}<small>min</small></span><span>${s % 60}<small>s</small></span>`;
    el.setAttribute("aria-label", t("Faltam {d} dias, {h} horas e {m} minutos", { d, h, m }));
    el.setAttribute("role", "timer");
  };
  pintar();
  timers.set(el, setInterval(pintar, 1000));
}

// redesenha gráficos quando a largura muda
const desenhos = new Set();
export function aoRedimensionar(f) {
  desenhos.add(f);
}
let ultimaLargura = innerWidth;
let espera;
addEventListener("resize", () => {
  clearTimeout(espera);
  espera = setTimeout(() => {
    if (Math.abs(innerWidth - ultimaLargura) < 4) return;
    ultimaLargura = innerWidth;
    desenhos.forEach((f) => f());
  }, 150);
});

export const reduzirMovimento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// ------------------------------------------------------ tela de carregamento
// A tela (no começo de cada HTML) sai quando o aviso "Carregando..." da página ([data-carregando]) some,
// ou seja, quando o conteúdo ou uma mensagem de erro toma o lugar dele. Na abertura, espera também a foto.
export function esconderCarregando() {
  const tela = document.getElementById("carregando");
  if (!tela || tela.classList.contains("saiu")) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      tela.classList.add("saiu");
      setTimeout(() => tela.remove(), 700);
    }),
  );
}

(function vigiarCarregando() {
  if (!document.getElementById("carregando")) return;
  const pronto = () => !document.querySelector("[data-carregando]");
  const sair = async () => {
    obs.disconnect();
    // a foto da abertura já vem pedida no <head>; espera ela, mas no máximo 1,5 s
    const foto = document.querySelector(".abertura img");
    if (foto?.decode) await Promise.race([foto.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    esconderCarregando();
  };
  const obs = new MutationObserver(() => pronto() && sair());
  obs.observe(document.body, { childList: true, subtree: true });
  if (pronto()) sair();
})();
