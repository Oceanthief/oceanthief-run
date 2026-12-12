// Página de visitas: escondida (fora do menu, do sitemap e dos buscadores), só para o Victor. Lê os
// contadores públicos do GoatCounter: o total, os últimos 30 e 7 dias, cada página, os últimos treinos
// e os cliques. Monta também links com ?utm_ para saber de onde vêm as visitas (Instagram, WhatsApp...).
// O GoatCounter guarda esses números em cache por até 4 horas: uma visita nova demora a aparecer.
import { $, carregarTudo, esc, montarRodape, montarTopo, nomeTopo, num } from "./comum.js";

const PAGINAS = [
  ["", "Início"],
  ["provas.html", "Provas"],
  ["evolucao.html", "Evolução"],
  ["pontos.html", "O ano em pontos"],
  ["conquistas.html", "Conquistas"],
  ["plano.html", "Plano"],
  ["final-hundred.html", "Final Hundred"],
];
// os eventos "seguir-strava/<página>" (comum.js, paginaAtual)
const PAGINAS_EVENTO = [
  ["inicio", "Início"],
  ["treino", "Página de um treino"],
  ["provas", "Provas"],
  ["evolucao", "Evolução"],
  ["pontos", "O ano em pontos"],
  ["conquistas", "Conquistas"],
  ["plano", "Plano"],
  ["final-hundred", "Final Hundred"],
];
// [utm_source, utm_campaign sugerida, nome]
const ORIGENS = [
  ["instagram", "bio", "Instagram, link da bio"],
  ["instagram", "story", "Instagram, story"],
  ["whatsapp", "conversa", "WhatsApp"],
  ["strava", "descricao", "Strava, descrição do treino"],
  ["outro", "link", "Outro lugar"],
];
const TREINOS = 40; // quantos treinos recentes a página consulta (um pedido por treino)

const raiz = location.pathname.replace(/[^/]*$/, ""); // "/oceanthief-run/"
let S, P, BASE;

iniciar();

async function iniciar() {
  try {
    ({ site: S, perfil: P } = await carregarTudo());
  } catch (erro) {
    $("#visitas-pagina").innerHTML = `<p class="vazio">${esc(erro.message)}</p>`;
    return;
  }
  document.title = "Visitas";
  montarTopo({ nome: nomeTopo(S, P), pagina: "visitas", saude: !!P.saude, final: !!P.final_hundred });
  montarRodape(S, P);
  if (!/^[a-z0-9-]+$/.test(P.goatcounter || "")) {
    $("#visitas-pagina").innerHTML = `<header class="pagina-cabeca"><h1>Visitas</h1></header>
      <p class="vazio">O contador não está ligado: falta "goatcounter" no config/perfil.json.</p>`;
    return;
  }
  BASE = `https://${P.goatcounter}.goatcounter.com`;
  desenhar();
}

// ------------------------------------------------------------------ os números
// 404 do GoatCounter = caminho sem nenhuma visita ainda; null = não deu para ler
async function contador(caminho, inicio = "") {
  try {
    const r = await fetch(`${BASE}/counter/${encodeURIComponent(caminho)}.json${inicio ? `?start=${inicio}` : ""}`);
    if (r.status === 404) return 0;
    if (!r.ok) return null;
    const d = await r.json();
    return Number(String(d?.count ?? "").replace(/\D/g, "")) || 0;
  } catch {
    return null;
  }
}

// no máximo 6 pedidos ao mesmo tempo, para não ser bloqueado
async function emLotes(itens, f, max = 6) {
  const saida = new Array(itens.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(max, itens.length) }, async () => {
      while (i < itens.length) {
        const k = i++;
        saida[k] = await f(itens[k]);
      }
    }),
  );
  return saida;
}

const n = (v) => (v == null ? "–" : num(v));
const dataCurta = (d) => d.toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" });

function linhas(lista, vazio) {
  if (!lista.length) return `<p class="vazio">${esc(vazio)}</p>`;
  return `<div class="tabela-rolavel"><table class="tabela-visitas"><tbody>
    ${lista.map(([nome, sub, v, href]) => `<tr${v ? "" : ' class="zero"'}>
      <th>${href ? `<a href="${esc(href)}">${esc(nome)}</a>` : esc(nome)}${sub ? `<small>${esc(sub)}</small>` : ""}</th>
      <td>${n(v)}</td></tr>`).join("")}
  </tbody></table></div>`;
}

