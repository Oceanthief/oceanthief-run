import {
  $, $$, aoMudarUnidade, aoRedimensionar, buscarJSON, carregarTudo, chaveDia, contagemRegressiva, dataLocal, dataLonga, diaSemana, dist, distTreino,
  distValor, DIAS_CURTOS, esc, hora, iniciarDicas, linkTreino, MESES_CURTOS, montarRodape, montarTopo, nomeTopo, num, num1, pace, relogio, rotuloDist,
  getUnidade, plural, t, tx,
} from "./comum.js";
import { aderencia, alvoDoTreino, casarTreinos, ritmosDoPlano } from "./treinos-plano.js";

iniciarDicas();
let S, P, PL, E, semanas, corridas, porId, ritmosHoje;
let ader = null;
const abertas = new Set();

// Para conferir a página sem mudar nada no site:
//   ?rascunho=ver      mostra o plano inteiro mesmo com "rascunho": true no plano.json (com um aviso no topo);
//   ?hoje=2027-05-12   finge que hoje é esse dia (o que já foi feito, o que foi perdido, o "Hoje");
//   ?inicio=2026-09-07 desloca o plano inteiro para começar nessa segunda, para casar com corridas que já
//                      existem (só a conta muda; o plano.json fica igual).
const PARAMS = new URLSearchParams(location.search);
const VER_RASCUNHO = PARAMS.get("rascunho") === "ver";
const HOJE = /^\d{4}-\d{2}-\d{2}$/.test(PARAMS.get("hoje") || "") ? dataLocal(`${PARAMS.get("hoje")}T12:00`) : new Date();
const INICIO = /^\d{4}-\d{2}-\d{2}$/.test(PARAMS.get("inicio") || "") ? PARAMS.get("inicio") : null;

iniciar();

async function iniciar() {
  try {
    ({ site: S, perfil: P, plano: PL } = await carregarTudo());
    // carregarTudo esvazia as semanas do rascunho; para a prévia, o plano é lido de novo
    if (PL?.rascunho && VER_RASCUNHO) PL = (await buscarJSON("config/plano.json", true)) || PL;
    E = (await buscarJSON("data/evolucao.json", true)) || { esforcos: {} };
  } catch (erro) {
    $("#plano").innerHTML = `<p class="vazio">${esc(erro.message)}</p>`;
    return;
  }
  const previa = !!PL?.rascunho && VER_RASCUNHO;
  const temSemanas = PL?.semanas?.length > 0 && (!PL.rascunho || previa);
  const secoes = temSemanas ? [["#volume", t("Volume")], ["#semanas", t("Semana a semana")], ["#calendario", t("Calendário")]] : [];
  montarTopo({ nome: nomeTopo(S, P), secoes, pagina: "plano", plano: temSemanas, saude: !!P.saude, final: !!P.final_hundred });
  montarRodape(S, P);
  if (PL?.rascunho && !previa) {
    $("#plano").innerHTML = `<a class="voltar" href="./">${t("Voltar para o início")}</a><section class="secao" style="padding-top:2rem">
      <h2>${t("O plano ainda está sendo montado")}</h2><p class="sub">${esc(t("O plano de treino para a {prova} aparece aqui assim que estiver pronto.", { prova: tx(PL.prova?.nome) || t("próxima prova") }))}</p></section>`;
    return;
  }
  if (!temSemanas) {
    $("#plano").innerHTML = `<a class="voltar" href="./">${t("Voltar para o início")}</a><section class="secao" style="padding-top:2rem">
      <h2>${t("Nenhum plano cadastrado")}</h2><p class="sub">${t("Escreva o seu plano em config/plano.json e ele aparece aqui, com o que você já fez no Strava ao lado.")}</p></section>`;
    return;
  }
  document.title = t("Plano: {nome}", { nome: PL.prova?.nome || t("próxima prova") });

  const A = S.atividades;
  corridas = A.filter((a) => a.grupo === "corrida").sort((x, y) => x.data - y.data);
  porId = new Map(A.map((a) => [a.id, a]));
  ritmosHoje = ritmosDoPlano(E, corridas, porId, PL, HOJE.getTime());

  // Cada treino ganha a corrida que casou com ele (casarTreinos), a situação e o alvo. As semanas que já
  // começaram usam o VDOT daquela segunda-feira (o alvo que valia na época); as outras, o de hoje.
  const doPlano = INICIO ? deslocar(PL.semanas, INICIO) : PL.semanas;
  semanas = casarTreinos(doPlano, corridas, HOJE).map((s) => {
    const ritmos = s.comecou ? ritmosDoPlano(E, corridas, porId, PL, s.ini.getTime()) : ritmosHoje;
    for (const w of s.treinos) w.alvo = alvoDoTreino(w, ritmos, S.zonas_fc);
    return { ...s, feito: s.corridas.reduce((t, a) => t + a.m, 0) };
  });
  ader = aderencia(semanas);
  const atual = semanas.find((s) => s.atual);
  if (atual) abertas.add(atual.n);
  desenhar();
  aoMudarUnidade(desenhar);
  aoRedimensionar(grafico);
  carregarVoltas();
}

