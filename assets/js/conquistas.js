// Página Conquistas: medalhas calculadas sozinhas a partir dos treinos do Strava. Cada uma guarda a data
// e o treino em que foi conquistada; as que faltam mostram quanto falta. As de "conquistas" no
// perfil.json entram como medalhas especiais.
import {
  $, $$, buscarJSON, carregarTudo, chaveDia, dataLonga, esc, iniciarDicas, inicioSemana, linkTreino, montarRodape,
  montarTopo, nomeSite, nomeTopo, num, num1, plural, t, tr,
} from "./comum.js";
import { estadoDesafio, faceMoeda, girarMoeda, moedaFinal } from "./final.js";

const CORRIDA = new Set(["Run", "TrailRun", "VirtualRun"]);
const TOLERANCIA = 0.985; // o GPS costuma marcar um pouco menos que a distância oficial

let S, P, EVO;

iniciar();

async function iniciar() {
  try {
    ({ site: S, perfil: P } = await carregarTudo());
    EVO = (await buscarJSON("data/evolucao.json", true)) || {};
  } catch (erro) {
    $("#conquistas-pagina").innerHTML = `<p class="vazio">${esc(erro.message)}</p>`;
    return;
  }
  document.title = t("Conquistas: {nome}", { nome: nomeSite(S, P) });
  montarTopo({ nome: nomeTopo(S, P), pagina: "conquistas", saude: !!P.saude, final: !!P.final_hundred });
  montarRodape(S, P);
  desenhar();
  iniciarDicas();
}

// ------------------------------------------------------------------ as contas
const kmTexto = (m) => `${num1(m / 1000)} km`;

function tempo(s) {
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
}

// medalha conquistada: { data, id } (o treino que valeu); faltando: { atual, alvo, texto }
const feita = (a) => (a ? { data: a.data, id: a.id } : null);