async function desenhar() {
  const treinos = [...S.atividades].sort((a, b) => b.data - a.data).slice(0, TREINOS);
  const pagina = $("#visitas-pagina");
  pagina.innerHTML = `
    <header class="pagina-cabeca"><h1>Visitas</h1></header>
    <p class="nota-pagina">Página escondida: não está no menu nem nos buscadores. Os números vêm do GoatCounter, sem cookies, e podem levar até 4 horas para mudar. O total só aparece no rodapé do site a partir de ${num(P.visitas_a_partir_de ?? 1000)} visitas.</p>
    <section class="secao"><div class="visitas-grade" id="v-totais"><p class="vazio" data-carregando>Lendo o GoatCounter…</p></div></section>
    <section class="secao"><div class="secao-cabeca"><h2>Por página</h2></div><div id="v-paginas"></div></section>
    <section class="secao"><div class="secao-cabeca"><div><h2>Treinos</h2><p class="sub">Os ${TREINOS} mais recentes, do mais visto ao menos visto. A página de prévia (t/…) e a do treino contam juntas.</p></div></div><div id="v-treinos"></div></section>
    <section class="secao"><div class="secao-cabeca"><div><h2>Cliques</h2><p class="sub">Desde 12/12/2026, quando o “Follow me on Strava” passou a ser contado.</p></div></div><div id="v-cliques"></div></section>
    <section class="secao" id="v-link"></section>
    <section class="secao" id="v-navegador"></section>`;
  linkComOrigem(treinos);
  esteNavegador();

  const [total, mes, semana] = await Promise.all([contador("TOTAL"), contador("TOTAL", "month"), contador("TOTAL", "week")]);
  $("#v-totais").innerHTML = [
    [total, "Desde o começo"],
    [mes, "Últimos 30 dias"],
    [semana, "Últimos 7 dias"],
  ].map(([v, r]) => `<div class="visitas-cartao"><strong>${n(v)}</strong><span>${esc(r)}</span></div>`).join("");

  const porPagina = await emLotes(PAGINAS, ([arq]) => contador(raiz + arq));
  $("#v-paginas").innerHTML = linhas(
    PAGINAS.map(([arq, nome], i) => [nome, "", porPagina[i], `./${arq}`]).sort((a, b) => (b[2] ?? -1) - (a[2] ?? -1)),
    "Nenhuma página.",
  );

  const cliquesStrava = await emLotes(PAGINAS_EVENTO, ([p]) => contador(`seguir-strava/${p}`));
  const abrir = await emLotes(["treino", "resumo"], (m) => contador(`abrir-compartilhar/${m}`));
  const totalStrava = cliquesStrava.reduce((s, v) => s + (v || 0), 0);
  $("#v-cliques").innerHTML = linhas(
    [
      ["Follow me on Strava", "todas as páginas", totalStrava],
      ...PAGINAS_EVENTO.map(([, nome], i) => [`Follow me on Strava: ${nome}`, "", cliquesStrava[i]]).filter((l) => l[2]),
      ["Abriu “Compartilhar” num treino", "", abrir[0]],
      ["Abriu “Compartilhar” no resumo do período", "", abrir[1]],
    ],
    "Nenhum clique.",
  );

  const porTreino = await emLotes(treinos, (a) => contador(`${raiz}t/${a.id}.html`));
  const lista = treinos.map((a, i) => [a.n, dataCurta(a.data), porTreino[i], `t/${a.id}.html`]);
  const vistos = lista.filter((l) => l[2]).sort((a, b) => b[2] - a[2]);
  const semVisita = lista.length - vistos.length;
  $("#v-treinos").innerHTML =
    linhas(vistos, "Nenhum dos treinos recentes foi aberto ainda.") +
    (vistos.length && semVisita ? `<p class="sub visitas-resto">E mais ${num(semVisita)} ${semVisita === 1 ? "treino" : "treinos"} sem visita.</p>` : "");
}

