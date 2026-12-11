// Página Saúde: suplementos, peso, sono, FC de repouso e exames, fechados por senha.
//
// O site e o repositório são públicos, então a senha não pode ser só uma tela na frente: os dados ficam
// cifrados em data/saude.json (AES-GCM, chave tirada da senha com PBKDF2-SHA256) e só viram texto aqui,
// no navegador, com a senha certa. Quem cifra é scripts/cifrar_saude.mjs, com a senha do .env.
// "Lembrar neste aparelho" guarda a chave (nunca a senha) no IndexedDB, num formato que não sai do navegador.
import {
  $, aoRedimensionar, buscarJSON, carregarTudo, dataLocal, esc, iniciarDicas, MESES_CURTOS, montarRodape, montarTopo,
  nomeSite, nomeTopo, num, num1, t, tr, dataLonga,
} from "./comum.js";

let S, P, PL, PACOTE, D;

async function iniciar() {
  try {
    ({ site: S, perfil: P, plano: PL } = await carregarTudo());
  } catch (erro) {
    $("#saude").innerHTML = `<p class="vazio">${esc(erro.message)}</p>`;
    return;
  }
  document.title = t("Saúde: {nome}", { nome: nomeSite(S, P) });
  montarTopo({ nome: nomeTopo(S, P), pagina: "saude", plano: PL?.semanas?.length > 0, saude: !!P.saude, final: !!P.final_hundred });
  montarRodape(S, P);
  iniciarDicas();

  PACOTE = await buscarJSON("data/saude.json", true);
  if (!PACOTE?.dados) {
    $("#saude").innerHTML = `<header class="pagina-cabeca"><h1>${t("Saúde")}</h1></header><p class="vazio">${t("Esta página ainda está sendo preparada.")}</p>`;
    return;
  }
  if (!window.crypto?.subtle) {
    $("#saude").innerHTML = `<header class="pagina-cabeca"><h1>${t("Saúde")}</h1></header><p class="vazio">${t("Este navegador não consegue abrir dados cifrados. Tente outro navegador atualizado.")}</p>`;
    return;
  }
  const guardada = await lerChave();
  if (guardada) {
    const dados = await abrir(guardada).catch(() => null);
    if (dados) return mostrar(dados);
    await esquecerChave();
  }
  pedirSenha();
}

// ------------------------------------------------------------------ cifra
const deBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// espaços no começo e no fim não contam (o celular às vezes põe um depois da palavra), como no script que cifra
async function chaveDaSenha(senha) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha.trim().normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: deBase64(PACOTE.sal), iterations: PACOTE.iteracoes },
    base,
    { name: "AES-GCM", length: 256 },
    false, // a chave não pode ser exportada: nem o próprio site consegue tirá-la do navegador
    ["decrypt"],
  );
}

async function abrir(chave) {
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deBase64(PACOTE.iv) }, chave, deBase64(PACOTE.dados));
  return JSON.parse(new TextDecoder().decode(claro));
}

// a chave lembrada fica no IndexedDB deste navegador; "Sair" apaga
const BANCO = "strava-site-saude";
function banco() {
  return new Promise((ok, falhou) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore("chaves");
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => falhou(pedido.error);
  });
}
async function noBanco(modo, fazer) {
  const db = await banco();
  return new Promise((ok, falhou) => {
    const tx = db.transaction("chaves", modo);
    const pedido = fazer(tx.objectStore("chaves"));
    tx.oncomplete = () => ok(pedido?.result);
    tx.onerror = () => falhou(tx.error);
  });
}
const lerChave = () => noBanco("readonly", (s) => s.get("atual")).catch(() => null);
const guardarChave = (chave) => noBanco("readwrite", (s) => s.put(chave, "atual")).catch(() => {});
const esquecerChave = () => noBanco("readwrite", (s) => s.delete("atual")).catch(() => {});