// ?inicio=: o plano inteiro andando junto, semana por semana
function deslocar(lista, inicio) {
  const dias = Math.round((dataLocal(inicio) - dataLocal(lista[0].inicio)) / 864e5);
  return lista.map((s) => {
    const d = dataLocal(s.inicio);
    d.setDate(d.getDate() + dias);
    return { ...s, inicio: chaveDia(d) };
  });
}

// As voltas do relógio ficam no arquivo de cada treino. Só os treinos-chave já feitos precisam delas (para
// o "tempo no ritmo alvo"); a página aparece antes e ganha o número quando os arquivos chegam. Treinos
// sem voltas (os mais antigos, ou sem relógio) ficam de fora sem aviso.
async function carregarVoltas() {
  const chaves = semanas.flatMap((s) => s.treinos).filter((w) => w.chave && w.corrida);
  if (!chaves.length) return;
  const arquivos = await Promise.all(chaves.map((w) => buscarJSON(`data/atividades/${encodeURIComponent(w.corrida.id)}.json`, true)));
  let alguma = false;
  chaves.forEach((w, i) => {
    const v = arquivos[i]?.voltas;
    if (Array.isArray(v) && v.length > 1) {
      w.voltas = v;
      alguma = true;
    }
  });
  if (!alguma) return;
  ader = aderencia(semanas);
  desenhar();
}

// ------------------------------------------------------------------ textos
function intervalo(ini) {
  const fim = new Date(ini);
  fim.setDate(fim.getDate() + 6);
  return ini.getMonth() === fim.getMonth()
    ? t("{a} a {b} {mes}", { a: ini.getDate(), b: fim.getDate(), mes: MESES_CURTOS[fim.getMonth()] })
    : t("{a} {m1} a {b} {m2}", { a: ini.getDate(), m1: MESES_CURTOS[ini.getMonth()], b: fim.getDate(), m2: MESES_CURTOS[fim.getMonth()] });
}

// segundos por km na unidade escolhida (km ou milha)
const naUnidade = (seg) => (getUnidade() === "mi" ? seg * 1.609344 : seg);

function paceAlvo(texto) {
  if (!texto) return "";
  const [m, s] = texto.split(":").map(Number);
  return `${relogio(naUnidade(m * 60 + (s || 0)))} /${rotuloDist()}`;
}

// [rápido, lento] em s/km vira "5:04–5:35 /km" (ou "/mi"); um ritmo só, "4:44 /km". O travessão vai entre
// dois "word joiner" (U+2060) e a unidade depois de um espaço fixo: a faixa nunca quebra no meio da linha.
function textoFaixa(f, comUnidade = true) {
  if (!f) return "";
  const [a, b] = f.map((x) => relogio(naUnidade(x)));
  return `${a === b ? a : `${a}\u2060–\u2060${b}`}${comUnidade ? `\u00a0/${rotuloDist()}` : ""}`;
}