// ------------------------------------------------------------------ link com origem
// O GoatCounter lê ?utm_source (de onde) e ?utm_campaign (qual post) e mostra em "Campaigns"; o
// caminho da página fica limpo (comum.js, caminhoContado), então a visita conta também na página.
function linkComOrigem(treinos) {
  const el = $("#v-link");
  const site = location.origin + raiz;
  el.innerHTML = `
    <div class="secao-cabeca"><div><h2>Link com origem</h2><p class="sub">Para pôr no Instagram, no WhatsApp ou no Strava e ver no GoatCounter (em Campaigns) de onde a visita veio.</p></div></div>
    <form class="visitas-form" id="v-form">
      <label>Página
        <select name="destino">
          ${PAGINAS.map(([arq, nome]) => `<option value="${esc(arq)}">${esc(nome)}</option>`).join("")}
          <optgroup label="Treinos recentes">
            ${treinos.slice(0, 20).map((a) => `<option value="t/${a.id}.html">${esc(`${a.n} · ${dataCurta(a.data)}`)}</option>`).join("")}
          </optgroup>
        </select>
      </label>
      <label>Onde o link vai
        <select name="origem">${ORIGENS.map(([, , nome], i) => `<option value="${i}">${esc(nome)}</option>`).join("")}</select>
      </label>
      <label>Nome da campanha
        <input name="campanha" type="text" autocomplete="off" spellcheck="false" maxlength="40">
      </label>
      <output class="visitas-link" id="v-saida"></output>
      <button type="button" class="botao-texto" id="v-copiar">Copiar o link</button>
    </form>`;
  const form = $("#v-form");
  const campanha = form.elements.campanha;
  const limpar = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  let sugerida = "";
  const montar = () => {
    const [fonte] = ORIGENS[+form.elements.origem.value];
    const q = new URLSearchParams({ utm_source: fonte, utm_campaign: limpar(campanha.value) || sugerida });
    $("#v-saida").textContent = `${site}${form.elements.destino.value}?${q}`;
  };
  const sugerir = () => {
    // a campanha sugerida: o tipo de post e, num treino, o dia dele ("story-2026-12-11")
    const [, tipo] = ORIGENS[+form.elements.origem.value];
    const a = treinos.find((x) => `t/${x.id}.html` === form.elements.destino.value);
    const nova = a ? `${tipo}-${a.dia}` : tipo;
    if (!campanha.value || limpar(campanha.value) === sugerida) campanha.value = nova;
    sugerida = nova;
    montar();
  };
  form.elements.destino.addEventListener("change", sugerir);
  form.elements.origem.addEventListener("change", sugerir);
  campanha.addEventListener("input", montar);
  form.addEventListener("submit", (e) => e.preventDefault());
  $("#v-copiar").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    try {
      await navigator.clipboard.writeText($("#v-saida").textContent);
      b.textContent = "Copiado";
    } catch {
      getSelection()?.selectAllChildren($("#v-saida"));
      b.textContent = "Selecionado: copie com Ctrl+C";
    }
    setTimeout(() => (b.textContent = "Copiar o link"), 2200);
  });
  sugerir();
}

// ------------------------------------------------------------------ não contar as próprias visitas
// O count.js do GoatCounter não conta nada quando o localStorage tem skipgc = "t".
function esteNavegador() {
  const el = $("#v-navegador");
  const pintar = () => {
    let fora = false;
    try {
      fora = localStorage.getItem("skipgc") === "t";
    } catch {}
    el.innerHTML = `
      <div class="secao-cabeca"><div><h2>Este navegador</h2><p class="sub">${fora ? "As suas visitas neste navegador não entram na conta." : "As visitas deste navegador entram na conta. Desligue no celular e no computador para os números serem só dos outros."}</p></div></div>
      <button type="button" class="botao-texto" id="v-skip">${fora ? "Voltar a contar este navegador" : "Não contar este navegador"}</button>`;
    $("#v-skip").addEventListener("click", () => {
      try {
        if (fora) localStorage.removeItem("skipgc");
        else localStorage.setItem("skipgc", "t");
      } catch {}
      pintar();
    });
  };
  pintar();
}