function calcular() {
  const corridas = S.atividades.filter((a) => CORRIDA.has(a.t) && !a.ma && a.m > 0).sort((x, y) => x.data - y.data);
  const lista = [];
  const add = (m) => lista.push(m);

  // ---------- primeira vez em cada distância
  const maior = corridas.reduce((x, a) => (a.m > (x?.m || 0) ? a : x), null);
  for (const [dist, centro, nome, metal] of [
    [5000, "5K", t("Primeiros 5 km"), "bronze"],
    [10000, "10K", t("Primeiros 10 km"), "bronze"],
    [15000, "15K", t("Primeiros 15 km"), "prata"],
    [21097, "21,1", t("Primeira meia maratona"), "prata"],
    [25000, "25K", t("Primeiros 25 km"), "prata"],
    [30000, "30K", t("Primeiros 30 km"), "ouro"],
    [42195, "42,2", t("Primeira maratona"), "ouro"],
  ]) {
    const a = corridas.find((x) => x.m >= dist * TOLERANCIA);
    add({
      grupo: "distancia", nome, centro, cima: t("Primeira vez"), baixo: nome, metal, feita: feita(a),
      falta: a ? null : { atual: maior?.m || 0, alvo: dist, texto: t("maior corrida: {km}", { km: kmTexto(maior?.m || 0) }) },
    });
  }

  // ---------- quilômetros somados desde o começo
  const totalM = corridas.reduce((s, a) => s + a.m, 0);
  for (const [km, metal] of [[500, "bronze"], [1000, "bronze"], [2000, "prata"], [3000, "prata"], [5000, "ouro"], [10000, "ouro"]]) {
    let soma = 0;
    const a = corridas.find((x) => (soma += x.m) >= km * 1000);
    add({
      grupo: "volume", nome: t("{n} km corridos", { n: num(km) }), centro: num(km), cima: t("Quilômetros corridos"), baixo: t("Desde o primeiro treino"), metal,
      feita: feita(a), falta: a ? null : { atual: totalM, alvo: km * 1000, texto: t("faltam {km}", { km: kmTexto(km * 1000 - totalM) }) },
    });
  }

  // ---------- a meta de cada ano (perfil.json)
  const metas = typeof P.meta_anual_km === "object" && P.meta_anual_km ? P.meta_anual_km : {};
  for (const [ano, km] of Object.entries(metas).sort()) {
    const doAno = corridas.filter((a) => String(a.ano) === ano);
    const soma0 = doAno.reduce((s, a) => s + a.m, 0);
    let soma = 0;
    const a = doAno.find((x) => (soma += x.m) >= km * 1000);
    if (!a && Number(ano) > new Date().getFullYear()) {
      add({ grupo: "volume", nome: t("Meta de {ano}: {n} km", { ano, n: num(km) }), centro: ano, cima: t("Meta do ano"), baixo: `${num(km)} km`, metal: "ouro", feita: null, falta: { atual: 0, alvo: km * 1000, texto: t("começa em janeiro") } });
      continue;
    }
    add({
      grupo: "volume", nome: t("Meta de {ano}: {n} km", { ano, n: num(km) }), centro: ano, cima: t("Meta do ano"), baixo: `${num(km)} km`, metal: "ouro",
      feita: feita(a), falta: a ? null : { atual: soma0, alvo: km * 1000, texto: t("faltam {km}", { km: kmTexto(km * 1000 - soma0) }) },
    });
  }

  // ---------- semanas grandes (de segunda a domingo)
  const semanas = new Map();
  for (const a of corridas) {
    const k = chaveDia(inicioSemana(a.data));
    if (!semanas.has(k)) semanas.set(k, []);
    semanas.get(k).push(a);
  }
  let maiorSemana = 0;
  for (const lista of semanas.values()) maiorSemana = Math.max(maiorSemana, lista.reduce((s, a) => s + a.m, 0));
  for (const [km, metal] of [[30, "bronze"], [50, "prata"], [75, "ouro"], [100, "ouro"]]) {
    let quem = null;
    for (const lista of semanas.values()) {
      let soma = 0;
      const a = lista.find((x) => (soma += x.m) >= km * 1000);
      if (a && (!quem || a.data < quem.data)) quem = a;
    }
    add({
      grupo: "semana", nome: t("Semana de {n} km", { n: km }), centro: String(km), cima: t("Numa semana só"), baixo: t("De segunda a domingo"), metal,
      feita: feita(quem), falta: quem ? null : { atual: maiorSemana, alvo: km * 1000, texto: t("maior semana: {km}", { km: kmTexto(maiorSemana) }) },
    });
  }

  // ---------- constância: semanas seguidas com pelo menos uma corrida
  const chaves = [...semanas.keys()].sort();
  const marcosSeq = [[4, "bronze"], [12, "prata"], [26, "ouro"], [52, "ouro"]];
  const atingiu = new Map();
  let seq = 0, maiorSeq = 0, anterior = null;
  for (const k of chaves) {
    const d = new Date(`${k}T12:00`);
    seq = anterior && Math.round((d - anterior) / 864e5) === 7 ? seq + 1 : 1;
    anterior = d;
    maiorSeq = Math.max(maiorSeq, seq);
    for (const [n] of marcosSeq) if (seq === n && !atingiu.has(n)) atingiu.set(n, semanas.get(k)[0]);
  }
  for (const [n, metal] of marcosSeq) {
    const a = atingiu.get(n);
    add({
      grupo: "constancia", nome: t("{n} semanas seguidas", { n }), centro: String(n), cima: t("Semanas seguidas"), baixo: t("Correndo toda semana"), metal,
      feita: feita(a), falta: a ? null : { atual: maiorSeq, alvo: n, texto: t("maior sequência: {n} semanas", { n: maiorSeq }) },
    });
  }

  // ---------- tempos (pelos melhores trechos de cada treino, em evolucao.json)
  const esforcos = EVO.esforcos || {};
  for (const [chave, alvo, centro, nome, metal] of [
    ["5K", 25 * 60, "25", t("5 km abaixo de 25 min"), "bronze"],
    ["5K", 22 * 60, "22", t("5 km abaixo de 22 min"), "prata"],
    ["5K", 20 * 60, "20", t("5 km abaixo de 20 min"), "ouro"],
    ["10K", 50 * 60, "50", t("10 km abaixo de 50 min"), "bronze"],
    ["10K", 45 * 60, "45", t("10 km abaixo de 45 min"), "prata"],
    ["10K", 42 * 60, "42", t("10 km abaixo de 42 min"), "ouro"],
    ["Half-Marathon", 2 * 3600, "2h", t("Meia abaixo de 2 h"), "bronze"],
    ["Half-Marathon", 110 * 60, "1h50", t("Meia abaixo de 1h50"), "prata"],
    ["Half-Marathon", 105 * 60, "1h45", t("Meia abaixo de 1h45"), "ouro"],
  ]) {
    const serie = (esforcos[chave] || []).slice().sort((x, y) => (x[0] < y[0] ? -1 : 1));
    const primeira = serie.find((x) => x[1] <= alvo);
    const melhor = serie.reduce((m, x) => Math.min(m, x[1]), Infinity);
    const a = primeira ? S.atividades.find((x) => String(x.id) === String(primeira[2])) || { data: new Date(`${primeira[0]}T12:00`), id: primeira[2] } : null;
    const rotulo = { "5K": "5K", "10K": "10K", "Half-Marathon": "21K" }[chave];
    add({
      grupo: "tempo", nome, centro: `<${centro}`, cima: t("Abaixo de"), baixo: `${rotulo} · ${tempo(alvo)}`, metal, tamCentro: centro.length > 2 ? 50 : 62,
      feita: feita(a),
      falta: a ? null : { atual: Number.isFinite(melhor) ? alvo : 0, alvo: Number.isFinite(melhor) ? melhor : 1, texto: Number.isFinite(melhor) ? t("melhor: {tempo}, faltam {s}", { tempo: tempo(melhor), s: tempo(melhor - alvo) }) : t("ainda sem tempo nessa distância") },
    });
  }

  // ---------- provas
  const provas = S.atividades.filter((a) => a.prova).sort((x, y) => x.data - y.data);
  for (const [n, metal] of [[1, "bronze"], [5, "prata"], [10, "ouro"], [20, "ouro"]]) {
    const a = provas[n - 1];
    add({
      grupo: "provas", nome: n === 1 ? t("Primeira prova") : t("{n} provas", { n }), centro: String(n), cima: n === 1 ? t("Primeira prova") : t("Provas corridas"), baixo: t("Com número no peito"), metal,
      feita: feita(a), falta: a ? null : { atual: provas.length, alvo: n, texto: plural(provas.length, "{n} prova até agora", "{n} provas até agora") },
    });
  }
  const meiaProva = provas.find((a) => a.m >= 21097 * 0.98);
  add({ grupo: "provas", nome: t("Meia maratona em prova"), centro: "21,1", cima: t("Meia maratona"), baixo: t("Com número no peito"), metal: "ouro", feita: feita(meiaProva), falta: meiaProva ? null : { atual: 0, alvo: 1, texto: t("ainda pela frente") } });

  // ---------- especiais
  const cedo = corridas.find((a) => a.data.getHours() < 6);
  add({ grupo: "especiais", nome: t("Antes das 6h"), centro: "5h", cima: t("Madrugada"), baixo: t("Largou antes das 6h"), metal: "prata", feita: feita(cedo), falta: cedo ? null : { atual: 0, alvo: 1, texto: t("ainda pela frente") } });
  const chuva = corridas.filter((a) => a.cl && a.cl[2] > 0);
  add({ grupo: "especiais", nome: t("10 corridas na chuva"), centro: "10", cima: t("Na chuva"), baixo: t("Dez corridas molhadas"), metal: "prata", feita: feita(chuva[9]), falta: chuva[9] ? null : { atual: chuva.length, alvo: 10, texto: t("{n} até agora", { n: chuva.length }) } });
  const calor = corridas.find((a) => a.cl && a.cl[0] >= 30);
  add({ grupo: "especiais", nome: t("Corrida acima de 30 °C"), centro: "30°", cima: t("No calor"), baixo: t("Acima de 30 graus"), metal: "bronze", feita: feita(calor), falta: calor ? null : { atual: 0, alvo: 1, texto: t("ainda pela frente") } });
  const subida = corridas.find((a) => a.el >= 400);
  const maiorSubida = corridas.reduce((m, a) => Math.max(m, a.el || 0), 0);
  add({ grupo: "especiais", nome: t("400 m de subida numa corrida"), centro: "400", cima: t("Subida"), baixo: t("Metros num treino só"), metal: "ouro", feita: feita(subida), falta: subida ? null : { atual: maiorSubida, alvo: 400, texto: t("maior subida: {m} m", { m: maiorSubida }) } });

  // ---------- as do perfil.json ("conquistas"), escritas à mão
  for (const c of P.conquistas || []) {
    if (!c) continue;
    const nome = tr(c.nome || c.titulo || c) || "";
    if (!nome) continue;
    add({ grupo: "especiais", nome, centro: tr(c.centro) || "✦", cima: tr(c.cima) || t("Conquista"), baixo: nome, metal: c.metal || "ouro", feita: { data: c.data ? new Date(`${c.data}T12:00`) : null, id: c.strava_id || null }, falta: null });
  }

  return lista;
}

