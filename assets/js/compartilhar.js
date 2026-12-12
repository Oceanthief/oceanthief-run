// A janela de compartilhar (um <dialog>), com dois usos:
// - na página do treino, o botão "Compartilhar" mostra as figuras do treino (figuras.js) em PNG de fundo
//   transparente; a prévia pode ficar sobre uma foto da pessoa, que não sai do navegador;
// - na página inicial, os resumos do mês e do ano (resumos.js), calculados na hora com os dados do site:
//   o período escolhido, o esporte, o fundo café ou transparente e a foto do modelo "Retrato".
// Nas duas, cada imagem pode ser baixada, copiada (para colar no story do Instagram) ou mandada pela
// folha de compartilhar do celular.
//
// Depois de desenhada, a figura passa pela montagem (montar): a faixa escura atrás do desenho, a linha
// de créditos (o relógio Garmin, que a Garmin pede, e o endereço do site, se escolhido), o formato do
// Instagram (story 9:16, feed 3:4 ou 4:5, quadrado) e, com uma foto escolhida, a foto de fundo. Sem foto
// de fundo, sai PNG transparente; com ela, JPG pronto para o story.
import { $, $$, buscarJSON, contarEvento, esc, GRUPOS, t } from "./comum.js";
import { carregarFonte, CORES, dadosDoTreino, edicaoAnterior, FIGURAS, jpgDe, LARGURA, limparNome, MAIUSC, NOMES_CORES, nivelDaSombra, pincel, pngDe } from "./figuras.js";
import { dadosDoPeriodo, MODELOS, periodosDisponiveis, pintarFundoCafe } from "./resumos.js";
import { mesmaRota } from "./analise.js";
import { capaDaRotaAnimada, DURACAO, gravarRotaAnimada, tipoDeVideo } from "./rota-animada.js";

// os níveis de sombra; "auto" escolhe pela foto (a mais clara pede mais)
const NIVEIS = ["nenhuma", "suave", "contorno", "faixa", "auto"];
const NOMES_NIVEIS = () => ({ nenhuma: t("sombra|Nenhuma"), suave: t("sombra|Suave"), contorno: t("sombra|Contorno"), faixa: t("sombra|Faixa"), auto: t("sombra|Automática") });
// Os formatos do Instagram. No story, a figura fica dentro da área livre: o Instagram põe o nome em cima
// (uns 250 px) e a caixa de resposta embaixo (uns 330 px).
const FORMATOS = {
  original: null,
  story: { w: 1080, h: 1920, topo: 250, base: 330 },
  feed34: { w: 1080, h: 1440, topo: 60, base: 60 },
  feed45: { w: 1080, h: 1350, topo: 60, base: 60 },
  quadrado: { w: 1080, h: 1080, topo: 50, base: 50 },
};
const NOMES_FORMATOS = () => ({ original: t("formato|Original"), story: "Story 9:16", feed34: "Feed 3:4", feed45: "Feed 4:5", quadrado: t("formato|Quadrado") });

const CHAVE = "strava-site:figuras";
const op = { cor: "neon", grade: false, sombra: "suave", fundo: "cafe", esporte: null, formato: "original", fotoFundo: true, assinatura: false };
try {
  Object.assign(op, JSON.parse(localStorage.getItem(CHAVE) || "{}"));
  if (!CORES[op.cor]) op.cor = "neon";
  // a sombra era liga/desliga
  if (typeof op.sombra === "boolean") op.sombra = op.sombra ? "suave" : "nenhuma";
  if (!NIVEIS.includes(op.sombra)) op.sombra = "suave";
  if (!(op.formato in FORMATOS)) op.formato = "original";
} catch {}
const guardar = () => {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(op));
  } catch {}
};
// as figuras e os resumos marcados como `nova` só aparecem com ?figuras=novas (página do treino) ou
// ?resumos=novos (página inicial) no endereço, até serem aprovados
const busca = new URLSearchParams(location.search);
const verNovas = busca.get("figuras") === "novas" || busca.get("resumos") === "novos";

let dialogo;
let galeria;
let modo = null; // "treino" ou "periodo"
let D = null; // os dados do treino
let P = null; // o que veio para os resumos: { S, P, atividades, rotas, ano, mes }
let R = null; // os dados do período escolhido
let fotoUrl = null; // a foto da prévia (treino)
let fotoImg = null; // a mesma foto, carregada, para ir de fundo na imagem
let fotoRetrato = null; // a imagem do modelo "Retrato" (período)
let rodada = 0;
const urls = [];

// dá para compartilhar arquivo? (no celular, sim; no computador, quase nunca)
const podeCompartilhar = (() => {
  try {
    return !!navigator.canShare?.({ files: [new File([new Blob()], "x.png", { type: "image/png" })] });
  } catch {
    return false;
  }
})();