const pct = (x) => `${num(Math.round(x * 100))}%`;

const NOMES_TIPO = () => ({
  leve: t("treino|Leve"),
  regenerativo: t("Regenerativo"),
  longao: t("Longão"),
  maratona: t("Ritmo de maratona"),
  limiar: t("Limiar"),
  intervalado: t("Intervalado"),
  fartlek: t("Fartlek"),
  subidas: t("Subidas"),
  prova: t("Prova"),
});

const NOMES_STATUS = () => ({
  feito: t("Feito"),
  trocado: t("Trocado"),
  parcial: t("situação|Parcial"),
  perdido: t("Perdido"),
  hoje: t("Hoje"),
});

// o tamanho de uma parte, na unidade do título: "3 km", "1000 m", "1 min", "30 s"; com repetições, "5 × 1600 m"
function tamanho(p) {
  const um = p.u === "km" ? `${num(p.m / 1000, p.m % 1000 ? 1 : 0)}\u00a0km` : p.u === "m" ? `${p.m}\u00a0m` : p.u === "min" ? `${num(p.s / 60)}\u00a0min` : `${num(p.s)}\u00a0s`;
  return p.reps > 1 ? `${p.reps}\u00a0×\u00a0${um}` : um;
}

// o alvo de ritmo em uma linha: "5:04–5:35 /km", "3 × 3 km a 4:07–4:17 /km", "5:04–5:35 /km, com 12 km a 4:23–4:33"
function textoAlvo(al) {
  if (!al) return "";
  if (al.tipo === "subidas") return t("{partes} forte na subida, pelo esforço", { partes: al.partes.map(tamanho).join(" + ") });
  const parte = (p, unidade) => (p.faixa ? t("{parte} a {ritmo}", { parte: tamanho(p), ritmo: textoFaixa(p.faixa, unidade) }) : tamanho(p));
  if (al.tipo === "longao") {
    if (!al.faixa) return "";
    const comPartes = al.partes.filter((p) => p.faixa);
    return comPartes.length ? t("{base}, com {partes}", { base: textoFaixa(al.faixa), partes: comPartes.map((p) => parte(p, false)).join(" + ") }) : textoFaixa(al.faixa);
  }
  if (al.partes.length) {
    if (!al.partes.some((p) => p.faixa)) return "";
    return al.partes.map((p, i) => parte(p, i === al.partes.length - 1)).join(" + ");
  }
  if (!al.faixa) return "";
  let s = al.tipo === "prova" ? t("{ritmo}, o ritmo da meta", { ritmo: textoFaixa(al.faixa) }) : textoFaixa(al.faixa);
  if (al.aceleracoes) s += ` ${t("+ {n} acelerações de {s} s", { n: al.aceleracoes.reps, s: al.aceleracoes.s })}`;
  return s;
}

// a zona de FC: "Z1–Z2 · até 161 bpm", "Z3–Z4 · 161–193 bpm", "Z4–Z5 · acima de 177 bpm"
function textoFc(fc) {
  if (!fc) return "";
  const [z1, z2] = fc.z;
  const zonas = z1 === z2 ? `Z${z1}` : `Z${z1}–Z${z2}`;
  const [lo, hi] = fc.bpm;
  const bpm = !lo ? t("até {n} bpm", { n: hi }) : hi == null ? t("acima de {n} bpm", { n: lo }) : `${lo}–${hi} bpm`;
  return `${zonas} · ${bpm}`;
}

const diaCurto = (d) => `${DIAS_CURTOS[(d.getDay() + 6) % 7]} ${d.getDate()}`;