// ------------------------------------------------------------------ senha
const ICONE_CADEADO = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="15.5" r="1.4" fill="currentColor"/></svg>`;

function pedirSenha() {
  $("#saude").innerHTML = `
    <section class="saude-tranca" aria-labelledby="titulo-saude">
      <span class="saude-icone">${ICONE_CADEADO}</span>
      <h1 id="titulo-saude">${t("Saúde")}</h1>
      <p>${t("Esta página é fechada. Os dados ficam cifrados e só abrem com a senha.")}</p>
      <form class="saude-form" id="form-senha" novalidate>
        <label for="senha">${t("Senha")}</label>
        <div class="saude-campo">
          <input id="senha" name="senha" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required>
          <button type="button" class="saude-ver" aria-pressed="false">${t("Mostrar")}</button>
        </div>
        <label class="saude-lembrar"><input type="checkbox" id="lembrar"> ${t("Lembrar neste aparelho")}</label>
        <button type="submit" class="saude-abrir">${t("Abrir")}</button>
        <p class="saude-erro" role="alert" hidden></p>
      </form>
    </section>`;
  const form = $("#form-senha");
  const campo = $("#senha");
  const ver = $(".saude-ver");
  const botao = $(".saude-abrir");
  const erro = $(".saude-erro");
  ver.onclick = () => {
    const mostrar = campo.type === "password";
    campo.type = mostrar ? "text" : "password";
    ver.setAttribute("aria-pressed", String(mostrar));
    ver.textContent = mostrar ? t("Esconder") : t("Mostrar");
    campo.focus();
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!campo.value.trim()) {
      erro.textContent = t("Digite a senha.");
      erro.hidden = false;
      campo.focus();
      return;
    }
    botao.disabled = true;
    botao.textContent = t("Abrindo...");
    erro.hidden = true;
    try {
      const chave = await chaveDaSenha(campo.value);
      const dados = await abrir(chave);
      if ($("#lembrar").checked) await guardarChave(chave);
      mostrar(dados);
    } catch {
      botao.disabled = false;
      botao.textContent = t("Abrir");
      erro.textContent = t("Senha errada. Confira e tente de novo.");
      erro.hidden = false;
      campo.select();
    }
  };
  campo.focus();
}

// ------------------------------------------------------------------ página
const data = (texto) => dataLocal(String(texto).length <= 7 ? `${texto}-01` : String(texto));
const ordenar = (lista, campo) =>
  (Array.isArray(lista) ? lista : [])
    .filter((x) => x?.data && Number.isFinite(Number(x[campo])))
    .map((x) => ({ ...x, d: data(x.data), y: Number(x[campo]) }))
    .sort((a, b) => a.d - b.d);
const mesAno = (d) => `${MESES_CURTOS[d.getMonth()]} ${d.getFullYear()}`;
const kg = (v) => `${num1(v)} kg`;
const horas = (h) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
const media = (lista) => lista.reduce((s, x) => s + x.y, 0) / lista.length;

// a média dos registros dos últimos "dias" dias, contados a partir do último registro
function mediaRecente(lista, dias) {
  if (!lista.length) return null;
  const fim = lista.at(-1).d;
  const ini = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() - dias + 1);
  const janela = lista.filter((x) => x.d >= ini);
  return { valor: media(janela), n: janela.length };
}

// o registro mais perto de "dias" dias antes do último (para "−1,2 kg em 90 dias")
function antes(lista, dias) {
  if (lista.length < 2) return null;
  const fim = lista.at(-1).d;
  const alvo = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() - dias);
  const anteriores = lista.slice(0, -1).filter((x) => x.d <= alvo);
  return anteriores.at(-1) || null;
}

function mostrar(dados) {
  D = dados || {};
  const sup = Array.isArray(D.suplementos) ? D.suplementos.filter((s) => s?.nome) : [];
  const peso = ordenar(D.peso, "kg");
  const sono = ordenar(D.sono, "horas");
  const fc = ordenar(D.fc_repouso, "bpm");
  const exames = (Array.isArray(D.exames) ? D.exames : []).filter((e) => e?.nome && e?.data);

  const faixa = [];
  if (peso.length) {
    const a = antes(peso, 90);
    const dif = a ? peso.at(-1).y - a.y : null;
    faixa.push([t("Peso"), kg(peso.at(-1).y), dif != null && Math.abs(dif) >= 0.05 ? t("{v} desde {mes}", { v: `${dif > 0 ? "+" : "−"}${kg(Math.abs(dif))}`, mes: mesAno(a.d) }) : ""]);
  }
  if (fc.length) {
    const m = mediaRecente(fc, 7);
    faixa.push([t("FC de repouso"), `${num(m.valor)} bpm`, m.n > 1 ? t("média dos últimos 7 dias") : ""]);
  }
  if (sono.length) {
    const m = mediaRecente(sono, 7);
    faixa.push([t("Sono"), horas(m.valor), m.n > 1 ? t("média das últimas 7 noites") : ""]);
  }
  // só com os suplementos, a faixa repetiria a seção logo abaixo: ela aparece quando houver alguma medida
  if (sup.length && faixa.length) faixa.push([t("Suplementos"), num(sup.length), ""]);

  const secoes = [];
  if (sup.length) secoes.push(secao("suplementos", t("Suplementos"), `<ul class="suplementos">${sup.map(cartaoSuplemento).join("")}</ul>`));
  if (peso.length) secoes.push(secao("peso", t("Peso"), cartaoSerie("g-peso", peso.length > 1 ? "" : t("Só um registro até agora."))));
  if (sono.length) secoes.push(secao("sono", t("Sono"), cartaoSerie("g-sono", t("Horas dormidas por noite. A linha tracejada é a média do período."))));
  if (fc.length) secoes.push(secao("fc", t("FC de repouso"), cartaoSerie("g-fc", t("Batimentos por minuto em repouso, medidos pelo relógio. Cair com o tempo costuma ser sinal de fôlego melhor."))));
  if (exames.length) secoes.push(secao("exames", t("Exames"), blocoExames(exames)));

  $("#saude").innerHTML = `
    <header class="pagina-cabeca saude-cabeca">
      <h1>${t("Saúde")}</h1>
      <div class="saude-acoes">
        ${D.atualizado ? `<p>${esc(t("Atualizado em {data}", { data: dataLonga(data(D.atualizado)) }))}</p>` : ""}
        <button type="button" class="mais saude-sair">${ICONE_CADEADO}${t("Fechar")}</button>
      </div>
    </header>
    ${faixa.length ? `<dl class="faixa-numeros faixa-pagina">${faixa
      .map(([dt, dd, extra]) => `<div class="num-capa">${extra ? `<dd class="variacao">${esc(extra)}</dd>` : ""}<dt class="rotulo">${esc(dt)}</dt><dd class="valor">${esc(dd)}</dd></div>`)
      .join("")}</dl>` : ""}
    ${secoes.join("") || `<p class="vazio">${t("Ainda não há nada aqui.")}</p>`}`;

  $(".saude-sair").onclick = async () => {
    await esquecerChave();
    D = null;
    pedirSenha();
  };
  desenharGraficos();
  if (!redesenhoLigado) aoRedimensionar(() => D && desenharGraficos());
  redesenhoLigado = true;
}
let redesenhoLigado = false;

const secao = (id, titulo, corpo) => `<section class="secao secao-pagina" id="${id}"><div class="secao-cabeca"><h2>${esc(titulo)}</h2></div>${corpo}</section>`;
const cartaoSerie = (id, nota) => `<div class="cartao-grafico">${nota ? `<p class="nota">${esc(nota)}</p>` : ""}<div class="grafico" id="${id}"></div></div>`;

function cartaoSuplemento(s) {
  const linhas = [
    [t("Quando"), tr(s.quando)],
    [t("Para quê"), tr(s.para)],
    [t("Desde"), s.desde ? (String(s.desde).length <= 7 ? mesAno(data(s.desde)) : dataLonga(data(s.desde))) : ""],
  ].filter(([, v]) => v);
  return `<li>
    <h3>${esc(tr(s.nome))}</h3>
    ${s.dose ? `<p class="dose">${esc(tr(s.dose))}</p>` : ""}
    ${linhas.length ? `<dl>${linhas.map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}</dd></div>`).join("")}</dl>` : ""}
    ${s.obs ? `<p class="obs">${esc(tr(s.obs))}</p>` : ""}
  </li>`;
}