function criar() {
  dialogo = document.createElement("dialog");
  dialogo.className = "compartilhar";
  dialogo.setAttribute("aria-labelledby", "comp-titulo");
  dialogo.innerHTML = `
    <div class="comp-cabeca">
      <h2 id="comp-titulo"></h2>
      <button type="button" class="comp-fechar" aria-label="${esc(t("Fechar"))}">×</button>
    </div>
    <div class="comp-corpo">
      <div class="fig-opcoes"></div>
      <div class="fig-galeria fundo-xadrez"></div>
    </div>`;
  document.body.append(dialogo);
  galeria = $(".fig-galeria", dialogo);

  $(".comp-fechar", dialogo).onclick = () => dialogo.close();
  dialogo.addEventListener("click", (ev) => {
    // clicar fora da janela (no fundo escurecido) também fecha
    if (ev.target === dialogo) return dialogo.close();
    const cor = ev.target.closest("[data-cor]");
    if (cor) {
      op.cor = cor.dataset.cor;
      guardar();
      $$(".fig-cores button", dialogo).forEach((x) => x.setAttribute("aria-pressed", String(x === cor)));
      desenhar();
    }
    const f = ev.target.closest("[data-fundo]");
    if (f) {
      const tinhaFoto = !!fotoImg;
      fotoUrl = null;
      fotoImg = null;
      marcar(".fig-fundo", f);
      galeria.className = `fig-galeria fundo-${f.dataset.fundo}`;
      $$(".fig-previa", galeria).forEach((x) => (x.style.backgroundImage = ""));
      mostrarOpcoesDaFoto();
      // a foto saiu: as figuras que a usavam (de fundo ou na sombra automática) são refeitas
      if (tinhaFoto && (op.fotoFundo || op.sombra === "auto")) desenhar();
    }
    const png = ev.target.closest("[data-png]");
    if (png) {
      op.fundo = png.dataset.png;
      guardar();
      marcar(".fig-fundo-png", png);
      ajustarPeriodo();
      desenhar();
    }
    const esp = ev.target.closest("[data-esporte]");
    if (esp) {
      op.esporte = esp.dataset.esporte;
      guardar();
      marcar(".fig-esporte", esp);
      calcular();
      desenhar();
    }
    const nivel = ev.target.closest("[data-sombra]");
    if (nivel) {
      op.sombra = nivel.dataset.sombra;
      guardar();
      marcar(".fig-sombras", nivel);
      desenhar();
    }
    const formato = ev.target.closest("[data-formato]");
    if (formato) {
      op.formato = formato.dataset.formato;
      guardar();
      marcar(".fig-formatos", formato);
      desenhar();
    }
  });
  dialogo.addEventListener("change", async (ev) => {
    const alvo = ev.target;
    if (["fig-grade", "fig-foto-fundo", "fig-assinatura"].includes(alvo.id)) {
      op[{ "fig-grade": "grade", "fig-foto-fundo": "fotoFundo", "fig-assinatura": "assinatura" }[alvo.id]] = alvo.checked;
      guardar();
      desenhar();
    } else if (alvo.id === "fig-periodo") {
      const [ano, mes] = alvo.value.split("-").map(Number);
      Object.assign(P, { ano, mes: Number.isFinite(mes) ? mes : null });
      calcular();
      desenhar();
    } else if (alvo.matches(".fig-foto input")) {
      const arq = alvo.files?.[0];
      if (!arq) return;
      if (modo === "treino") {
        if (fotoUrl) URL.revokeObjectURL(fotoUrl);
        fotoUrl = URL.createObjectURL(arq);
        fotoImg = await carregarImagem(fotoUrl).catch(() => null);
        $$(".fig-fundo button", dialogo).forEach((x) => x.setAttribute("aria-pressed", "false"));
        galeria.className = "fig-galeria fundo-foto";
        $$(".fig-previa", galeria).forEach((x) => (x.style.backgroundImage = `url(${fotoUrl})`));
        mostrarOpcoesDaFoto();
        if (op.fotoFundo || op.sombra === "auto") desenhar();
      } else {
        const url = URL.createObjectURL(arq);
        fotoRetrato = await carregarImagem(url).catch(() => fotoRetrato);
        calcular();
        desenhar();
      }
    }
  });
  galeria.addEventListener("click", agir);
}

const marcar = (grupo, b) => $$(`${grupo} button`, dialogo).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));

const carregarImagem = (src) =>
  new Promise((ok, falha) => {
    if (!src) return falha(new Error("sem foto"));
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = falha;
    img.src = src;
  });