// ------------------------------------------------------------------ página
function desenhar() {
  const prova = PL.prova || {};
  const data = prova.data ? new Date(prova.data) : null;
  const futura = data && data > new Date();
  const atual = semanas.find((s) => s.atual);
  const planejado = semanas.reduce((t, s) => t + (s.km || 0), 0);
  const feito = semanas.reduce((t, s) => t + s.feito, 0);
  const fases = PL.fases || {};
  const usadas = [...new Set(semanas.map((s) => s.fase))];

  $("#plano").innerHTML = `
    <a class="voltar" href="./">${t("Voltar para o início")}</a>
    ${PL.rascunho ? `<p class="pl-rascunho"><b>${t("Rascunho")}</b> ${t("Este plano ainda não foi publicado: só aparece com ?rascunho=ver no endereço. Para publicar, tire \"rascunho\": true do config/plano.json.")}</p>` : ""}
    <section class="plano-cabeca">
      <div>
        <h1>${esc(prova.nome || t("Próxima prova"))}</h1>
        <p class="quando">${data ? esc(t("{dia}, {data}, às {hora}", { dia: diaSemana(data), data: dataLonga(data), hora: hora(data) })) : ""}${prova.cidade ? esc(t(", em {lugar}", { lugar: tx(prova.cidade) })) : ""}. ${esc(t("Plano de {n} semanas, {d} no total.", { n: semanas.length, d: dist(planejado * 1000, 0) }))}</p>
        ${/^https?:\/\//.test(prova.link || "") ? `<p class="quando"><a href="${esc(prova.link)}" target="_blank" rel="noopener">${t("Página da prova")}</a></p>` : ""}
      </div>
      <dl class="metas">
        ${futura ? `<div style="grid-column:1/-1"><dt>${t("Falta")}</dt><dd><div class="relogio" id="relogio-plano"></div></dd></div>` : ""}
        ${prova.meta ? `<div><dt>${t("Meta")}</dt><dd>${esc(tx(prova.meta))}</dd></div>` : ""}
        ${prova.meta_pace ? `<div><dt>${t("Ritmo alvo")}</dt><dd>${esc(paceAlvo(prova.meta_pace))}</dd></div>` : ""}
        <div><dt>${atual ? t("Semana atual") : futura ? t("Começa em") : t("Situação")}</dt><dd>${atual ? t("{a} de {b}", { a: atual.n, b: semanas.length }) : futura && semanas[0].ini > HOJE ? plural(Math.ceil((semanas[0].ini - HOJE) / 864e5), "{n} dia", "{n} dias") : t("Concluído")}</dd></div>
        <div><dt>${t("Corrido no plano")}</dt><dd>${esc(dist(feito))}</dd></div>
      </dl>
    </section>

    ${blocoHoje()}
    ${blocoAderencia()}

    <section class="secao" id="volume" style="padding-top:2.5rem">
      <div class="secao-cabeca"><h2>${t("Volume")}</h2></div>
      <div class="grafico" id="g-plano"></div>
      <div class="legenda-fases"><span><i class="leg-plan"></i>${t("Planejado")}</span><span><i class="leg-feito"></i>${t("Corrido")}</span>${usadas.map((f) => `<span><i style="background:var(--fase-${esc(f)})"></i>${esc(tx(fases[f] || f))}</span>`).join("")}</div>
    </section>

    <section class="secao" id="semanas">
      <div class="secao-cabeca"><h2>${t("Semana a semana")}</h2>${ritmosHoje?.leve ? `<p class="sub">${t("Cada treino traz o ritmo alvo, tirado do seu VDOT, e a zona de frequência cardíaca. Depois de feito, aparece a corrida do Strava que corresponde a ele.")}</p>` : ""}</div>
      <ol class="semanas">${semanas.map(itemSemana).join("")}</ol>
    </section>

    ${blocoRitmosCalendario()}`;

  if (futura) contagemRegressiva($("#relogio-plano"), data);
  grafico();
  $(".semanas").onclick = (ev) => {
    const b = ev.target.closest(".semana > button");
    if (!b) return;
    alternar(+b.closest(".semana").dataset.n);
  };
}