// ------------------------------------------------------------------ exames
function situacao(e) {
  const v = Number(e.valor);
  const min = e.min != null ? Number(e.min) : null;
  const max = e.max != null ? Number(e.max) : null;
  if (!Number.isFinite(v) || (min == null && max == null)) return null;
  if (min != null && v < min) return { classe: "abaixo", simbolo: "↓", texto: t("Abaixo da referência") };
  if (max != null && v > max) return { classe: "acima", simbolo: "↑", texto: t("Acima da referência") };
  return { classe: "dentro", simbolo: "✓", texto: t("Dentro da referência") };
}

// uma régua com a faixa de referência e o valor; a escala vai um pouco além da faixa dos dois lados
function regua(e) {
  const v = Number(e.valor);
  const min = e.min != null ? Number(e.min) : null;
  const max = e.max != null ? Number(e.max) : null;
  if (!Number.isFinite(v) || min == null || max == null || max <= min) return "";
  const folga = (max - min) * 0.5;
  const lo = Math.min(min - folga, v);
  const hi = Math.max(max + folga, v);
  const pos = (x) => (((x - lo) / (hi - lo)) * 100).toFixed(1);
  return `<span class="regua" aria-hidden="true"><i class="faixa" style="left:${pos(min)}%;right:${(100 - pos(max)).toFixed(1)}%"></i><i class="valor" style="left:${pos(v)}%"></i></span>`;
}