// os controles comuns aos dois usos: a cor de destaque e a grade técnica
function controlesComuns() {
  const nomes = NOMES_CORES();
  return `<div class="fig-cores" role="group" aria-label="${esc(t("Cor de destaque"))}">${Object.entries(CORES)
    .map(([k, v]) => `<button type="button" data-cor="${k}" style="background:${v}" aria-label="${esc(nomes[k])}" title="${esc(nomes[k])}" aria-pressed="${k === op.cor}"></button>`)
    .join("")}</div>
    <label><input type="checkbox" id="fig-grade"${op.grade ? " checked" : ""}> ${esc(t("Grade técnica"))}</label>`;
}

// a sombra em níveis e o formato de saída, cada um numa linha de botões com o nome na frente
function abasDe(classe, rotulo, nomes, atual, dado) {
  return `<div class="fig-linha ${classe}"><span class="fig-rotulo">${esc(rotulo)}</span><div class="abas" role="group" aria-label="${esc(rotulo)}">${Object.entries(nomes)
    .map(([k, nome]) => `<button type="button" data-${dado}="${k}" aria-pressed="${k === atual}">${esc(nome)}</button>`)
    .join("")}</div></div>`;
}
const controlesSombra = () => abasDe("fig-sombras", t("Sombra"), NOMES_NIVEIS(), op.sombra, "sombra");
const controlesFormato = () => abasDe("fig-formatos", t("Formato"), NOMES_FORMATOS(), op.formato, "formato");

// "Foto de fundo na imagem" só aparece com uma foto escolhida
function mostrarOpcoesDaFoto() {
  const caixa = $(".fig-so-foto", dialogo);
  if (caixa) caixa.hidden = !fotoImg;
}

function montarOpcoes() {
  const caixa = $(".fig-opcoes", dialogo);
  if (modo === "treino") {
    $("#comp-titulo", dialogo).textContent = t("Compartilhar");
    caixa.innerHTML = `
      <div class="fig-controles">
        ${controlesComuns()}
        <label><input type="checkbox" id="fig-assinatura"${op.assinatura ? " checked" : ""}> ${esc(t("Endereço do site"))}</label>
      </div>
      <div class="fig-controles">${controlesSombra()}${controlesFormato()}</div>
      <div class="fig-controles">
        <div class="fig-linha"><span class="fig-rotulo">${esc(t("Fundo da prévia"))}</span><div class="abas fig-fundo" role="group" aria-label="${esc(t("Fundo da prévia"))}">
          <button type="button" data-fundo="xadrez" aria-pressed="${!fotoImg}">${esc(t("Transparente"))}</button>
          <button type="button" data-fundo="escuro" aria-pressed="false">${esc(t("Escuro"))}</button>
          <button type="button" data-fundo="claro" aria-pressed="false">${esc(t("Claro"))}</button>
          <label class="fig-foto"><input type="file" accept="image/*"><span>${esc(t("Sua foto"))}</span></label>
        </div></div>
        <label class="fig-so-foto"${fotoImg ? "" : " hidden"}><input type="checkbox" id="fig-foto-fundo"${op.fotoFundo ? " checked" : ""}> ${esc(t("Foto de fundo na imagem"))}</label>
      </div>
      <p class="fig-nota">${esc(t("Sem foto de fundo, a imagem sai em PNG transparente, para colar por cima de uma foto no Instagram. Com a sua foto de fundo, sai em JPG pronto para o story. A foto não sai do navegador."))}</p>`;
    galeria.className = `fig-galeria ${fotoImg ? "fundo-foto" : "fundo-xadrez"}`;
    return;
  }
  $("#comp-titulo", dialogo).textContent = t("Resumo para compartilhar");
  const periodos = periodosDisponiveis(P.atividades);
  const atual = P.mes == null ? String(P.ano) : `${P.ano}-${P.mes}`;
  const opcoes = periodos
    .map((g) => `<optgroup label="${g.ano}">
      <option value="${g.ano}"${atual === String(g.ano) ? " selected" : ""}>${esc(g.emCurso ? t("{ano} até agora", { ano: g.ano }) : t("{ano} inteiro", { ano: g.ano }))}</option>
      ${g.meses.map((m) => `<option value="${g.ano}-${m.mes}"${atual === `${g.ano}-${m.mes}` ? " selected" : ""}>${esc(`${m.nome.charAt(0).toLocaleUpperCase()}${m.nome.slice(1)} ${g.ano}`)}</option>`).join("")}
    </optgroup>`)
    .join("");
  const esportes = [["corrida", GRUPOS.corrida.nome], ["caminhada", GRUPOS.caminhada.nome], ["tudo", t("Tudo")]];
  caixa.innerHTML = `
    <div class="fig-controles fig-periodo">
      <label class="fig-select"><span>${esc(t("Período"))}</span><select id="fig-periodo">${opcoes}</select></label>
      <div class="abas fig-esporte" role="group" aria-label="${esc(t("Esporte"))}">${esportes
        .map(([k, nome]) => `<button type="button" data-esporte="${k}" aria-pressed="${k === op.esporte}">${esc(nome)}</button>`)
        .join("")}</div>
    </div>
    <div class="fig-controles">
      ${controlesComuns()}
      <div class="abas fig-fundo-png" role="group" aria-label="${esc(t("Fundo da imagem"))}">
        <button type="button" data-png="cafe" aria-pressed="${op.fundo !== "transparente"}">${esc(t("Fundo café"))}</button>
        <button type="button" data-png="transparente" aria-pressed="${op.fundo === "transparente"}">${esc(t("Transparente"))}</button>
      </div>
      <label class="fig-foto"><input type="file" accept="image/*"><span>${esc(t("Foto do retrato"))}</span></label>
    </div>
    <div class="fig-controles"><div class="fig-sombra-png">${controlesSombra()}</div>${controlesFormato()}</div>
    <p class="fig-nota">${esc(t("Os números são calculados agora, com os treinos que já estão no site. A foto escolhida só entra no modelo Retrato e não sai do navegador."))}</p>`;
  ajustarPeriodo();
}