// O destaque do dia, quando hoje está dentro do plano: o treino, o alvo e, se já foi feito, a corrida.
// Num dia sem treino, avisa o descanso e mostra o próximo.
function blocoHoje() {
  const s = semanas.find((x) => x.atual);
  if (!s) return "";
  const dia = chaveDia(HOJE);
  const doDia = s.treinos.filter((w) => w.diaChave === dia);
  const rotulo = `<p class="pl-hoje-rotulo">${t("Hoje")} <span>${esc(diaSemana(HOJE))}, ${esc(dataLonga(HOJE))}</span></p>`;
  if (!doDia.length) {
    const prox = semanas.flatMap((x) => x.treinos).find((w) => w.diaChave > dia && !w.corrida);
    return `<section class="pl-hoje descanso" aria-label="${esc(t("Hoje"))}">${rotulo}
      <h2>${t("Dia de descanso")}</h2>
      ${prox ? `<p class="pl-hoje-linha">${esc(t("Próximo treino: {dia}, {treino} ({km}).", { dia: diaSemana(prox.quando), treino: tx(prox.titulo), km: dist((prox.km || 0) * 1000, prox.km % 1 ? 1 : 0) }))}</p>` : ""}
    </section>`;
  }
  return doDia
    .map((w) => {
      const alvo = textoAlvo(w.alvo);
      const fc = textoFc(w.alvo?.fc);
      return `<section class="pl-hoje st-${w.status}" aria-label="${esc(t("Hoje"))}">
        <div class="pl-hoje-texto">${rotulo}
          <h2>${esc(tx(w.titulo))}</h2>
          <p class="pl-hoje-linha"><b>${w.km ? esc(dist(w.km * 1000, w.km % 1 ? 1 : 0)) : ""}</b>${w.alvo ? `<span class="tipo-treino">${esc(NOMES_TIPO()[w.alvo.tipo] || w.alvo.tipo)}</span>` : ""}${w.chave ? `<span class="selo-chave">${t("Treino-chave")}</span>` : ""}${NOMES_STATUS()[w.status] && w.status !== "hoje" ? `<span class="st st-${w.status}">${NOMES_STATUS()[w.status]}</span>` : ""}</p>
          ${w.detalhe ? `<p class="pl-hoje-detalhe">${esc(tx(w.detalhe))}</p>` : ""}
        </div>
        <div class="pl-hoje-alvos">
          ${alvo ? `<p class="pl-hoje-alvo"><span>${t("Ritmo alvo")}</span>${esc(alvo)}</p>` : ""}
          ${fc ? `<p class="pl-hoje-alvo fc"><span>${t("Frequência cardíaca")}</span>${esc(fc)}</p>` : ""}
          ${w.corrida ? `<p class="pl-hoje-feito">${linhaCorrida(w)}</p>` : ""}
        </div>
      </section>`;
    })
    .join("");
}

// A aderência até hoje: volume, treinos-chave e, quando o relógio mandou as voltas, o tempo no ritmo alvo.
function blocoAderencia() {
  const g = ader?.geral;
  if (!g || !semanas.some((s) => s.comecou) || !g.kmPlan) return "";
  const cartao = (rotulo, valor, nota) => `<div class="pl-numero"><dt>${rotulo}</dt><dd>${valor}</dd>${nota ? `<p>${nota}</p>` : ""}</div>`;
  return `<section class="secao pl-aderencia" id="aderencia" style="padding-top:2.5rem">
    <div class="secao-cabeca"><h2>${t("Aderência")}</h2><p class="sub">${t("O que foi feito até hoje contra o que o plano pedia até hoje. Os dias que ainda não chegaram não contam.")}</p></div>
    <dl class="pl-numeros">
      ${cartao(t("Volume"), g.pctKm != null ? pct(g.pctKm) : "–", esc(t("{feito} de {plano}", { feito: dist(g.kmFeito * 1000, 0), plano: dist(g.kmPlan * 1000, 0) })))}
      ${g.chaves ? cartao(t("Treinos-chave"), esc(t("{a} de {b}", { a: g.chavesFeitas, b: g.chaves })), g.chavesParciais ? esc(plural(g.chavesParciais, "e mais {n} parcial", "e mais {n} parciais")) : esc(t("feitos no dia ou trocados de dia"))) : ""}
      ${g.pctAlvo != null ? cartao(t("No ritmo alvo"), pct(g.pctAlvo), esc(plural(g.comAlvo, "do tempo de qualidade do treino-chave com voltas do relógio", "do tempo de qualidade dos {n} treinos-chave com voltas do relógio"))) : ""}
    </dl>
  </section>`;
}