// ------------------------------------------------------------------ o desenho
const GRUPOS = () => [
  ["distancia", t("Distâncias"), t("A primeira vez em cada distância.")],
  ["volume", t("Quilômetros"), t("Somados desde o primeiro treino, e a meta de cada ano.")],
  ["semana", t("Semanas grandes"), t("Quilômetros somados de segunda a domingo.")],
  ["constancia", t("Constância"), t("Semanas seguidas com pelo menos uma corrida.")],
  ["tempo", t("Tempos"), t("Pelos melhores trechos de cada treino, não só em prova.")],
  ["provas", t("Provas"), t("Com número no peito.")],
  ["especiais", t("Especiais"), ""],
];

function medalha(m, i) {
  const face = faceMoeda(`c${i}`, { cima: m.cima, baixo: m.baixo, centro: esc(m.centro), rodape: m.feita?.data ? String(m.feita.data.getFullYear()) : "· · ·", metal: m.metal, tamCentro: m.tamCentro || (String(m.centro).length > 3 ? 50 : 62) });
  const pct = m.falta ? Math.max(0, Math.min(100, (m.falta.atual / m.falta.alvo) * 100)) : 100;
  const data = m.feita?.data ? dataLonga(m.feita.data) : "";
  const quando = m.feita ? (m.feita.id ? `<a href="${linkTreino(m.feita.id)}">${esc(data)}</a>` : esc(data)) : "";
  return `
    <li class="cq-item${m.feita ? " feita" : ""}">
      <button type="button" class="cq-medalha ${m.metal}" aria-label="${esc(m.nome)}${m.feita ? "" : `: ${esc(t("ainda não"))}`}">${face}</button>
      <p class="cq-nome">${esc(m.nome)}</p>
      ${m.feita ? `<p class="cq-quando">${quando}</p>` : `<div class="cq-falta"><div class="cq-barra"><i style="width:${pct.toFixed(1)}%"></i></div><p>${esc(m.falta.texto)}</p></div>`}
    </li>`;
}