function referencia(e) {
  if (e.ref) return tr(e.ref);
  if (e.min != null && e.max != null) return `${num(e.min, casas(e.min))}–${num(e.max, casas(e.max))}`;
  if (e.min != null) return t("acima de {v}", { v: num(e.min, casas(e.min)) });
  if (e.max != null) return t("abaixo de {v}", { v: num(e.max, casas(e.max)) });
  return "–";
}
const casas = (v) => (Number.isInteger(Number(v)) ? 0 : String(v).split(".")[1]?.length > 1 ? 2 : 1);

function blocoExames(exames) {
  const porData = new Map();
  for (const e of exames) {
    const k = String(e.data);
    if (!porData.has(k)) porData.set(k, []);
    porData.get(k).push(e);
  }
  const datas = [...porData.keys()].sort().reverse();
  return datas
    .map((k) => {
      const lista = porData.get(k);
      return `<div class="exames-data">
        <h3 class="bloco-titulo">${esc(dataLonga(data(k)))}${lista[0].lab ? ` <small>${esc(tr(lista[0].lab))}</small>` : ""}</h3>
        <div class="tabela-rolagem"><table class="resultados exames">
          <thead><tr><th>${t("Exame")}</th><th class="num">${t("Resultado")}</th><th class="num">${t("Referência")}</th><th>${t("Situação")}</th></tr></thead>
          <tbody>${lista
            .map((e) => {
              const s = situacao(e);
              const v = Number(e.valor);
              const valor = Number.isFinite(v) ? num(v, casas(e.valor)) : esc(tr(e.valor) ?? "–");
              return `<tr>
                <td><b>${esc(tr(e.nome))}</b>${e.obs ? `<div class="secundario">${esc(tr(e.obs))}</div>` : ""}</td>
                <td class="num"><span class="tempo">${valor}</span>${e.unidade ? ` <small>${esc(e.unidade)}</small>` : ""}</td>
                <td class="num" data-rotulo="${esc(t("Referência"))}">${esc(referencia(e))}${regua(e)}</td>
                <td>${s ? `<span class="situacao ${s.classe}"><b aria-hidden="true">${s.simbolo}</b>${esc(s.texto)}</span>` : "–"}</td>
              </tr>`;
            })
            .join("")}</tbody></table></div>
      </div>`;
    })
    .join("");
}

