// O plano contra os treinos de verdade. Para cada treino do plano.json: o tipo (rodagem leve, longão,
// limiar...), o ritmo alvo pelo VDOT do momento e a zona de FC; qual corrida do Strava corresponde a ele;
// e a aderência de cada semana e do plano inteiro. Só contas: nada aqui mexe na página.
//
// As mesmas regras (tipo pelo título, partes do treino e ritmos) existem em Python, em
// scripts/plano_comum.py, para o calendário (plano.ics) e o relógio (intervals.icu). Mudou uma, mude a outra.
import { ritmosDeTreino, tempoEquivalente, vdotAtual } from "./analise.js";

export const TIPOS = ["leve", "regenerativo", "longao", "maratona", "limiar", "intervalado", "fartlek", "subidas", "prova"];
const CORRIDA = new Set(["Run", "TrailRun", "VirtualRun"]);

// minúsculas e sem acento: "Longão" vira "longao"
const normal = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// os textos do plano podem vir como {"pt": ..., "en": ...}: as regras leem o português
const emPortugues = (v) => (v && typeof v === "object" ? v.pt ?? Object.values(v)[0] : v);
const chaveDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const diaDe = (texto) => {
  const [a, m, d] = String(texto).slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
};

// "4:40" vira 280 (segundos por km)
export function segundosDoRitmo(texto) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(texto ?? ""));
  return m ? +m[1] * 60 + +m[2] : null;
}

// ------------------------------------------------------------------ tipo do treino
// O tipo vem de "tipo" no plano.json, quando existe; senão, do título. A ordem das perguntas importa:
// "Longão de 27 km com 12 km no ritmo de maratona" é longão, e "8x1000 m + 4 km no ritmo de maratona"
// é intervalado (o ritmo de maratona é só da segunda parte).
export function tipoDoTreino(w) {
  if (TIPOS.includes(w?.tipo)) return w.tipo;
  if (w?.prova) return "prova";
  const x = normal(emPortugues(w?.titulo));
  if (/\blong(ao|oes|o)\b|long run/.test(x)) return "longao";
  if (/regenerativ|\btrote\b|recuperac/.test(x)) return "regenerativo";
  if (/fartlek/.test(x)) return "fartlek";
  if (/subida|ladeira|morro/.test(x)) return "subidas";
  if (/tempo run|limiar|threshold|cruise/.test(x)) return "limiar";
  const primeira = partesDoTitulo(x)[0];
  if (primeira?.ritmo === "maratona" || primeira?.ritmo === "prova") return "maratona";
  if (primeira?.reps > 1 || /\btiros?\b|intervalad|\bseries\b/.test(x)) return "intervalado";
  if (/ritmo de (prova|maratona)/.test(x)) return "maratona";
  if (/\bprova\b|meia maratona|\bmaratona\b|\b(21|42)k\b/.test(x)) return "prova";
  // "Rodagem leve", "Rodagem com 6 acelerações" e qualquer título desconhecido
  return "leve";
}