// com fundo café, a prévia fica sem xadrez e a opção de sombra some (só vale no transparente)
function ajustarPeriodo() {
  const transp = op.fundo === "transparente";
  galeria.className = `fig-galeria ${transp ? "fundo-xadrez" : "fundo-nenhum"}`;
  const s = $(".fig-sombra-png", dialogo);
  if (s) s.hidden = !transp;
}

function calcular() {
  R = dadosDoPeriodo({ atividades: P.atividades, rotas: P.rotas, perfil: P.P, ano: P.ano, mes: P.mes, esporte: op.esporte, foto: fotoRetrato });
}

// as figuras (ou os modelos) que dá para fazer com estes dados
function prontas() {
  const [lista, dados] = modo === "treino" ? [FIGURAS, D] : [MODELOS, R];
  return lista.filter((f) => {
    if (f.nova && !verNovas) return false;
    try {
      return f.pronta(dados);
    } catch {
      return false;
    }
  });
}

const textoAlt = (f) =>
  modo === "treino"
    ? t("Figura {nome} do treino {treino}", { nome: f.nome(), treino: limparNome(D.a.n) })
    : t("Resumo {nome}: {periodo}, {esporte}", { nome: f.nome(), periodo: R.titulo, esporte: R.nomeEsporte });

// ------------------------------------------------------------------ montagem
// A foto cobrindo uma área (como background-size: cover), desenhada em `ctx`.
function cobrirCom(ctx, img, x, y, w, h) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * k;
  const ih = img.naturalHeight * k;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

const tela = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.round(w), height: Math.round(h) });

// A faixa: uma nuvem escura que acompanha o desenho. A silhueta do desenho é engrossada (desenhada em
// volta de si mesma) e borrada pela sombra do canvas, que funciona em todos os navegadores; o desenho
// vai por cima. Cobre as letras e os traços, não a figura inteira.
function comFaixa(c) {
  const w = c.width;
  const h = c.height;
  const sil = tela(w, h);
  const s = sil.getContext("2d");
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    s.drawImage(c, Math.cos(a) * 16, Math.sin(a) * 16);
  }
  s.globalCompositeOperation = "source-in";
  s.fillStyle = "#000";
  s.fillRect(0, 0, w, h);
  const out = tela(w, h);
  const ctx = out.getContext("2d");
  ctx.save();
  // a silhueta fica fora da tela e só a sombra dela cai dentro
  Object.assign(ctx, { shadowColor: "rgba(0,0,0,0.62)", shadowBlur: 46, shadowOffsetX: w + 400 });
  ctx.drawImage(sil, -(w + 400), 0);
  ctx.drawImage(sil, -(w + 400), 0);
  ctx.restore();
  ctx.drawImage(c, 0, 0);
  return out;
}