// ------------------------------------------------------------------ gráficos
function desenharGraficos() {
  if (!D) return;
  const peso = ordenar(D.peso, "kg");
  const sono = ordenar(D.sono, "horas");
  const fc = ordenar(D.fc_repouso, "bpm");
  if (peso.length > 1) serie($("#g-peso"), peso, { titulo: t("Peso"), fmt: kg, eixo: (v) => num1(v), minimo: 2, passos: [0.5, 1, 2, 5] });
  else if (peso.length) $("#g-peso").innerHTML = `<p class="saude-unico">${esc(kg(peso[0].y))}, ${esc(dataLonga(peso[0].d))}</p>`;
  if (sono.length) serie($("#g-sono"), sono.slice(-90), { titulo: t("Sono"), fmt: horas, eixo: (v) => `${num(v)} h`, minimo: 3, passos: [1, 2], barras: true, comMedia: true, zero: true });
  if (fc.length > 1) serie($("#g-fc"), fc, { titulo: t("FC de repouso"), fmt: (v) => `${num(v)} bpm`, eixo: (v) => num(v), minimo: 8, passos: [2, 5, 10] });
  else if (fc.length) $("#g-fc").innerHTML = `<p class="saude-unico">${esc(`${num(fc[0].y)} bpm`)}, ${esc(dataLonga(fc[0].d))}</p>`;
}