// As partes do treino escritas no título: "3x3 km", "5x1600 m no ritmo de meia", "10x1 min",
// "8x30 s", "12 km no ritmo de maratona". Sem repetição nem ritmo (o "27 km" do longão), a parte só diz
// o tamanho do treino e fica de fora.
const RE_PARTE = /(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(km|minutos?|min|m|segundos?|s)\b(?:\s+(?:no |em )?ritmo de (maratona|meia|10k|5k|prova|limiar))?/g;
export function partesDoTitulo(texto) {
  const x = normal(emPortugues(texto));
  const saida = [];
  for (const m of x.matchAll(RE_PARTE)) {
    const reps = m[1] ? +m[1] : 1;
    const valor = +m[2].replace(",", ".");
    const u = m[3];
    if (!(reps > 1 || m[4])) continue;
    // u: a unidade como está no título ("km", "m", "min" ou "s"), para mostrar do mesmo jeito
    const p = { reps, ritmo: m[4] || null };
    if (u === "km") Object.assign(p, { m: valor * 1000, u: "km" });
    else if (u === "m") Object.assign(p, { m: valor, u: "m" });
    else if (u.startsWith("min")) Object.assign(p, { s: valor * 60, u: "min" });
    else Object.assign(p, { s: valor, u: "s" });
    saida.push(p);
  }
  return saida;
}

// ------------------------------------------------------------------ ritmos
// Os ritmos de agora para o plano: os de Daniels pelo VDOT (analise.js), o ritmo equivalente da meia e
// dos 10 km (para "no ritmo de meia" e "no ritmo de 10K") e o ritmo da meta da prova (meta_pace).
// Tudo em segundos por km. Sem marca para o VDOT, só a meta (e os alvos que dependem do VDOT somem).
// `ate`: a data do VDOT (por padrão, agora).
export function ritmosDoPlano(E, corridas, porId, plano, ate = Date.now()) {
  const meta = segundosDoRitmo(plano?.prova?.meta_pace);
  const base = vdotAtual(E, corridas, porId, ate);
  if (!base) return meta ? { meta } : null;
  return {
    ...ritmosDeTreino(base.vdot),
    meia: tempoEquivalente(base.vdot, 21097.5) / 21.0975,
    dez: tempoEquivalente(base.vdot, 10000) / 10,
    meta,
    vdot: base.vdot,
    base,
  };
}

// A faixa de cada ritmo, do mais rápido ao mais lento (s/km). Leve: a faixa de Daniels; regenerativo:
// 15 a 30 s mais lento que o leve mais lento; maratona (pela meta, se houver), limiar, meia e 10 km: 5 s para cada lado;
// intervalado e repetição: 3 s para cada lado; meta da prova: o próprio ritmo.
export function faixaDoRitmo(tipo, r) {
  if (!r) return null;
  const em = (v, d) => (v ? [v - d, v + d] : null);
  switch (tipo) {
    case "leve":
      return r.leve ? [r.leve[1], r.leve[0]] : null;
    case "regenerativo":
      return r.leve ? [r.leve[0] + 15, r.leve[0] + 30] : null;
    case "maratona":
    case "prova":
      // o ritmo de maratona do plano é o da meta (o plano é para ela); sem meta, o M do VDOT
      return r.meta ? em(r.meta, 5) : em(r.maratona, 5);
    case "limiar":
      return em(r.limiar, 5);
    case "meia":
      return em(r.meia, 5);
    case "10k":
      return em(r.dez, 5);
    case "5k":
    case "intervalado":
      return em(r.intervalado, 3);
    case "repeticao":
      return em(r.repeticao, 3);
    case "meta":
      return r.meta ? [r.meta, r.meta] : null;
    default:
      return null;
  }
}

// o ritmo de cada tipo de treino (e das partes sem "no ritmo de ..." no título)
const RITMO_DO_TIPO = {
  leve: "leve",
  regenerativo: "regenerativo",
  longao: "leve",
  maratona: "maratona",
  limiar: "limiar",
  intervalado: "intervalado",
  fartlek: "intervalado",
  subidas: "subida",
  prova: "meta",
};

// As zonas de FC do Strava (site.json, zonas_fc) que combinam com cada ritmo, como segundo alvo.
const ZONAS_DO_RITMO = {
  leve: [1, 2],
  regenerativo: [1, 2],
  maratona: [2, 3],
  meta: [2, 3],
  limiar: [3, 4],
  meia: [3, 4],
  "10k": [4, 4],
  "5k": [4, 5],
  intervalado: [4, 5],
  repeticao: [4, 5],
  subida: [4, 5],
};

// {z: [de, até], bpm: [mín, máx]} (máx null: a última zona não tem teto)
export function zonaDoRitmo(ritmo, zonas) {
  const z = ZONAS_DO_RITMO[ritmo];
  const lista = (zonas || []).filter((x) => x && x.max !== 0);
  if (!z || lista.length < 5) return null;
  const de = lista[z[0] - 1];
  const ate = lista[z[1] - 1];
  return { z, bpm: [de.min || 0, ate.max > 0 ? ate.max : null] };
}

// "alvo" escrito no plano.json: "4:40" ou "4:30-4:40" (s/km, do mais rápido ao mais lento)
function alvoEscrito(v) {
  const partes = String(v ?? "").split(/\s*[-–]\s*/).map(segundosDoRitmo);
  if (!partes[0]) return null;
  const [a, b = partes[0]] = partes;
  return b ? [Math.min(a, b), Math.max(a, b)] : null;
}

// O alvo de um treino:
//   tipo     o tipo (tipoDoTreino);
//   ritmo    o ritmo principal ("leve", "limiar", "meta"...); faixa: [rápido, lento] em s/km, ou null;
//   partes   as partes de qualidade, cada uma com reps, m ou s, ritmo e faixa (só nos treinos com partes);
//   blocos   o que vale para o "tempo no ritmo alvo": as partes de qualidade ou, nos treinos contínuos
//            (leve, longão, prova), o treino inteiro; inteiro: true quando os blocos cobrem o treino todo;
//   fc       a zona de FC do ritmo principal (zonaDoRitmo); aquecimento e desaquecimento em km (do
//            detalhe: "Aquecimento de 2 km", "Aquecer 3 km", "soltar 2 km"); aceleracoes: {reps, s};
//   escrito  true quando o plano.json traz "alvo" (que vale mais que a conta pelo VDOT).
// `ritmos`: ritmosDoPlano(...) (pode ser null); `zonas`: site.json zonas_fc.
export function alvoDoTreino(w, ritmos, zonas) {
  const tipo = tipoDoTreino(w);
  const titulo = normal(emPortugues(w?.titulo));
  const detalhe = normal(emPortugues(w?.detalhe));
  const escrito = alvoEscrito(w?.alvo);
  const faixa = (r) => (r === "subida" ? null : escrito || faixaDoRitmo(r, ritmos));
  const padrao = RITMO_DO_TIPO[tipo];

  const partes = tipo === "leve" || tipo === "regenerativo" || tipo === "prova"
    ? []
    : partesDoTitulo(titulo).map((p) => {
        const r = p.ritmo === "prova" ? "maratona" : p.ritmo || (tipo === "longao" ? "maratona" : padrao);
        return { ...p, ritmo: r, faixa: faixa(r) };
      });
  // no longão, o alvo principal é o leve e o escrito vale para ele; nos outros, o da primeira parte
  const ritmo = tipo === "longao" || !partes.length ? padrao : partes[0].ritmo;
  const principal = tipo === "longao" ? escrito || faixaDoRitmo("leve", ritmos) : partes[0]?.faixa ?? faixa(ritmo);

  const km = (re) => {
    const m = re.exec(detalhe);
    return m ? +m[1].replace(",", ".") : 0;
  };
  const aquecimento = km(/(?<!des)aquec(?:imento de|er)\s+(\d+(?:[.,]\d+)?)\s*km/);
  const desaquecimento = km(/(?:desaquecimento de|soltar)\s+(\d+(?:[.,]\d+)?)\s*km/);
  const acel = /(\d+)\s+aceleracoes/.exec(`${titulo} ${detalhe}`);
  const aceleracoes = acel ? { reps: +acel[1], s: +(/aceleracoes de (\d+)\s*s/.exec(detalhe)?.[1] || 20) } : null;

  // os blocos do "tempo no ritmo alvo"
  let blocos;
  let inteiro = false;
  if (tipo === "longao") {
    const qualidade = partes.reduce((t, p) => t + (p.m || 0) * p.reps, 0) / 1000;
    blocos = [...(w?.km > qualidade ? [{ reps: 1, m: (w.km - qualidade) * 1000, ritmo: "leve", faixa: principal }] : []), ...partes];
    inteiro = true;
  } else if (partes.length) {
    blocos = partes;
  } else {
    blocos = w?.km ? [{ reps: 1, m: w.km * 1000, ritmo, faixa: principal }] : [];
    inteiro = true;
  }

  return {
    tipo,
    ritmo,
    faixa: principal,
    partes,
    blocos: blocos.filter((b) => b.faixa),
    inteiro,
    fc: zonaDoRitmo(ritmo, zonas),
    aquecimento,
    desaquecimento,
    aceleracoes,
    escrito: !!escrito,
  };
}

// ------------------------------------------------------------------ semanas e corridas
// As semanas do plano com as datas: cada semana ganha ini e fim (segunda 0h e a segunda seguinte) e
// cada treino, quando (a data), diaChave ("2027-04-06"), tipo e i (a posição na semana).
export function semanasDoPlano(semanas) {
  return (semanas || []).map((s, k) => {
    const ini = s.ini instanceof Date ? s.ini : diaDe(s.inicio);
    const fim = new Date(ini);
    fim.setDate(fim.getDate() + 7);
    const treinos = (s.treinos || []).map((w, i) => {
      const quando = new Date(ini);
      quando.setDate(quando.getDate() + (w.dia ?? 0));
      return { ...w, i, quando, diaChave: chaveDia(quando), tipo: tipoDoTreino(w), corrida: null, status: null };
    });
    return { ...s, n: s.n ?? k + 1, ini, fim, treinos };
  });
}

// O tipo de uma corrida do Strava: o que a sincronização calculou ("tp": prova, intervalado, longao,
// limiar ou leve) ou, nos dados sem ele, pela marcação de prova, pelo título e pelo tamanho.
const NOMES_DE_QUALIDADE = /\b\d+\s*x\s*\d|\btiros?\b|interval|fartlek|\brepeti|\bseries\b|repeats|tempo run|limiar|threshold|subida|ritmo de/;
export function tipoDaCorrida(a) {
  if (a.tp) return a.tp;
  if (a.prova) return "prova";
  const nome = normal(a.n);
  if (NOMES_DE_QUALIDADE.test(nome)) return "intervalado";
  if (/\blong(ao|o)\b|long run/.test(nome) || a.m >= 18000 || a.s >= 95 * 60) return "longao";
  return "leve";
}

// Se a corrida serve para o treino quando os dias não batem (Victor troca dias de lugar).
function combina(w, a) {
  const tc = tipoDaCorrida(a);
  const km = a.m / 1000;
  switch (w.tipo) {
    case "leve":
      return tc === "leve" || tc === "longao";
    case "regenerativo":
      return tc === "leve";
    case "longao":
      return tc === "longao" || (tc === "leve" && w.km > 0 && km >= w.km * 0.7);
    case "maratona":
      return tc !== "leve" || (w.km > 0 && km >= w.km * 0.85);
    case "limiar":
    case "intervalado":
    case "fartlek":
    case "subidas":
      return tc === "intervalado" || tc === "limiar";
    case "prova":
      return true;
    default:
      return false;
  }
}

// Casa os treinos do plano com as corridas (Run, TrailRun, VirtualRun). Cada semana (segunda a domingo)
// é resolvida sozinha. Cada par treino/corrida ganha pontos: mesmo dia +2, tipo que combina +3,
// distância parecida até +3 e -0,3 por dia de distância. Um par só vale no mesmo dia ou, em outro dia,
// com tipo que combina e pelo menos metade da distância. Os pares de mais pontos ficam primeiro, e
// cada corrida serve a um treino só. Assim, terça e quarta trocadas viram dois "trocado", e não dois
// treinos feitos com a corrida errada.
//
// Situação de cada treino (w.status): "feito"; "trocado" (feito em outro dia da semana); "parcial"
// (menos de 80% da distância); "perdido" (o dia passou sem corrida); "hoje"; "futuro". w.corrida é a
// corrida que casou. As corridas da semana que não casaram ficam em s.extras.
// Devolve as semanas (cópias, com datas: semanasDoPlano), com comecou, passou e atual em cada uma.
export function casarTreinos(semanas, corridas, hoje = new Date()) {
  const lista = semanasDoPlano(semanas);
  const hojeChave = chaveDia(hoje);
  const fimHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
  const runs = (corridas || []).filter((a) => CORRIDA.has(a.t) && a.data < fimHoje);
  for (const s of lista) {
    s.comecou = s.ini <= hoje;
    s.passou = s.fim <= hoje;
    s.atual = s.comecou && !s.passou;
    const daSemana = runs.filter((a) => a.data >= s.ini && a.data < s.fim).sort((x, y) => x.data - y.data);
    const pares = [];
    for (const w of s.treinos) {
      for (const a of daSemana) {
        const diaA = chaveDia(a.data);
        const mesmoDia = diaA === w.diaChave;
        const tipoOk = combina(w, a);
        const km = a.m / 1000;
        if (!mesmoDia && !(tipoOk && (!w.km || km >= w.km * 0.5))) continue;
        const perto = w.km ? Math.max(0, 1 - Math.abs(km - w.km) / w.km) : 0.5;
        const dias = Math.abs(Math.round((diaDe(diaA) - diaDe(w.diaChave)) / 864e5));
        pares.push({ w, a, pontos: (mesmoDia ? 2 : 0) + (tipoOk ? 3 : 0) + 3 * perto - 0.3 * dias });
      }
    }
    pares.sort((p, q) => q.pontos - p.pontos || p.a.data - q.a.data);
    const usadas = new Set();
    for (const { w, a } of pares) {
      if (w.corrida || usadas.has(a.id)) continue;
      w.corrida = a;
      usadas.add(a.id);
    }
    for (const w of s.treinos) {
      if (w.corrida) {
        const km = w.corrida.m / 1000;
        w.diaFeito = chaveDia(w.corrida.data);
        w.status = w.km && km < w.km * 0.8 ? "parcial" : w.diaFeito === w.diaChave ? "feito" : "trocado";
      } else {
        w.status = w.diaChave < hojeChave ? "perdido" : w.diaChave === hojeChave ? "hoje" : "futuro";
      }
    }
    s.corridas = daSemana;
    s.extras = daSemana.filter((a) => !usadas.has(a.id));
  }
  return lista;
}

// ------------------------------------------------------------------ aderência
// O "tempo no ritmo alvo" de um treino pelas voltas do relógio (data/atividades/<id>.json, "voltas"):
// a soma do tempo das voltas com o ritmo a até 10 s/km da faixa de algum bloco do alvo. Nos treinos
// contínuos (leve, longão, prova), a conta é sobre o tempo do treino todo; nos treinos com partes de
// qualidade, sobre o tempo que essas partes deveriam levar (o aquecimento e as recuperações não contam
// contra). Voltas de menos de 150 m ficam de fora. Sem voltas (ou sem alvo de ritmo), null.
export function tempoNoAlvo(alvo, voltas) {
  const lista = (voltas || []).filter((v) => v && v.m >= 150 && (v.s || v.se) > 0);
  const blocos = alvo?.blocos || [];
  if (lista.length < 2 || !blocos.length) return null;
  const dentro = (seg) => blocos.some(({ faixa: [a, b] }) => seg >= a - 10 && seg <= b + 10);
  let no = 0;
  let total = 0;
  for (const v of lista) {
    const s = v.s || v.se;
    total += s;
    if (dentro(s / (v.m / 1000))) no += s;
  }
  const meio = (f) => (f[0] + f[1]) / 2;
  const base = alvo.inteiro ? total : blocos.reduce((t, b) => t + b.reps * (b.s || (b.m / 1000) * meio(b.faixa)), 0);
  if (!base) return null;
  return { noAlvo: Math.min(no, base), base, pct: Math.min(1, no / base) };
}

// A aderência, semana a semana e no plano todo, só com as semanas que já começaram:
//   km       corrido na semana (todas as corridas até hoje) contra o planejado até hoje: numa semana que
//            já acabou, o "km" dela no plano.json; na semana atual, a soma dos treinos cujo dia já passou,
//            mais os que já foram feitos antes do dia;
//   chaves   treinos-chave até hoje: quantos, feitos (feito ou trocado) e parciais;
//   alvo     o tempo no ritmo alvo dos treinos-chave que têm voltas do relógio (segundos no alvo e base);
//            sem nenhuma volta, null, e a página não mostra.
// Usa w.alvo (alvoDoTreino) e w.voltas (do arquivo do treino) quando existem.
export function aderencia(semanas) {
  const vazio = () => ({ kmPlan: 0, kmFeito: 0, chaves: 0, chavesFeitas: 0, chavesParciais: 0, alvoNo: 0, alvoBase: 0, comAlvo: 0 });
  const geral = vazio();
  const porSemana = new Map();
  for (const s of semanas) {
    if (!s.comecou) continue;
    const x = vazio();
    for (const w of s.treinos) {
      const conta = w.status !== "futuro" && w.status !== "hoje";
      if (!conta) continue;
      x.kmPlan += w.km || 0;
      if (w.chave) {
        x.chaves++;
        if (w.status === "feito" || w.status === "trocado") x.chavesFeitas++;
        if (w.status === "parcial") x.chavesParciais++;
        const r = w.corrida && w.voltas ? tempoNoAlvo(w.alvo, w.voltas) : null;
        if (r) {
          w.noAlvo = r;
          x.alvoNo += r.noAlvo;
          x.alvoBase += r.base;
          x.comAlvo++;
        }
      }
    }
    if (s.passou && s.km > 0) x.kmPlan = s.km;
    x.kmFeito = (s.corridas || []).reduce((t, a) => t + a.m / 1000, 0);
    for (const k of Object.keys(geral)) geral[k] += x[k];
    porSemana.set(s.n, fechar(x));
  }
  return { geral: fechar(geral), porSemana };
}

function fechar(x) {
  return {
    ...x,
    pctKm: x.kmPlan > 0 ? x.kmFeito / x.kmPlan : null,
    pctAlvo: x.alvoBase > 0 ? x.alvoNo / x.alvoBase : null,
  };
}

// ------------------------------------------------------------------ hoje
// O treino de hoje, para a página inicial: {semana, treino, alvo, status}, ou null fora do plano, num
// dia sem treino ou com o plano em rascunho (carregarTudo esvazia as semanas). `corridas`: as atividades
// de site.json já preparadas (prepararAtividades); só as corridas contam. Para o alvo, passe
// {ritmos: ritmosDoPlano(...), zonas: site.zonas_fc}; sem eles, alvo.faixa fica null (menos na prova,
// que usa a meta, se vier nos ritmos). Num dia com dois treinos, vale o primeiro ainda por fazer.
export function treinoDeHoje(PL, corridas, hoje = new Date(), { ritmos = null, zonas = null } = {}) {
  if (!PL?.semanas?.length) return null;
  const semanas = casarTreinos(PL.semanas, corridas, hoje);
  const dia = chaveDia(hoje);
  for (const s of semanas) {
    if (!s.atual) continue;
    const doDia = s.treinos.filter((w) => w.diaChave === dia);
    const w = doDia.find((x) => x.status === "hoje") || doDia[0];
    if (!w) return null;
    return { semana: s, treino: w, alvo: alvoDoTreino(w, ritmos, zonas), status: w.status };
  }
  return null;
}