// O endereço do site, para a assinatura (no site publicado: oceanthief.github.io/oceanthief-run)
const enderecoDoSite = () => new URL(".", document.baseURI).href.replace(/^https?:\/\//, "").replace(/\/$/, "");

// O relógio Garmin dos dados: a Garmin pede o nome do aparelho junto de dados vindos dele, inclusive
// em imagens para redes sociais. No resumo do período, o aparelho Garmin mais usado nele.
function relogioGarmin() {
  if (modo === "treino") return /garmin/i.test(D?.a?.ap || "") ? D.a.ap : null;
  const conta = new Map();
  for (const a of R?.atual?.lista || []) if (/garmin/i.test(a.ap || "")) conta.set(a.ap, (conta.get(a.ap) || 0) + 1);
  return [...conta.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || null;
}

// A linha de créditos embaixo da figura: o endereço do site à esquerda (se escolhido) e o relógio à
// direita. Na figura transparente, vira uma tira a mais; no resumo com fundo café, vai por cima do pé.
function comCreditos(c, opDes, emCima) {
  const garmin = relogioGarmin();
  // nos resumos, sem endereço do site (pedido do Victor); a opção é só das figuras do treino
  const site = op.assinatura && modo === "treino" ? enderecoDoSite() : "";
  if (!garmin && !site) return c;
  const ALT = 64;
  const out = emCima ? c : tela(c.width, c.height + ALT);
  if (!emCima) out.getContext("2d").drawImage(c, 0, 0);
  const p = pincel(out, opDes);
  const y = out.height - (emCima ? 30 : 24);
  const estilo = { tam: 24, peso: 600, espaco: 2.5, alpha: 0.85 };
  if (site) p.texto(MAIUSC(site), 40, y, { ...estilo, max: garmin ? 560 : LARGURA - 80 });
  if (garmin) p.texto(MAIUSC(garmin), LARGURA - 40, y, { ...estilo, alinhar: "right", max: 440 });
  return out;
}

// Onde a figura fica no formato escolhido: dentro da área livre, sem passar da largura; com a foto de
// fundo, encostada embaixo (a foto aparece em cima); sem ela, no meio. `lados`: margem dos lados (os
// resumos recortados no desenho precisam; as figuras do treino já trazem a delas).
function posicao(c, F, comFoto, lados = 0) {
  if (!F) return { W: c.width, H: c.height, x: 0, y: 0, w: c.width, h: c.height };
  const livre = F.h - F.topo - F.base;
  const k = Math.min(1, (F.w - 2 * lados) / c.width, livre / c.height);
  const w = c.width * k;
  const h = c.height * k;
  return { W: F.w, H: F.h, x: (F.w - w) / 2, w, h, y: comFoto ? F.h - F.base - h : F.topo + (livre - h) / 2 };
}

// O retângulo onde há desenho (pela transparência), com uma folga: os resumos de 1920 px de altura têm
// espaço vazio que, num formato mais baixo, só encolheria o que importa.
function recortarDesenho(c, folga = 36) {
  const k = 0.25;
  const w = Math.round(c.width * k);
  const h = Math.round(c.height * k);
  const m = tela(w, h);
  const ctx = m.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(c, 0, 0, w, h);
  const a = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (a[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return c;
  const X0 = Math.max(0, x0 / k - folga);
  const Y0 = Math.max(0, y0 / k - folga);
  const X1 = Math.min(c.width, (x1 + 1) / k + folga);
  const Y1 = Math.min(c.height, (y1 + 1) / k + folga);
  const out = tela(X1 - X0, Y1 - Y0);
  out.getContext("2d").drawImage(c, -X0, -Y0);
  return out;
}

// O brilho da foto embaixo do desenho, para a sombra automática: a média e a parte de pixels claros.
function brilhoEmbaixo(c, pos) {
  const k = 0.1;
  const W = Math.max(1, Math.round(pos.W * k));
  const H = Math.max(1, Math.round(pos.H * k));
  const fundo = tela(W, H);
  const fx = fundo.getContext("2d", { willReadFrequently: true });
  cobrirCom(fx, fotoImg, 0, 0, W, H);
  const fig = tela(W, H);
  const gx = fig.getContext("2d", { willReadFrequently: true });
  gx.drawImage(c, pos.x * k, pos.y * k, pos.w * k, pos.h * k);
  const a = fx.getImageData(0, 0, W, H).data;
  const b = gx.getImageData(0, 0, W, H).data;
  let soma = 0, claros = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (b[i + 3] < 30) continue;
    const l = (0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]) / 255;
    soma += l;
    if (l > 0.72) claros++;
    n++;
  }
  return n ? { media: soma / n, claros: claros / n } : { media: 0, claros: 0 };
}

// Com a foto de fundo, o degradê escuro embaixo já ajuda: a escolha automática desce um nível.
function nivelAutomatico(c, pos, comFoto) {
  if (!fotoImg) return "suave";
  const { media, claros } = brilhoEmbaixo(c, pos);
  const nivel = claros >= 0.3 ? "faixa" : media >= 0.5 || claros >= 0.12 ? "contorno" : "suave";
  if (!comFoto) return nivel;
  return nivel === "faixa" ? "contorno" : "suave";
}

// A figura pronta para sair: desenhada no nível de sombra certo, com a faixa, os créditos, o formato e
// a foto. Devolve o arquivo (PNG ou JPG) e o nível usado (para mostrar quando foi automático).
async function montar(f, dados) {
  const transparente = modo === "treino" || op.fundo === "transparente";
  const comFoto = modo === "treino" && !!fotoImg && op.fotoFundo;
  // os resumos já nascem no tamanho do story: nesse formato saem como são
  const F = modo === "periodo" && op.formato === "story" ? null : FORMATOS[op.formato];
  // Resumo com fundo café num formato de feed: o desenho sai sem fundo, recortado, e vai por cima do
  // café pintado no tamanho novo (sem emenda entre o fundo do resumo e o resto).
  const cafeNovo = modo === "periodo" && !transparente && !!F;
  const opDes = (nivel) => ({ ...op, transparente, sombra: transparente && nivel !== "nenhuma" ? nivel : false, ...(cafeNovo ? { fundo: "transparente" } : {}) });
  let nivel = transparente ? op.sombra : "nenhuma";
  let c = f.desenhar(dados, opDes(nivel === "auto" ? "suave" : nivel));
  if (nivel === "auto") {
    nivel = nivelAutomatico(c, posicao(c, F, comFoto), comFoto);
    if (nivel !== "suave") c = f.desenhar(dados, opDes(nivel));
  }
  if (nivel === "faixa") c = comFaixa(c);
  // nos resumos, os créditos vão por cima do pé (eles já ocupam o story inteiro)
  c = comCreditos(c, opDes(nivel === "faixa" ? "suave" : nivel), modo === "periodo");
  if (!F && !comFoto) return { blob: await pngDe(c), nivel, tipo: "png" };
  if (modo === "periodo") c = recortarDesenho(c);
  const pos = posicao(c, F, comFoto, modo === "periodo" ? 44 : 0);
  const out = tela(pos.W, pos.H);
  const ctx = out.getContext("2d");
  if (comFoto) {
    cobrirCom(ctx, fotoImg, 0, 0, pos.W, pos.H);
    // degradê escuro de cima da figura até o pé: os números ficam legíveis e a foto aparece em cima
    const g = ctx.createLinearGradient(0, Math.max(0, pos.y - pos.H * 0.22), 0, pos.H);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.45, "rgba(0,0,0,0.5)");
    g.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, pos.W, pos.H);
  } else if (cafeNovo) pintarFundoCafe(ctx, pos.W, pos.H);
  ctx.drawImage(c, pos.x, pos.y, pos.w, pos.h);
  return comFoto ? { blob: await jpgDe(out), nivel, tipo: "jpg" } : { blob: await pngDe(out), nivel, tipo: "png" };
}