// Uma série no tempo: linha (peso, FC) ou barras (uma por noite de sono). Passar o dedo ou o mouse
// mostra o valor de cada registro.
function serie(el, pontos, { titulo, fmt, eixo, minimo, passos, barras = false, comMedia = false, zero = false }) {
  if (!el || !pontos.length) return;
  const largura = Math.max(280, el.clientWidth || 600);
  const altura = largura < 600 ? 190 : 220;
  const m = { t: 12, r: 12, b: 26, l: 46 };
  const w = largura - m.l - m.r;
  const h = altura - m.t - m.b;
  const t0 = pontos[0].d.getTime();
  const t1 = pontos.at(-1).d.getTime();
  const meioDia = 864e5 / 2;
  const x0 = t0 - (barras ? meioDia : meioDia * 2);
  const x1 = Math.max(t1 + (barras ? meioDia : meioDia * 2), x0 + 864e5);
  const x = (d) => m.l + ((d.getTime() - x0) / (x1 - x0)) * w;
  const ys = pontos.map((p) => p.y);
  let lo = zero ? 0 : Math.min(...ys);
  let hi = Math.max(...ys);
  const falta = minimo - (hi - lo);
  if (falta > 0) {
    if (zero) hi += falta;
    else {
      lo -= falta / 2;
      hi += falta / 2;
    }
  }
  const folga = (hi - lo) * 0.08;
  if (!zero) lo -= folga;
  hi += folga;
  const y = (v) => m.t + ((hi - v) / (hi - lo)) * h;

  let corpo = "";
  const marcas = (p) => Math.floor(hi / p) - Math.ceil(lo / p) + 1;
  const passo = [...passos].reverse().find((p) => marcas(p) >= 2 && marcas(p) <= 5) || passos.at(-1);
  for (let v = Math.ceil(lo / passo) * passo; v <= hi + 1e-9; v += passo) {
    corpo += `<line class="grade" x1="${m.l}" x2="${largura - m.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`;
    corpo += `<text x="${m.l - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(eixo(v))}</text>`;
  }
  // os meses embaixo, sem encavalar
  const meses = [];
  for (let d = new Date(pontos[0].d.getFullYear(), pontos[0].d.getMonth() + (pontos[0].d.getDate() > 1 ? 1 : 0), 1); d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) meses.push(new Date(d));
  const cada = Math.max(1, Math.ceil(meses.length / Math.max(2, Math.floor(w / 64))));
  meses.forEach((d, i) => {
    if (i % cada) return;
    const px = x(d);
    if (px < m.l + 10 || px > largura - m.r - 10) return;
    corpo += `<text x="${px.toFixed(1)}" y="${altura - 6}" text-anchor="middle">${d.getMonth() === 0 ? d.getFullYear() : MESES_CURTOS[d.getMonth()]}</text>`;
  });
  corpo += `<line class="eixo" x1="${m.l}" x2="${largura - m.r}" y1="${m.t + h}" y2="${m.t + h}"/>`;

  // no sono, a nota que a Garmin deu para a noite (vem da exportação, campo "nota")
  const dica = (p) => `${dataLonga(p.d)}\n${fmt(p.y)}${Number.isFinite(Number(p.nota)) && p.nota !== "" ? `\n${t("Nota do sono: {n}", { n: num(Number(p.nota)) })}` : ""}`;
  if (barras) {
    const dia = (w / ((x1 - x0) / 864e5));
    const bw = Math.max(1.5, Math.min(14, dia * 0.7));
    for (const p of pontos) {
      const px = x(p.d);
      const topo = y(p.y);
      corpo += `<rect class="barra-saude" x="${(px - bw / 2).toFixed(1)}" y="${topo.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, m.t + h - topo).toFixed(1)}" rx="${Math.min(2, bw / 2).toFixed(1)}"/>`;
      corpo += `<rect class="alvo-toque" x="${(px - Math.max(bw, dia) / 2).toFixed(1)}" y="${m.t}" width="${Math.max(bw, dia).toFixed(1)}" height="${h}" data-dica="${esc(dica(p))}"/>`;
    }
  } else {
    // mais de uma semana sem registro (o relógio fora do pulso) quebra a linha: nada de ligar os dois lados
    // com uma reta, como se houvesse medida no meio
    const LACUNA = 7 * 864e5;
    const comeca = (i) => i === 0 || pontos[i].d - pontos[i - 1].d > LACUNA;
    corpo += `<path class="linha-mes" d="${pontos.map((p, i) => `${comeca(i) ? "M" : "L"}${x(p.d).toFixed(1)} ${y(p.y).toFixed(1)}`).join("")}"/>`;
    const pequenos = pontos.length > 60;
    pontos.forEach((p, i) => {
      const cx = x(p.d).toFixed(1);
      const cy = y(p.y).toFixed(1);
      // um registro sozinho entre duas lacunas não vira linha: ganha um ponto para aparecer
      const sozinho = comeca(i) && (i === pontos.length - 1 || comeca(i + 1));
      corpo += `${pequenos && !sozinho ? "" : `<circle class="pt-mes" cx="${cx}" cy="${cy}" r="${pequenos ? 2.5 : 3.5}"/>`}<circle class="alvo-toque" cx="${cx}" cy="${cy}" r="12" data-dica="${esc(dica(p))}"/>`;
    });
  }
  if (comMedia && pontos.length > 1) {
    const yv = y(media(pontos)).toFixed(1);
    corpo += `<line class="media-saude" x1="${m.l}" x2="${largura - m.r}" y1="${yv}" y2="${yv}"/>`;
  }
  const resumo = pontos.length > 1 ? t("{titulo}: de {a} a {b}, {n} registros", { titulo, a: dataLonga(pontos[0].d), b: dataLonga(pontos.at(-1).d), n: num(pontos.length) }) : titulo;
  el.innerHTML = `<svg width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" role="img" aria-label="${esc(resumo)}">${corpo}</svg>`;
}

iniciar();
