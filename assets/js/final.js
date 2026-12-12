// The Final Hundred: 100 km de corrida em 7 dias (de segunda a domingo), o desafio de fim de ano da DOPA.
// Os dados do desafio ficam em "final_hundred" no perfil.json; os km vêm sozinhos do Strava.
//
// Para ver a página em outros momentos (só no navegador, nada muda no site):
//   ?agora=2026-12-17T15:00   finge que agora é esse momento
//   ?semana=2026-10-26        usa outra semana (uma segunda-feira) no lugar da do desafio, com treinos de verdade
import {
  $, carregarTudo, chaveDia, contagemRegressiva, dataCurta, DIAS_CURTOS, DIAS_LONGOS, esc, hora, iniciarDicas, inicioSemana,
  linkTreino, montarRodape, montarTopo, nomeSite, nomeTopo, num, num1, plural, t,
} from "./comum.js";

// valem corridas de rua, trilha, pista e esteira (com relógio); caminhadas e atividades inseridas à mão, não
const VALEM = new Set(["Run", "TrailRun", "VirtualRun"]);
const FUSO = "-03:00";

const km = (m) => num1(m / 1000);
const kmTexto = (m) => `${km(m)} km`;

function somarDias(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function ritmoKm(metros, segundos) {
  if (!metros || !segundos) return "–";
  const s = Math.round(segundos / (metros / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} /km`;
}

function tempoTexto(s) {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

// Tudo o que a página e o cartão da abertura precisam saber, calculado de uma vez.
export function estadoDesafio(cfg, atividades, agoraReal = new Date()) {
  const q = new URLSearchParams(location.search);
  let inicioTxt = cfg.inicio;
  let fimTxt = cfg.fim;
  const semanaTeste = q.get("semana");
  if (/^\d{4}-\d{2}-\d{2}$/.test(semanaTeste || "")) {
    inicioTxt = semanaTeste;
    fimTxt = chaveDia(somarDias(new Date(`${semanaTeste}T12:00`), 6));
  }
  const inicio = new Date(`${inicioTxt}T00:00:00${FUSO}`);
  const fim = new Date(`${fimTxt}T23:59:59${FUSO}`);
  const agoraParam = q.get("agora") ? new Date(q.get("agora")) : null;
  const agora = agoraParam && !isNaN(agoraParam) ? agoraParam : semanaTeste ? new Date(`${fimTxt}T22:00`) : agoraReal;
  const meta = (cfg.meta_km || 100) * 1000;
  const plano = (cfg.plano_km || []).map((x) => (Number(x) || 0) * 1000);

  const vale = (a) => VALEM.has(a.t) && !a.ma && a.m > 0;
  const corridas = atividades.filter((a) => vale(a) && a.dia >= inicioTxt && a.dia <= fimTxt && a.data <= agora).sort((x, y) => x.data - y.data);

  const dias = Array.from({ length: 7 }, (_, i) => {
    const data = somarDias(new Date(`${inicioTxt}T12:00`), i);
    const chave = chaveDia(data);
    const doDia = corridas.filter((a) => a.dia === chave);
    return { i, data, chave, plano: plano[i] || 0, m: doDia.reduce((s, a) => s + a.m, 0), corridas: doDia };
  });

  const total = corridas.reduce((s, a) => s + a.m, 0);
  const segundos = corridas.reduce((s, a) => s + (a.s || 0), 0);
  const fase = agora < inicio ? "antes" : agora <= fim ? "durante" : "depois";
  const hoje = chaveDia(agora);
  const hojeIdx = fase === "durante" ? Math.max(0, dias.findIndex((d) => d.chave === hoje)) : fase === "depois" ? 7 : -1;

  // a maior semana (de segunda a domingo) antes do desafio: a régua do "nunca fiz isso"
  const porSemana = new Map();
  for (const a of atividades) {
    if (!vale(a) || a.dia >= inicioTxt) continue;
    const k = chaveDia(inicioSemana(a.data));
    porSemana.set(k, (porSemana.get(k) || 0) + a.m);
  }
  let recorde = null;
  for (const [k, m] of porSemana) if (!recorde || m > recorde.m) recorde = { m, inicio: new Date(`${k}T12:00`) };
  const maiorCorrida = atividades.filter((a) => vale(a) && a.dia < inicioTxt).reduce((x, a) => (a.m > (x?.m || 0) ? a : x), null);

  // os marcos, cada um com a corrida que passou dele
  const alvos = [
    { m: meta * 0.25, rotulo: t("Primeiro quarto") },
    { m: meta * 0.5, rotulo: t("Metade do caminho") },
    { m: meta * 0.75, rotulo: t("Três quartos") },
    { m: meta, rotulo: t("Os 100 km"), final: true },
  ];
  if (recorde && recorde.m > meta * 0.3 && recorde.m < meta * 0.97) alvos.push({ m: recorde.m, rotulo: t("Passar a maior semana da vida"), recorde: true });
  alvos.sort((x, y) => x.m - y.m);
  let soma = 0;
  const cruzou = new Map();
  for (const a of corridas) {
    const antes = soma;
    soma += a.m;
    for (const alvo of alvos) if (antes < alvo.m && soma >= alvo.m) cruzou.set(alvo, a);
  }
  const marcos = alvos.map((alvo) => ({ ...alvo, corrida: cruzou.get(alvo) || null }));

  // sem plano por dia, a régua é o ritmo que fecha os 100: um sétimo por dia
  const semPlano = !plano.some((x) => x > 0);
  const ateHoje = (n) => (semPlano ? (meta * n) / 7 : plano.slice(0, n).reduce((s, x) => s + x, 0));
  const planoAteHoje = fase === "durante" ? ateHoje(hojeIdx + 1) : fase === "depois" ? meta : 0;
  const diasRestantes = fase === "durante" ? 7 - hojeIdx : 0;
  const falta = Math.max(0, meta - total);

  return {
    cfg, inicio, fim, agora, fase, meta, total, segundos, corridas, dias, hojeIdx, recorde, maiorCorrida, marcos,
    planoAteHoje, semPlano, diasRestantes, falta, concluido: total >= meta, chegada: cruzou.get(alvos.find((a) => a.final)) || null,
    teste: !!(semanaTeste || agoraParam),
  };
}

// o grito de guerra das contagens (fica em inglês em todas as línguas, como o "Earned. Never given.")
const GRITO = `<p class="fh-grito" lang="en">Good Luck Fucker</p>`;

// ----------------------------------------------------------- cartão da abertura (página principal)
// Do momento da inscrição até 3 dias depois do fim, o desafio toma o lugar da "Próxima prova".
export function cartaoCapa(cfg, atividades) {
  const E = estadoDesafio(cfg, atividades);
  if (E.agora > somarDias(E.fim, 3)) return null;
  const pct = Math.min(100, (E.total / E.meta) * 100);
  const barra = `<div class="fh-mini" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></div>`;
  let meio;
  if (E.fase === "antes") meio = `<div class="relogio" id="relogio-fh"></div>`;
  else if (E.concluido) meio = `<p class="fh-capa-valor">Earned.<small>${esc(kmTexto(E.total))}</small></p>${barra}`;
  else meio = `<p class="fh-capa-valor">${esc(km(E.total))}<small>${esc(t("de {n} km", { n: num(E.meta / 1000) }))}</small></p>${barra}`;
  // o grito de guerra, enquanto o desafio está pela frente
  const grito = E.fase === "antes" || (E.fase === "durante" && !E.concluido) ? GRITO : "";
  const rotulo =
    E.fase === "antes" ? t("Largada em") : E.fase === "durante" ? t("Dia {n} de 7", { n: E.hojeIdx + 1 }) : E.concluido ? t("Desafio cumprido") : t("Desafio encerrado");
  return {
    html: `<a class="contagem fh-contagem" href="final-hundred.html"><p>The Final Hundred · #${esc(cfg.numero || "")} · ${esc(rotulo)}</p><strong>${esc(t("100 km em 7 dias"))}</strong>${meio}${grito}<span class="ver">${t("Acompanhar o desafio")}</span></a>`,
    iniciar: () => E.fase === "antes" && contagemRegressiva($("#relogio-fh"), E.inicio),
  };
}

// ------------------------------------------------------------------ a página
let S, P, E;

if (document.getElementById("final-hundred")) iniciar();

async function iniciar() {
  try {
    ({ site: S, perfil: P } = await carregarTudo());
  } catch (erro) {
    $("#final-hundred").innerHTML = `<p class="vazio">${esc(erro.message)}</p>`;
    return;
  }
  document.title = `The Final Hundred #${P.final_hundred?.numero || ""}: ${nomeSite(S, P)}`;
  montarTopo({ nome: nomeTopo(S, P), pagina: "final", saude: !!P.saude, final: true });
  montarRodape(S, P);
  if (!P.final_hundred) {
    $("#final-hundred").innerHTML = `<p class="vazio">${t("Nenhum desafio cadastrado.")}</p>`;
    return;
  }
  desenhar();
  iniciarDicas();
  // de hora em hora a fase pode mudar (largada, novo dia, chegada): redesenha sem recarregar
  setInterval(desenhar, 60 * 60 * 1000);
}

function desenhar() {
  E = estadoDesafio(P.final_hundred, S.atividades);
  const cfg = E.cfg;
  $("#final-hundred").innerHTML = `
    ${E.teste ? `<p class="fh-aviso-teste">${t("Prévia: a página está mostrando outra data ou outra semana (endereço com ?agora= ou ?semana=).")}</p>` : ""}
    ${capa(cfg)}
    ${painel()}
    ${faixa()}
    ${E.fase !== "antes" || E.semPlano ? secaoDias() : secaoPlano()}
    ${secaoMarcos()}
    <div class="fh-duas">
      ${secaoRegras(cfg)}
      ${secaoCaminho()}
    </div>
    ${secaoPremios(cfg)}`;
  // numa prévia (?agora= ou ?semana=) o relógio de verdade não faz sentido
  if (E.fase === "antes" && !E.teste) contagemRegressiva($("#fh-relogio"), E.inicio);
  if (E.fase === "durante" && !E.teste) contagemRegressiva($("#fh-relogio"), E.fim);
  girarMoeda($(".fh-moeda"));
}

function capa(cfg) {
  const ini = E.inicio, fim = E.fim;
  const periodo = `${ini.getDate()}–${fim.getDate()}.${String(fim.getMonth() + 1).padStart(2, "0")}`;
  return `
    <header class="fh-capa">
      <div class="fh-capa-texto">
        <p class="fh-selo">The Final Hundred · ${fim.getFullYear()}</p>
        <h1>The Final <span class="cor">Hundred</span></h1>
        <p class="fh-lede">${esc(t("Cem quilômetros em sete dias. De segunda a domingo, a última semana inteira do ano vai ser a maior delas."))}</p>
        <p class="fh-mote" lang="en"><span>Earned.</span><span class="meio">Never given.</span></p>
      </div>
      <div class="fh-peito" role="img" aria-label="${esc(t("Número de peito {n}", { n: cfg.numero }))}">
        <i class="pino"></i><i class="pino"></i><i class="pino"></i><i class="pino"></i>
        <p class="fh-peito-topo">The Final Hundred</p>
        <strong>${esc(cfg.numero)}</strong>
        <p class="fh-peito-pe"><span>${esc(periodo)}</span><span>100 km</span></p>
      </div>
    </header>`;
}

function estrada() {
  const pct = (m) => Math.min(100, (m / E.meta) * 100).toFixed(2);
  const marcas = Array.from({ length: 11 }, (_, i) => `<span class="fh-marca${i % 5 === 0 ? " forte" : ""}" style="left:${i * 10}%"><b>${i * 10}</b></span>`).join("");
  const marcos = E.marcos
    .filter((x) => !x.final)
    .map((x) => `<span class="fh-marco${x.corrida ? " feito" : ""}${x.recorde ? " recorde" : ""}" style="left:${pct(x.m)}%" data-dica="${esc(`${x.rotulo}: ${kmTexto(x.m)}`)}" tabindex="0"></span>`)
    .join("");
  const plano = E.fase === "durante" && E.planoAteHoje ? `<span class="fh-plano" style="left:${pct(E.planoAteHoje)}%" data-dica="${esc(E.semPlano ? t("Ritmo dos 100 até o fim de hoje: {km}", { km: kmTexto(E.planoAteHoje) }) : t("Plano até o fim de hoje: {km}", { km: kmTexto(E.planoAteHoje) }))}" tabindex="0"></span>` : "";
  return `
    <div class="fh-estrada" role="img" aria-label="${esc(t("{feito} de {meta} km", { feito: km(E.total), meta: num(E.meta / 1000) }))}">
      <div class="fh-trilho"><i style="width:${pct(E.total)}%"></i></div>
      ${marcos}${plano}
      <span class="fh-corredor" style="left:${pct(E.total)}%" aria-hidden="true"></span>
      <div class="fh-marcas" aria-hidden="true">${marcas}</div>
    </div>`;
}

function painel() {
  if (E.fase === "antes") {
    const rec = E.recorde;
    return `
      <section class="fh-painel" aria-labelledby="fh-painel-titulo">
        <div class="fh-painel-topo">
          <div>
            <p class="fh-rotulo" id="fh-painel-titulo">${t("Largada em")}</p>
            <div class="relogio fh-relogio" id="fh-relogio"></div>
            ${GRITO}
            <p class="fh-sub">${esc(t("Segunda-feira, {data}, à meia-noite. Termina no domingo, {fim}, às 23h59.", { data: dataCurta(E.inicio), fim: dataCurta(E.fim) }))}</p>
          </div>
        </div>
        ${estrada()}
        ${rec ? `<p class="fh-frase">${esc(t("A maior semana até hoje teve {km}, a partir de {data}. Esta precisa de {falta} a mais.", { km: kmTexto(rec.m), data: dataCurta(rec.inicio), falta: kmTexto(Math.max(0, E.meta - rec.m)) }))}</p>` : ""}
      </section>`;
  }
  if (E.fase === "durante") {
    const dif = E.total - E.planoAteHoje;
    const ritmoPlano = E.semPlano
      ? Math.abs(dif) < 500 ? t("No ritmo exato dos 100.") : dif > 0 ? t("{km} à frente do ritmo dos 100.", { km: kmTexto(dif) }) : t("{km} atrás do ritmo dos 100.", { km: kmTexto(-dif) })
      : Math.abs(dif) < 500 ? t("No ritmo do plano.") : dif > 0 ? t("{km} à frente do plano.", { km: kmTexto(dif) }) : t("{km} atrás do plano.", { km: kmTexto(-dif) });
    const precisa = E.concluido
      ? t("Os 100 km já estão no Strava. Agora é o story da chegada.")
      : t("Faltam {falta} em {dias}: {media} por dia.", { falta: kmTexto(E.falta), dias: plural(E.diasRestantes, "{n} dia", "{n} dias"), media: kmTexto(E.falta / E.diasRestantes) });
    return `
      <section class="fh-painel" aria-labelledby="fh-painel-titulo">
        <div class="fh-painel-topo">
          <div>
            <p class="fh-rotulo" id="fh-painel-titulo">${esc(t("Dia {n} de 7", { n: E.hojeIdx + 1 }))} · ${esc(DIAS_LONGOS[E.hojeIdx] || "")}</p>
            <p class="fh-total">${esc(km(E.total))}<small>/ ${num(E.meta / 1000)} km</small></p>
          </div>
          <div class="fh-termina"${E.teste ? " hidden" : ""}>
            <p class="fh-rotulo">${t("Termina em")}</p>
            <div class="relogio" id="fh-relogio"></div>
            ${E.concluido ? "" : GRITO}
          </div>
        </div>
        ${estrada()}
        <p class="fh-frase"><strong>${esc(precisa)}</strong> ${E.concluido ? "" : esc(ritmoPlano)}</p>
      </section>`;
  }
  // depois
  const fimTxt = E.chegada ? t("Os 100 km fecharam {quando}.", { quando: `${DIAS_LONGOS[E.dias.findIndex((d) => d.chave === E.chegada.dia)] || dataCurta(E.chegada.data)}, ${hora(E.chegada.data)}` }) : "";
  return E.concluido
    ? `
      <section class="fh-painel fh-conquista" aria-labelledby="fh-painel-titulo">
        <p class="fh-rotulo">${t("Desafio cumprido")}</p>
        <h2 class="fh-earned" id="fh-painel-titulo">Earned.</h2>
        <p class="fh-total">${esc(km(E.total))}<small>km ${t("em 7 dias")}</small></p>
        ${estrada()}
        <p class="fh-frase">${esc(fimTxt)} ${esc(t("Moeda e adesivo KM 100 chegam em janeiro."))}</p>
      </section>`
    : `
      <section class="fh-painel" aria-labelledby="fh-painel-titulo">
        <p class="fh-rotulo" id="fh-painel-titulo">${t("Desafio encerrado")}</p>
        <p class="fh-total">${esc(km(E.total))}<small>/ ${num(E.meta / 1000)} km</small></p>
        ${estrada()}
        <p class="fh-frase">${esc(E.recorde && E.total > E.recorde.m ? t("Não deu os 100, mas foi a maior semana de todas: {km} a mais que o recorde anterior.", { km: kmTexto(E.total - E.recorde.m) }) : t("Faltaram {km}. Fica a semana, e fica a próxima tentativa.", { km: kmTexto(E.falta) }))}</p>
      </section>`;
}

function faixa() {
  const itens =
    E.fase === "antes"
      ? [
          [t("A meta"), "100 km"],
          [t("Média por dia"), kmTexto(E.meta / 7)],
          [t("Maior semana até hoje"), E.recorde ? kmTexto(E.recorde.m) : "–"],
          [t("Maior corrida até hoje"), E.maiorCorrida ? kmTexto(E.maiorCorrida.m) : "–"],
        ]
      : [
          [t("Corridas"), num(E.corridas.length)],
          [t("Tempo correndo"), tempoTexto(E.segundos)],
          [t("Ritmo médio"), ritmoKm(E.total, E.segundos)],
          [t("Maior corrida da semana"), E.corridas.length ? kmTexto(Math.max(...E.corridas.map((a) => a.m))) : "–"],
        ];
  return `<dl class="faixa-numeros faixa-pagina fh-faixa">${itens.map(([dt, dd]) => `<div class="num-capa"><dt class="rotulo">${esc(dt)}</dt><dd class="valor">${esc(dd)}</dd></div>`).join("")}</dl>`;
}

// a semana, dia a dia: o plano (contorno) e o que foi corrido (cheio)
function linhasDias(mostrarFeito) {
  // sem plano, a escala deixa folga para um longão (no mínimo o dobro da média diária)
  const escala = Math.max(...E.dias.map((d) => Math.max(d.plano, d.m)), E.semPlano ? (E.meta / 7) * 2 : 1);
  return E.dias
    .map((d) => {
      const estado = d.i < E.hojeIdx ? "passado" : d.i === E.hojeIdx ? "hoje" : "futuro";
      const corridas = d.corridas.map((a) => `<a href="${linkTreino(a.id)}">${esc(a.n)} · ${esc(kmTexto(a.m))}</a>`).join("");
      return `
        <li class="fh-dia ${estado}">
          <p class="fh-dia-nome"><b>${esc(DIAS_CURTOS[d.i])}</b><span>${d.data.getDate()}/${d.data.getMonth() + 1}</span></p>
          <div class="fh-dia-barra" aria-hidden="true">
            ${d.plano ? `<i class="plano" style="width:${((d.plano / escala) * 100).toFixed(1)}%"></i>` : ""}
            ${mostrarFeito && d.m ? `<i class="feito${d.plano && d.m >= d.plano ? " bateu" : ""}" style="width:${((d.m / escala) * 100).toFixed(1)}%"></i>` : ""}
          </div>
          <p class="fh-dia-km">${mostrarFeito ? `<b>${d.m ? esc(km(d.m)) : estado === "futuro" ? "" : "0"}</b>` : ""}<span>${E.semPlano ? (d.corridas.length ? esc(plural(d.corridas.length, "{n} corrida", "{n} corridas")) : "") : d.plano ? esc(mostrarFeito ? t("plano {km}", { km: km(d.plano) }) : kmTexto(d.plano)) : esc(t("folga"))}</span></p>
          ${corridas ? `<div class="fh-dia-corridas">${corridas}</div>` : ""}
        </li>`;
    })
    .join("");
}

function secaoDias() {
  return `
    <section class="secao secao-pagina fh-secao" aria-labelledby="fh-dias">
      <div class="secao-cabeca"><div><h2 id="fh-dias">${t("Dia a dia")}</h2><p class="sub">${E.semPlano ? t("Sem plano no papel: cada barra é o que já está no Strava.") : t("O contorno é o plano; o cheio é o que já está no Strava.")}</p></div></div>
      <ol class="fh-semana">${linhasDias(true)}</ol>
    </section>`;
}

function secaoPlano() {
  const totalPlano = E.dias.reduce((s, d) => s + d.plano, 0);
  return `
    <section class="secao secao-pagina fh-secao" aria-labelledby="fh-plano">
      <div class="secao-cabeca"><div><h2 id="fh-plano">${t("A semana planejada")}</h2><p class="sub">${esc(t("{km} divididos nos sete dias, com o longão no sábado.", { km: kmTexto(totalPlano) }))}</p></div></div>
      <ol class="fh-semana">${linhasDias(false)}</ol>
    </section>`;
}

function secaoMarcos() {
  const itens = E.marcos
    .map((x) => {
      const a = x.corrida;
      const quando = a ? `${DIAS_LONGOS[(a.data.getDay() + 6) % 7]}, ${hora(a.data)}` : "";
      return `
        <li class="fh-marco-item${a ? " feito" : ""}${x.final ? " final" : ""}${x.recorde ? " recorde" : ""}">
          <span class="fh-marco-km">${esc(km(x.m))}<small>km</small></span>
          <div>
            <p class="fh-marco-nome">${esc(x.rotulo)}</p>
            <p class="fh-marco-quando">${a ? `<a href="${linkTreino(a.id)}">${esc(quando)}</a>` : esc(x.final ? t("A linha de chegada") : t("Ainda pela frente"))}</p>
          </div>
        </li>`;
    })
    .join("");
  return `
    <section class="secao secao-pagina fh-secao" aria-labelledby="fh-marcos">
      <div class="secao-cabeca"><div><h2 id="fh-marcos">${t("Marcos")}</h2><p class="sub">${t("Cada um acende com a corrida que passar dele.")}</p></div></div>
      <ol class="fh-marcos">${itens}</ol>
    </section>`;
}

function secaoRegras(cfg) {
  const f = cfg.feito || {};
  const itens = [
    [f.inscricao, t("Inscrição feita: número {n}", { n: cfg.numero })],
    [f.clube_strava, t("No clube DOPA do Strava, com as corridas visíveis para o clube")],
    [f.story_largada, t("Story de largada no primeiro dia, marcando @seekdopa")],
    [E.concluido, t("100 km de corrida entre 14 e 20/12, registrados no Strava")],
    [f.story_chegada, t("Story de chegada com o print dos 100 km")],
  ];
  return `
    <section class="secao secao-pagina fh-secao" aria-labelledby="fh-regras">
      <div class="secao-cabeca"><div><h2 id="fh-regras">${t("Para o 100 valer")}</h2></div></div>
      <ul class="fh-lista">${itens.map(([ok, txt]) => `<li class="${ok ? "ok" : ""}"><span class="fh-check" aria-hidden="true"></span><span>${esc(txt)}<span class="so-leitor">: ${ok ? t("feito") : t("pendente")}</span></span></li>`).join("")}</ul>
      <p class="nota-pagina">${t("Contam corridas de rua, trilha, pista ou esteira com relógio. Caminhadas e atividades inseridas à mão ficam de fora, como no regulamento. O site se atualiza poucos minutos depois de cada treino salvo no Strava.")}</p>
    </section>`;
}

function secaoCaminho() {
  const etapas = [
    ["2026-12-13", t("Inscrições fecham às 23h59")],
    ["2026-12-14", t("Largada, à meia-noite de segunda")],
    ["2026-12-20", t("Chegada: domingo, até 23h59")],
    ["2026-12-21", t("Validação e gift card por e-mail")],
    ["2026-12-22", t("Resultado")],
    ["2027-01", t("Moeda e adesivo KM 100 pelo correio")],
  ];
  const hoje = chaveDia(E.agora);
  return `
    <section class="secao secao-pagina fh-secao" aria-labelledby="fh-caminho">
      <div class="secao-cabeca"><div><h2 id="fh-caminho">${t("O caminho")}</h2></div></div>
      <ol class="fh-linha">${etapas
        .map(([d, txt]) => {
          const data = d.length === 7 ? new Date(`${d}-15T12:00`) : new Date(`${d}T12:00`);
          const passou = d.length === 7 ? hoje.slice(0, 7) > d : hoje > d;
          const rot = d.length === 7 ? new Intl.DateTimeFormat(document.documentElement.lang, { month: "short", year: "numeric" }).format(data).replace(/\./g, "") : dataCurta(data);
          return `<li class="${passou ? "passou" : hoje === d ? "hoje" : ""}"><b>${esc(rot)}</b><span>${esc(txt)}</span></li>`;
        })
        .join("")}</ol>
    </section>`;
}

function secaoPremios(cfg) {
  return `
    <section class="secao secao-pagina fh-secao fh-premios" aria-labelledby="fh-premios">
      ${moeda()}
      <div>
        <h2 id="fh-premios">${t("O que vem com os 100 km")}</h2>
        <ul class="fh-lista simples">
          <li>${t("A moeda The Final Hundred")}</li>
          <li>${t("O adesivo KM 100")}</li>
          <li>${t("Um gift card DOPA de R$ 100")}</li>
        </ul>
        <p class="fh-frase">${t("Sem sorteio. Quem corre, leva.")}</p>
        ${cfg.link ? `<a class="botao-fh" href="${esc(cfg.link)}" target="_blank" rel="noopener">${t("Regulamento na página da DOPA")}</a>` : ""}
      </div>
    </section>`;
}

// ------------------------------------------------------------------ a moeda
// Duas faces em SVG (borda serrilhada, aro em relevo, campo rebaixado, texto em curva gravado e o
// número em alto-relevo) e uma borda com espessura, montadas em 3D. Arrastar gira; ao soltar, ela segue
// no embalo e assenta na face mais próxima. Dois cliques (ou Enter) viram a moeda; as setas giram.
const ESPESSURA = 8; // camadas da borda

// as cores de cada metal: [borda], [aro], [campo], [número], tinta do texto, luz do texto
const METAIS = {
  ouro: [["#f9e4ad", "#b8863a", "#5c3a12"], ["#fff3cf", "#e2b866", "#a8762f", "#6f4817"], ["#a87634", "#d9ac5c", "#f0cf86"], ["#fff0c4", "#d7a552", "#8a5b1f"], "#4e300c", "rgba(255,240,200,.45)"],
  prata: [["#f4f6f8", "#9aa3ad", "#4b535c"], ["#ffffff", "#d5dbe1", "#9aa3ad", "#5d666f"], ["#8e979f", "#c9d0d6", "#eef1f4"], ["#ffffff", "#c3cad1", "#6f7880"], "#2f363d", "rgba(255,255,255,.55)"],
  bronze: [["#f3c9a0", "#a8643a", "#4f2a12"], ["#ffe0c2", "#d08c5a", "#9a5a30", "#5e3216"], ["#9a5a30", "#c98552", "#e8b183"], ["#ffe6cc", "#c47f4c", "#7a4020"], "#3d1f0b", "rgba(255,224,194,.45)"],
};

// o texto em curva diminui quando é comprido, para caber no arco
const tamCurva = (texto, base) => Math.min(base, 236 / (String(texto).length * 0.98)).toFixed(2);

export function faceMoeda(lado, { cima, baixo, centro, rodape, tamCentro = 66, metal = "ouro" }) {
  const id = (n) => `fhm-${lado}-${n}`;
  const [cBorda, cAro, cCampo, cNum, tinta, luzTexto] = METAIS[metal] || METAIS.ouro;
  const paradas = (cores, pos) => cores.map((c, i) => `<stop offset="${pos ? pos[i] : i / (cores.length - 1)}" stop-color="${c}"/>`).join("");
  const serrilha = Array.from({ length: 160 }, (_, i) => {
    const a = (i / 160) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    return `M${(120 + c * 113).toFixed(2)} ${(120 + s * 113).toFixed(2)}L${(120 + c * 119).toFixed(2)} ${(120 + s * 119).toFixed(2)}`;
  }).join("");
  const numero = (cls, dx, dy) => `<text class="${cls}" x="${120 + dx}" y="${120 + tamCentro * 0.29 + dy}" text-anchor="middle" style="font-size:${tamCentro}px"${cls === "fhm-num" ? ` fill="url(#${id("num")})"` : ""}>${centro}</text>`;
  return `
    <svg class="fh-face ${lado}" viewBox="0 0 240 240" role="presentation">
      <defs>
        <linearGradient id="${id("borda")}" x1="0" y1="0" x2="1" y2="1">
          ${paradas(cBorda, [0, 0.45, 1])}
        </linearGradient>
        <linearGradient id="${id("aro")}" x1="0" y1="0" x2="1" y2="1">
          ${paradas(cAro, [0, 0.35, 0.7, 1])}
        </linearGradient>
        <linearGradient id="${id("campo")}" x1="0" y1="0" x2="1" y2="1">
          ${paradas(cCampo)}
        </linearGradient>
        <radialGradient id="${id("luz")}" cx=".34" cy=".28" r=".75">
          <stop offset="0" stop-color="#fff6dc" stop-opacity=".75"/><stop offset=".35" stop-color="#ffe9b0" stop-opacity=".18"/><stop offset="1" stop-color="#3a2208" stop-opacity=".28"/>
        </radialGradient>
        <linearGradient id="${id("num")}" x1="0" y1="0" x2="0" y2="1">
          ${paradas(cNum, [0, 0.55, 1])}
        </linearGradient>
        <path id="${id("cima")}" d="M 120 120 m -82 0 a 82 82 0 0 1 164 0"/>
        <path id="${id("baixo")}" d="M 120 120 m -91 0 a 91 91 0 0 0 182 0"/>
      </defs>
      <circle cx="120" cy="120" r="119.5" fill="url(#${id("borda")})"/>
      <path d="${serrilha}" stroke="#4a2c0c" stroke-opacity=".45" stroke-width="1.1"/>
      <circle cx="120" cy="120" r="112" fill="url(#${id("aro")})"/>
      <circle cx="120" cy="120" r="101" fill="url(#${id("campo")})"/>
      <circle cx="120" cy="120" r="101" fill="none" stroke="#5a3810" stroke-opacity=".5" stroke-width="1.2"/>
      <circle cx="120" cy="120" r="100" fill="url(#${id("luz")})"/>
      <circle cx="120" cy="120" r="95" fill="none" stroke="#6b4413" stroke-opacity=".55" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0 5.2"/>
      <text class="fhm-curva" fill="${tinta}" stroke="${luzTexto}" style="font-size:${tamCurva(cima, 11.5)}px"><textPath href="#${id("cima")}" startOffset="50%" text-anchor="middle">${cima}</textPath></text>
      <text class="fhm-curva baixo" fill="${tinta}" stroke="${luzTexto}" style="font-size:${tamCurva(baixo, 10)}px"><textPath href="#${id("baixo")}" startOffset="50%" text-anchor="middle">${baixo}</textPath></text>
      <text class="fhm-estrela" x="34" y="124" text-anchor="middle" fill="${tinta}">✦</text>
      <text class="fhm-estrela" x="206" y="124" text-anchor="middle" fill="${tinta}">✦</text>
      ${numero("fhm-num sombra", 1.4, 1.8)}${numero("fhm-num luz", -0.9, -0.9)}${numero("fhm-num", 0, 0)}
      <line x1="96" y1="152" x2="144" y2="152" stroke="#6b4413" stroke-opacity=".6" stroke-width="1"/>
      <line x1="96" y1="153" x2="144" y2="153" stroke="#fff3cf" stroke-opacity=".5" stroke-width="1"/>
      <text class="fhm-km" x="120" y="171" text-anchor="middle" fill="${tinta}">${rodape}</text>
    </svg>`;
}

function moeda() {
  return moedaFinal(P.final_hundred?.numero);
}

// a moeda do desafio, em 3D, pronta para girarMoeda (também usada na página de conquistas)
export function moedaFinal(numeroBruto) {
  const numero = esc(numeroBruto || "");
  const frente = faceMoeda("frente", { cima: "The Final Hundred", baixo: "Earned · Never given", centro: "100", rodape: "KM · 2026" });
  const verso = faceMoeda("verso", { cima: "The Oceanthief Run", baixo: "14 – 20 · XII · 2026", centro: numero, rodape: "Nº DE PEITO", tamCentro: 58 });
  const borda = Array.from({ length: ESPESSURA }, (_, i) => `<i class="fh-borda" style="--z:${(i - (ESPESSURA - 1) / 2).toFixed(1)}"></i>`).join("");
  return `
    <div class="fh-moeda" tabindex="0" role="img" aria-label="${esc(t("Moeda The Final Hundred. Arraste para girar; Enter vira a moeda."))}">
      <div class="fh-moeda-chao" aria-hidden="true"></div>
      <div class="fh-moeda-corpo" aria-hidden="true">
        ${borda}
        <div class="fh-lado frente">${frente}<i class="fh-brilho"></i></div>
        <div class="fh-lado verso">${verso}<i class="fh-brilho"></i></div>
      </div>
      <p class="fh-moeda-dica" aria-hidden="true">${t("arraste para girar")}</p>
    </div>`;
}

export function girarMoeda(el) {
  if (!el) return;
  const corpo = el.querySelector(".fh-moeda-corpo");
  const calmo = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let rotY = -18, rotX = 8, velY = 0, velX = 0, arrastando = false, ultimoX = 0, ultimoY = 0, ultimoT = 0, mexeu = false, quadro = 0;
  const inicio = performance.now();

  const pintar = () => {
    corpo.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    // a luz e a sombra acompanham o giro: de lado a moeda escurece e a sombra no chão afina
    const lado = Math.abs(Math.cos((rotY * Math.PI) / 180));
    el.style.setProperty("--brilho", `${(((rotY % 360) + 360) % 360) / 3.6}%`);
    el.style.setProperty("--lado", lado.toFixed(3));
  };

  const assentar = () => {
    // a face mais próxima de frente (0°, 180°, 360°...)
    const alvo = Math.round(rotY / 180) * 180;
    return { alvo };
  };

  const animar = (agora) => {
    if (!el.isConnected) return;
    if (!arrastando) {
      if (Math.abs(velY) > 0.05 || Math.abs(velX) > 0.05) {
        rotY += velY;
        rotX = Math.max(-35, Math.min(35, rotX + velX));
        velY *= 0.955;
        velX *= 0.9;
      } else if (mexeu) {
        // sem embalo: assenta na face mais próxima e endireita, como uma mola
        const { alvo } = assentar();
        rotY += (alvo - rotY) * 0.08;
        rotX += (0 - rotX) * 0.08;
      } else if (!calmo) {
        // parada, ainda sem ninguém mexer: balança de leve para mostrar que é de mexer
        const s = (agora - inicio) / 1000;
        rotY = -18 + Math.sin(s * 0.9) * 22;
        rotX = 8 + Math.sin(s * 0.6) * 4;
      }
    }
    pintar();
    quadro = requestAnimationFrame(animar);
  };

  el.addEventListener("pointerdown", (ev) => {
    arrastando = true;
    mexeu = true;
    el.classList.add("mexeu");
    el.setPointerCapture(ev.pointerId);
    ultimoX = ev.clientX; ultimoY = ev.clientY; ultimoT = ev.timeStamp;
    velY = velX = 0;
  });
  el.addEventListener("pointermove", (ev) => {
    if (!arrastando) return;
    const dx = ev.clientX - ultimoX, dy = ev.clientY - ultimoY;
    const dt = Math.max(1, ev.timeStamp - ultimoT);
    rotY += dx * 0.6;
    rotX = Math.max(-35, Math.min(35, rotX - dy * 0.35));
    // velocidade em graus por quadro (16 ms), para o embalo ao soltar
    velY = calmo ? 0 : ((dx * 0.6) / dt) * 16;
    velX = calmo ? 0 : ((-dy * 0.35) / dt) * 16;
    ultimoX = ev.clientX; ultimoY = ev.clientY; ultimoT = ev.timeStamp;
  });
  const soltar = () => (arrastando = false);
  el.addEventListener("pointerup", soltar);
  el.addEventListener("pointercancel", soltar);
  const virar = (sentido = 1) => {
    mexeu = true;
    el.classList.add("mexeu");
    if (calmo) rotY = Math.round(rotY / 180) * 180 + 180 * sentido;
    else velY = 9.2 * sentido; // o embalo leva uns 180° e assenta
  };
  el.addEventListener("dblclick", () => virar(1));
  el.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); virar(1); }
    if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
      ev.preventDefault();
      mexeu = true;
      el.classList.add("mexeu");
      velY = 0;
      rotY += ev.key === "ArrowRight" ? 30 : -30;
    }
  });

  pintar();
  cancelAnimationFrame(quadro);
  quadro = requestAnimationFrame(animar);
}