// Desenha uma imagem por vez, cedendo a vez ao navegador entre elas: a janela abre na hora e vai
// enchendo. Cada imagem vira um arquivo guardado (o canvas é descartado), para não pesar no celular.
async function desenhar() {
  const minha = ++rodada;
  urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  const lista = prontas();
  const dados = modo === "treino" ? D : R;
  if (!lista.length) {
    galeria.innerHTML = `<p class="vazio">${esc(t("Nenhum treino deste esporte no período."))}</p>`;
    return;
  }
  // o vídeo da rota (rota-animada.js): só no treino com rota, onde o navegador grava vídeo
  if (modo === "treino" && D.a.rota && D.a.m >= 1000 && tipoDeVideo()) {
    const i = lista.findIndex((f) => f.id === "rotaplacar");
    lista.splice(i < 0 ? lista.length : i + 1, 0, VIDEO);
  }
  // com a foto de fundo na imagem, a prévia é a própria imagem; sem ela, a foto fica atrás, como prévia
  const fotoAtras = fotoUrl && modo === "treino" && !(fotoImg && op.fotoFundo);
  galeria.innerHTML = lista
    .map((f) => f === VIDEO ? cartaoDoVideo() : `<article class="fig-cartao" data-fig="${f.id}">
      <div class="fig-previa"${fotoAtras ? ` style="background-image:url(${fotoUrl})"` : ""}><span class="fig-carregando">${esc(t("Desenhando..."))}</span></div>
      <div class="fig-rodape"><h3>${esc(f.nome())}<span class="fig-nivel" hidden></span></h3><div class="fig-acoes">
        <button type="button" data-acao="baixar" disabled>${esc(t("Baixar"))}</button>
        <button type="button" data-acao="copiar" disabled>${esc(t("Copiar"))}</button>
        ${podeCompartilhar ? `<button type="button" data-acao="compartilhar" disabled>${esc(t("Compartilhar"))}</button>` : ""}
      </div></div>
    </article>`)
    .join("");
  for (const f of lista) {
    await new Promise((r) => setTimeout(r, 0));
    if (minha !== rodada) return;
    const cartao = $(`[data-fig="${f.id}"]`, galeria);
    if (f === VIDEO) {
      await capaDoVideo(cartao, minha);
      continue;
    }
    try {
      const { blob, nivel, tipo } = await montar(f, dados);
      if (minha !== rodada) return;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      cartao.blob = blob;
      cartao.tipo = tipo;
      $(".fig-previa", cartao).innerHTML = `<img src="${url}" alt="${esc(textoAlt(f))}">`;
      $(".fig-previa", cartao).classList.toggle("com-foto", tipo === "jpg");
      const aviso = $(".fig-nivel", cartao);
      if (op.sombra === "auto" && nivel !== "nenhuma" && (modo === "treino" || op.fundo === "transparente")) {
        aviso.textContent = t("sombra: {nivel}", { nivel: NOMES_NIVEIS()[nivel].toLocaleLowerCase() });
        aviso.hidden = false;
      }
      $$("[data-acao]", cartao).forEach((b) => (b.disabled = false));
    } catch (erro) {
      $(".fig-previa", cartao).innerHTML = `<p class="vazio">${esc(t("Não deu certo"))}</p>`;
      console.error(f.id, erro);
    }
  }
}