function desenhar() {
  const lista = calcular();
  const feitas = lista.filter((m) => m.feita);
  const ultima = feitas.filter((m) => m.feita.data).sort((x, y) => y.feita.data - x.feita.data)[0];
  const proxima = lista.filter((m) => !m.feita && m.falta.alvo > 0).sort((x, y) => y.falta.atual / y.falta.alvo - x.falta.atual / x.falta.alvo)[0];

  const faixa = [
    [t("Conquistadas"), `${feitas.length} / ${lista.length}`],
    [t("Ouro"), num(feitas.filter((m) => m.metal === "ouro").length)],
    [t("A mais recente"), ultima ? ultima.nome : "–"],
    [t("A mais perto"), proxima ? proxima.nome : "–"],
  ];

  // o desafio em andamento ganha o destaque do topo, com a moeda que gira
  let destaque = "";
  if (P.final_hundred) {
    const E = estadoDesafio(P.final_hundred, S.atividades);
    const status = E.concluido ? t("Conquistada: {km} em 7 dias.", { km: kmTexto(E.total) })
      : E.fase === "antes" ? t("Em jogo a partir de segunda, 14 de dezembro.")
      : E.fase === "durante" ? t("Em jogo agora: {km} de 100.", { km: num1(E.total / 1000) })
      : t("Fechou em {km}.", { km: kmTexto(E.total) });
    destaque = `
      <section class="cq-destaque${E.concluido ? " feita" : ""}" aria-labelledby="cq-destaque-titulo">
        ${moedaFinal(P.final_hundred.numero)}
        <div>
          <p class="fh-selo">${E.concluido ? t("Conquista especial") : t("Em jogo")}</p>
          <h2 id="cq-destaque-titulo">The Final Hundred</h2>
          <p class="cq-destaque-texto">${esc(t("100 km de corrida em 7 dias, número {n}.", { n: P.final_hundred.numero }))} ${esc(status)}</p>
          <a class="botao-fh" href="final-hundred.html">${t("Acompanhar o desafio")}</a>
        </div>
      </section>`;
  }

  const grupos = GRUPOS()
    .map(([id, titulo, sub]) => {
      const doGrupo = lista.map((m, i) => [m, i]).filter(([m]) => m.grupo === id);
      if (!doGrupo.length) return "";
      const n = doGrupo.filter(([m]) => m.feita).length;
      return `
        <section class="secao secao-pagina cq-grupo" aria-labelledby="cq-${id}">
          <div class="secao-cabeca"><div><h2 id="cq-${id}">${esc(titulo)} <small>${n}/${doGrupo.length}</small></h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ""}</div></div>
          <ol class="cq-grade">${doGrupo.map(([m, i]) => medalha(m, i)).join("")}</ol>
        </section>`;
    })
    .join("");

  $("#conquistas-pagina").innerHTML = `
    <header class="pagina-cabeca"><h1>${t("Conquistas")}</h1></header>
    <dl class="faixa-numeros faixa-pagina cq-faixa">${faixa.map(([dt, dd]) => `<div class="num-capa"><dt class="rotulo">${esc(dt)}</dt><dd class="valor">${esc(dd)}</dd></div>`).join("")}</dl>
    ${destaque}
    ${grupos}
    <p class="nota-pagina">${t("Tudo calculado sozinho a partir das corridas do Strava (caminhadas e atividades inseridas à mão não contam). Toque numa medalha para girá-la.")}</p>`;

  girarMoeda($(".cq-destaque .fh-moeda"));
  // tocar numa medalha dá uma volta inteira nela
  $$(".cq-medalha").forEach((b) => {
    b.onclick = () => {
      b.classList.remove("gira");
      void b.offsetWidth;
      b.classList.add("gira");
    };
  });
}