// Os ritmos de agora (pelo VDOT) e o calendário para assinar no celular.
function blocoRitmosCalendario() {
  const r = ritmosHoje;
  const linha = (nome, f) => (f ? `<li><span>${nome}</span><b>${esc(textoFaixa(f, false))}</b></li>` : "");
  const ritmos = r?.leve
    ? `<div class="pl-cartao pl-ritmos">
        <h3>${t("Ritmos de treino")}</h3>
        <p>${esc(t("Pelo VDOT {v}, da sua marca de {dist} em {tempo} ({data}). Uma marca nova muda o VDOT e os alvos acompanham; as semanas que já passaram ficam com o alvo da época.", { v: num1(r.vdot), dist: nomeDistancia(r.base.nome), tempo: relogio(r.base.t), data: dataLonga(r.base.data) }))}</p>
        <ul>
          ${linha(t("treino|Leve"), [r.leve[1], r.leve[0]])}
          ${linha(t("Regenerativo"), [r.leve[0] + 15, r.leve[0] + 30])}
          ${linha(t("Maratona"), [r.maratona, r.maratona])}
          ${linha(t("Limiar"), [r.limiar, r.limiar])}
          ${linha(t("Intervalado"), [r.intervalado, r.intervalado])}
          ${linha(t("Repetição"), [r.repeticao, r.repeticao])}
          ${linha(t("Meta da prova"), r.meta ? [r.meta, r.meta] : null)}
        </ul>
        <p class="pl-unidade">${esc(t("Em minutos por {u}.", { u: rotuloDist() }))}</p>
      </div>`
    : "";
  // webcal:// faz o celular assinar o calendário (e não só baixar uma cópia)
  const ics = new URL("plano.ics", location.href);
  ics.search = "";
  const webcal = ics.href.replace(/^https?:/, "webcal:");
  const google = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`;
  return `<section class="secao" id="calendario">
    <div class="secao-cabeca"><h2>${ritmos ? t("Ritmos e calendário") : t("Calendário")}</h2></div>
    <div class="pl-extras">
    ${ritmos}
    <div class="pl-cartao pl-calendario">
      <h3>${t("O plano no calendário")}</h3>
      <p>${t("Assinando, cada treino vira um evento de dia inteiro na agenda do celular, com o ritmo alvo na descrição. Quando o plano muda aqui, a agenda se atualiza sozinha (o iPhone confere algumas vezes por dia; o Google, a cada poucas horas).")}</p>
      <a class="botao-compartilhar pl-assinar" href="${esc(webcal)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>${t("Assinar no calendário do celular")}</a>
      <p class="pl-cal-outros">${t("No Android, use o {google}. Ou {arquivo}.", { google: `<a href="${esc(google)}" target="_blank" rel="noopener">${esc(t("Google Agenda"))}</a>`, arquivo: `<a href="${esc(ics.href)}" download>${esc(t("baixe o arquivo .ics"))}</a>` })}</p>
    </div>
    </div>
  </section>`;
}

const NOMES_DIST = () => ({ "5K": "5 km", "10K": "10 km", "15K": "15 km", "Half-Marathon": t("meia maratona"), "30K": "30 km", Marathon: t("maratona") });
const nomeDistancia = (nome) => NOMES_DIST()[nome] || nome;

function alternar(n, abrir) {
  const li = $(`.semana[data-n="${n}"]`);
  const aberta = abrir ?? !abertas.has(n);
  if (aberta) abertas.add(n);
  else abertas.delete(n);
  li.classList.toggle("aberta", aberta);
  $("button", li).setAttribute("aria-expanded", String(aberta));
  $(".semana-corpo", li).hidden = !aberta;
}

// a corrida que casou com o treino: nome (link), distância, ritmo e, se for o caso, o dia em que foi feita
function linhaCorrida(w) {
  const a = w.corrida;
  if (!a) return "";
  const link = `<a href="${linkTreino(a.id)}">${esc(a.n)}</a>`;
  // cada medida fica inteira numa linha ("5,69 km" não quebra entre o número e a unidade)
  const medidas = [esc(distTreino(a.m)), esc(pace(a.m, a.s))];
  if (w.status === "parcial" && w.km) medidas.push(esc(t("{feito} de {plano}", { feito: distTreino(a.m), plano: dist(w.km * 1000, w.km % 1 ? 1 : 0) })));
  if (w.diaFeito !== w.diaChave) medidas.push(esc(t("feito em {dia}", { dia: diaCurto(a.data) })));
  if (w.noAlvo) medidas.push(`<b class="no-alvo">${esc(t("{p} no ritmo alvo", { p: pct(w.noAlvo.pct) }))}</b>`);
  return `${link} <span class="medidas">${medidas.map((x) => `<span>${x}</span>`).join(" · ")}</span>`;
}

function itemSemana(s) {
  const fases = PL.fases || {};
  const aberta = abertas.has(s.n);
  const hojeChave = chaveDia(HOJE);
  const nomes = NOMES_TIPO();
  const status = NOMES_STATUS();
  const treinos = s.treinos.map((w) => {
    const alvo = textoAlvo(w.alvo);
    const fc = textoFc(w.alvo?.fc);
    const selo = status[w.status] ? `<span class="st st-${w.status}">${status[w.status]}</span>` : "";
    const classes = [w.chave && "chave", `st-${w.status}`, w.diaChave === hojeChave && "hoje"].filter(Boolean).join(" ");
    return `<li class="${classes}">
      <span class="dia">${diaCurto(w.quando)}</span>
      <span class="titulo">${esc(tx(w.titulo))}${w.chave ? ` <span class="selo-chave">${t("Treino-chave")}</span>` : ""}</span>
      ${w.detalhe ? `<span class="detalhe">${esc(tx(w.detalhe))}</span>` : ""}
      <span class="km">${w.km ? esc(dist(w.km * 1000, w.km % 1 ? 1 : 0)) : ""}${selo}</span>
      <span class="alvos"><span class="tipo-treino">${esc(nomes[w.tipo] || w.tipo)}</span>${alvo ? `<span class="alvo-ritmo">${esc(alvo)}</span>` : ""}${fc ? `<span class="alvo-fc" title="${esc(t("Zona de frequência cardíaca"))}">${esc(fc)}</span>` : ""}</span>
      ${w.corrida ? `<span class="feito-treino">${linhaCorrida(w)}</span>` : ""}</li>`;
  });
  const x = ader?.porSemana.get(s.n);
  const resumo = x && x.kmPlan
    ? `<p class="pl-semana-ader">${[
        esc(t("Até hoje: {feito} de {plano} ({p})", { feito: dist(x.kmFeito * 1000, 0), plano: dist(x.kmPlan * 1000, 0), p: pct(x.pctKm) })),
        x.chaves ? esc(t("treinos-chave: {a} de {b}", { a: x.chavesFeitas, b: x.chaves })) : "",
        x.pctAlvo != null ? esc(t("{p} no ritmo alvo", { p: pct(x.pctAlvo) })) : "",
      ].filter(Boolean).map((x) => `<span>${x}</span>`).join(" · ")}</p>`
    : "";
  const extras = s.extras?.length
    ? t("Fora do plano: {lista}.", { lista: s.extras.map((a) => `<a href="${linkTreino(a.id)}">${esc(a.n)}</a> (${esc(distTreino(a.m))})`).join(", ") })
    : s.comecou && !s.corridas?.length ? t("Nenhuma corrida registrada no Strava nesta semana.") : "";
  const volume = s.comecou
    ? `${esc(t("feito: {d}", { d: dist(s.feito) }))}${x?.pctKm != null ? ` · ${pct(x.pctKm)}` : ""}`
    : t("planejado");
  return `<li class="semana${s.atual ? " atual" : ""}${aberta ? " aberta" : ""}" data-n="${s.n}" style="--cor-fase:var(--fase-${esc(s.fase)})">
    <button type="button" aria-expanded="${aberta}" aria-controls="corpo-${s.n}">
      <span class="num-semana">${s.n}</span>
      <span class="datas">${intervalo(s.ini)}${s.atual ? t(", esta semana") : ""}<span class="foco">${esc(tx(s.foco) || "")}</span></span>
      <span class="fase">${esc(tx(fases[s.fase] || s.fase))}</span>
      <span class="volume"><b>${esc(dist((s.km || 0) * 1000, 0))}</b>${volume}</span>
    </button>
    <div class="semana-corpo" id="corpo-${s.n}"${aberta ? "" : " hidden"}>
      ${resumo}
      <ul class="treinos-semana">${treinos.join("")}</ul>
      ${extras ? `<p class="feito-semana">${extras}</p>` : ""}
    </div>
  </li>`;
}

function grafico() {
  const el = $("#g-plano");
  if (!el) return;
  const largura = Math.max(300, el.clientWidth);
  const altura = 250;
  const m = { t: 10, r: 2, b: 24, l: 36 };
  const w = largura - m.l - m.r;
  const h = altura - m.t - m.b;
  const valores = semanas.map((s) => ({ plan: distValor((s.km || 0) * 1000), feito: distValor(s.feito) }));
  const maximo = Math.max(1, ...valores.map((v) => Math.max(v.plan, v.feito)));
  const passo = maximo > 120 ? 40 : maximo > 60 ? 20 : 10;
  const topo = Math.ceil(maximo / passo) * passo;
  const y = (v) => m.t + h - (v / topo) * h;
  const banda = w / semanas.length;
  const bw = Math.max(4, banda - Math.min(10, banda * 0.25));
  let corpo = "";
  for (let v = 0; v <= topo; v += passo) {
    corpo += `<line class="${v ? "grade" : "eixo"}" x1="${m.l}" x2="${largura - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`;
  }
  semanas.forEach((s, i) => {
    const x = m.l + i * banda + (banda - bw) / 2;
    const cor = `var(--fase-${s.fase})`;
    const v = valores[i];
    const dica = `${t("Semana {n}, {datas}", { n: s.n, datas: intervalo(s.ini) })}\n${t("Planejado: {d}", { d: dist((s.km || 0) * 1000, 0) })}${s.passou || s.atual ? `\n${t("Feito: {d}", { d: dist(s.feito) })}` : ""}`;
    corpo += `<g data-n="${s.n}" data-dica="${esc(dica)}" style="cursor:pointer"><rect x="${m.l + i * banda}" y="${m.t}" width="${banda}" height="${h}" fill="transparent"/>`;
    corpo += `<rect x="${x}" y="${y(v.plan)}" width="${bw}" height="${y(0) - y(v.plan)}" rx="2" style="fill:color-mix(in srgb, ${cor} 30%, var(--fundo))${s.atual ? ";stroke:var(--texto);stroke-width:1.5" : ""}"/>`;
    if (v.feito > 0) corpo += `<rect x="${x + bw * 0.2}" y="${y(v.feito)}" width="${bw * 0.6}" height="${y(0) - y(v.feito)}" rx="1.5" style="fill:${cor}"/>`;
    corpo += `</g>`;
    if (semanas.length <= 24 || i % 2 === 0) corpo += `<text x="${x + bw / 2}" y="${altura - 6}" text-anchor="middle">${s.n}</text>`;
  });
  el.innerHTML = `<svg width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" role="img" aria-label="${esc(t("Volume planejado e feito por semana, em {u}", { u: rotuloDist() }))}">${corpo}</svg>`;
  el.onclick = (ev) => {
    const g = ev.target.closest("g[data-n]");
    if (!g) return;
    const n = +g.dataset.n;
    alternar(n, true);
    $(`.semana[data-n="${n}"]`).scrollIntoView({ behavior: "smooth", block: "center" });
  };
}