async function agir(ev) {
  const b = ev.target.closest("[data-acao]");
  if (b?.dataset.acao === "gravar") return gravarVideo(b.closest(".fig-cartao"), b);
  if (!b?.closest(".fig-cartao")?.blob) return;
  const cartao = b.closest(".fig-cartao");
  const ext = cartao.tipo || "png";
  const formato = op.formato === "original" ? "" : `-${op.formato}`;
  const nomeArq = modo === "treino" ? `oceanthief-${D.a.id}-${cartao.dataset.fig}${formato}.${ext}` : `oceanthief-${R.chave}-${R.esporte}-${cartao.dataset.fig}${formato}.${ext}`;
  contarEvento(`figura-${b.dataset.acao}`, `${modo === "treino" ? "treino" : "resumo"}/${cartao.dataset.fig}`);
  const avisar = (texto) => {
    const antes = b.textContent;
    b.textContent = texto;
    b.classList.add("feito");
    setTimeout(() => {
      b.textContent = antes;
      b.classList.remove("feito");
    }, 1800);
  };
  try {
    if (b.dataset.acao === "baixar") {
      const url = URL.createObjectURL(cartao.blob);
      Object.assign(document.createElement("a"), { href: url, download: nomeArq }).click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      avisar(t("Baixado"));
    } else if (b.dataset.acao === "copiar") {
      // a área de transferência só aceita PNG: o JPG com foto é convertido na hora
      await navigator.clipboard.write([new ClipboardItem({ "image/png": cartao.tipo === "jpg" ? comoPng(cartao.blob) : cartao.blob })]);
      avisar(t("Copiado"));
    } else {
      await navigator.share({ files: [new File([cartao.blob], nomeArq, { type: TIPOS_ARQUIVO[ext] || "image/png" })] });
    }
  } catch (erro) {
    if (erro?.name !== "AbortError") avisar(t("Não dá neste navegador"));
  }
}

const TIPOS_ARQUIVO = { jpg: "image/jpeg", png: "image/png", mp4: "video/mp4", webm: "video/webm" };

// ------------------------------------------------------------------ o vídeo da rota
// Um cartão a mais na galeria do treino: mostra o último quadro e só grava quando a pessoa pede (a
// gravação leva o tempo do vídeo). Depois, o vídeo toca no cartão e pode ser baixado ou compartilhado.
const VIDEO = { id: "rotaanimada", nome: () => t("Rota animada"), video: true };

function cartaoDoVideo() {
  return `<article class="fig-cartao fig-video" data-fig="${VIDEO.id}">
      <div class="fig-previa com-foto"><span class="fig-carregando">${esc(t("Desenhando..."))}</span></div>
      <div class="fig-rodape"><h3>${esc(VIDEO.nome())}<span class="fig-nivel">${esc(t("vídeo de {n} s", { n: DURACAO }))}</span></h3><div class="fig-acoes">
        <button type="button" data-acao="gravar" disabled title="${esc(t("A gravação leva {n} segundos. Deixe esta aba aberta até terminar.", { n: DURACAO }))}">${esc(t("Gravar o vídeo"))}</button>
        <button type="button" data-acao="baixar" hidden>${esc(t("Baixar"))}</button>
        ${podeCompartilhar ? `<button type="button" data-acao="compartilhar" hidden>${esc(t("Compartilhar"))}</button>` : ""}
      </div></div>
    </article>`;
}

// no formato escolhido (o "Original" vira story), com a foto de fundo se ela estiver valendo
function opcoesDoVideo() {
  return {
    forma: FORMATOS[op.formato] || FORMATOS.story,
    foto: fotoImg && op.fotoFundo ? fotoImg : null,
    garmin: relogioGarmin(),
    site: op.assinatura ? enderecoDoSite() : "",
  };
}

async function capaDoVideo(cartao, minha) {
  try {
    const blob = await capaDaRotaAnimada(D, op, opcoesDoVideo());
    if (minha !== rodada) return;
    const url = URL.createObjectURL(blob);
    urls.push(url);
    $(".fig-previa", cartao).innerHTML = `<img src="${url}" alt="${esc(t("Último quadro do vídeo da rota de {treino}", { treino: limparNome(D.a.n) }))}">`;
    $('[data-acao="gravar"]', cartao).disabled = false;
  } catch (erro) {
    $(".fig-previa", cartao).innerHTML = `<p class="vazio">${esc(t("Não deu certo"))}</p>`;
    console.error(VIDEO.id, erro);
  }
}

async function gravarVideo(cartao, b) {
  if (!cartao || b.disabled) return;
  const minha = rodada;
  const rotulo = b.textContent;
  b.disabled = true;
  contarEvento("figura-gravar", `treino/${VIDEO.id}`);
  try {
    const { blob, tipo } = await gravarRotaAnimada(D, op, {
      ...opcoesDoVideo(),
      aoAndar: (u) => (b.textContent = t("Gravando... {p}%", { p: Math.round(u * 100) })),
    });
    if (minha !== rodada) return; // as opções mudaram no meio: o cartão já é outro
    const url = URL.createObjectURL(blob);
    urls.push(url);
    cartao.blob = blob;
    cartao.tipo = tipo;
    $(".fig-previa", cartao).innerHTML = `<video src="${url}" autoplay muted loop playsinline aria-label="${esc(t("Vídeo da rota de {treino}", { treino: limparNome(D.a.n) }))}"></video>`;
    b.hidden = true;
    $$('[data-acao="baixar"], [data-acao="compartilhar"]', cartao).forEach((x) => (x.hidden = false));
  } catch (erro) {
    console.error(VIDEO.id, erro);
    b.textContent = t("Não deu certo");
    setTimeout(() => {
      b.textContent = rotulo;
      b.disabled = false;
    }, 2200);
  }
}

async function comoPng(blob) {
  const img = await createImageBitmap(blob);
  const c = tela(img.width, img.height);
  c.getContext("2d").drawImage(img, 0, 0);
  return pngDe(c);
}

// `T`: o treino (já com .data); `S`, `P`: site.json e perfil.json; `atividades`: a lista do site, preparada
export async function abrirCompartilhar({ T, S, P: perfil, atividades }) {
  if (!dialogo) criar();
  modo = "treino";
  contarEvento("abrir-compartilhar", "treino");
  montarOpcoes();
  dialogo.showModal();
  if (!D) {
    galeria.innerHTML = `<p class="vazio">${esc(t("Desenhando..."))}</p>`;
    const corridas = atividades.filter((a) => a.grupo === "corrida");
    const [evolucao, , mesma] = await Promise.all([buscarJSON("data/evolucao.json", true), carregarFonte(), mesmoPercurso(T, corridas)]);
    const ant = edicaoAnterior(T, T.data, corridas);
    const arqAnt = ant ? await buscarJSON(`data/atividades/${ant.id}.json`, true) : null;
    D = dadosDoTreino({ T, S, P: perfil, atividades, evolucao, anterior: ant ? { ...ant, cad: arqAnt?.cad } : null });
    D.mesma = mesma;
  }
  desenhar();
}

// A última vez no mesmo percurso, com as parciais dela (para a figura "Mesmo percurso"); null quando não há.
async function mesmoPercurso(T, corridas) {
  if (T.grupo !== "corrida" || !T.rota) return null;
  try {
    const rotas = new Map((await buscarJSON("data/rotas.json", true)) || []);
    const m = mesmaRota(T, corridas, rotas);
    if (!m) return null;
    const arq = await buscarJSON(`data/atividades/${m.anterior.id}.json`, true);
    return { ...m, parciais: arq?.parciais || [] };
  } catch {
    return null;
  }
}

// Os resumos do mês e do ano. `ano` e `mes` (0 a 11, ou null para o ano todo) são o período que
// abre escolhido; `rotas`: Map do id do treino para a rota (data/rotas.json).
export async function abrirResumo({ S, P: perfil, atividades, rotas, ano, mes = null }) {
  if (!dialogo) criar();
  modo = "periodo";
  contarEvento("abrir-compartilhar", "resumo");
  P = { S, P: perfil, atividades, rotas, ano, mes };
  if (!op.esporte || !(op.esporte in GRUPOS || op.esporte === "tudo")) op.esporte = perfil?.esporte_principal || "corrida";
  montarOpcoes();
  dialogo.showModal();
  galeria.innerHTML = `<p class="vazio">${esc(t("Desenhando..."))}</p>`;
  const foto = perfil?.fotos?.[0];
  await Promise.all([
    carregarFonte(),
    fotoRetrato ? null : carregarImagem(foto?.grande || foto?.arquivo).then((img) => (fotoRetrato = img), () => null),
  ]);
  calcular();
  desenhar();
}
