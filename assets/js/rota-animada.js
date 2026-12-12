// "Rota animada": um vídeo curto (8 s) da rota se desenhando, com a distância e o tempo subindo junto,
// para o story. O navegador grava o próprio desenho (canvas.captureStream + MediaRecorder): nada sai do
// aparelho. Sai em MP4 onde o navegador grava MP4 (Chrome e Edge recentes, Safari), que é o que o
// Instagram aceita, e em WebM nos outros. A gravação é em tempo real: leva os mesmos 8 s do vídeo.
//
// O fundo é a foto escolhida na janela (com o degradê escuro das figuras) ou o café dos resumos; a cor
// de destaque é a mesma das figuras. Não mexe no mapa da página do treino: é só o desenho da rota.
import { dataLonga, distValor, elev, num, relogio, ritmo, rotuloDist, t } from "./comum.js";
import { anguloQueEncaixa, CORES, limparNome, MAIUSC, pincel, rotaMedida, rotaNaCaixa } from "./figuras.js";
import { pintarFundoCafe } from "./resumos.js";

export const DURACAO = 8; // segundos
const FPS = 30;
const ENTRA = 0.6; // o cabeçalho e o traço apagado da rota aparecem
const DESENHA = 5; // a rota se desenha
const FIM = ENTRA + DESENHA;
// MP4 primeiro (o Instagram não aceita WebM)
const TIPOS = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.4d0028", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

// o tipo de vídeo que este navegador grava; null quando não grava (aí o cartão nem aparece)
export function tipoDeVideo() {
  try {
    if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null;
    return TIPOS.find((x) => MediaRecorder.isTypeSupported?.(x)) || null;
  } catch {
    return null;
  }
}

const suave = (u) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)));
const tempoDe = (a) => (a.prova && a.e ? a.e : a.s);

// Tudo o que não muda de um quadro para outro, calculado uma vez: a rota em pixels, as camadas paradas
// (fundo e cabeçalho) e os textos. `forma`: { w, h, topo, base } (a área livre do formato).
function prepararCena(D, op, { forma, foto, garmin, site }) {
  const { w: W, h: H } = forma;
  const y0 = forma.topo;
  // nos formatos de margem curta (feed, quadrado), a linha de créditos ganha espaço próprio embaixo
  const y1 = H - forma.base - ((garmin || site) && forma.base < 120 ? 56 : 0);
  const acento = CORES[op.cor] || CORES.neon;
  const R = rotaMedida(D);
  const caixa = { x: 80, y: y0 + 110, w: W - 160, h: Math.max(200, y1 - 330 - (y0 + 110)) };
  const G = rotaNaCaixa(R, caixa, anguloQueEncaixa(R, caixa));
  // cada trecho com a fração (0 a 1) do caminho em que cada ponto está
  let k = 0;
  const trechos = R.trechos.map((tr) =>
    tr.map((q) => {
      const [x, y] = G.fn(q);
      return { x, y, f: R.acum[k++] / R.total };
    }),
  );

  // fundo: a foto (como nas figuras com foto) ou o café dos resumos
  const fundo = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const cf = fundo.getContext("2d");
  if (foto) {
    const r = Math.max(W / foto.width, H / foto.height);
    cf.drawImage(foto, (W - foto.width * r) / 2, (H - foto.height * r) / 2, foto.width * r, foto.height * r);
    const g = cf.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0.55)");
    g.addColorStop(0.35, "rgba(0,0,0,0.42)");
    g.addColorStop(0.7, "rgba(0,0,0,0.6)");
    g.addColorStop(1, "rgba(0,0,0,0.78)");
    cf.fillStyle = g;
    cf.fillRect(0, 0, W, H);
  } else pintarFundoCafe(cf, W, H);

  // a camada que entra junto (cabeçalho, traço apagado da rota, largada, rótulos dos números)
  const parada = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const p = pincel(parada, { cor: op.cor, sombra: foto ? "suave" : false, transparente: !!foto });
  const data = MAIUSC(dataLonga(D.data));
  const wData = p.medir(data, { tam: 32, peso: 600, espaco: 2 });
  p.texto(limparNome(D.a.n), 40, y0 + 40, { tam: 32, peso: 600, cor: acento, espaco: 2, max: W - 80 - wData - 40 });
  p.texto(data, W - 40, y0 + 40, { tam: 32, peso: 600, cor: acento, espaco: 2, alinhar: "right" });
  for (const tr of trechos) p.linha(tr.map((q) => [q.x, q.y]), { cor: "#FFFFFF", larg: 4, alpha: 0.16, comSombra: false });
  const ini = trechos[0]?.[0];
  if (ini) {
    const c = p.ctx;
    c.save();
    c.beginPath();
    c.arc(ini.x, ini.y, 11, 0, Math.PI * 2);
    c.lineWidth = 4;
    c.strokeStyle = "#FFFFFF";
    c.stroke();
    c.restore();
  }
  const pedal = D.a.grupo === "pedal";
  const colunas = [
    [D.a.prova && D.a.e ? t("Tempo de prova") : t("Tempo em movimento"), "tempo"],
    [pedal ? t("Velocidade média") : t("Ritmo médio"), "ritmo"],
    [t("Subida"), "subida"],
  ];
  const xs = [40, 40 + (W - 80) / 3, 40 + (2 * (W - 80)) / 3];
  p.texto(MAIUSC(t("Distância")), 40, y1 - 250, { tam: 28, peso: 600, espaco: 2, alpha: 0.85 });
  colunas.forEach(([rot], i) => p.texto(MAIUSC(rot), xs[i], y1 - 64, { tam: 24, peso: 600, espaco: 1.5, alpha: 0.8, max: (W - 80) / 3 - 24 }));
  const yCred = Math.min(H - 30, y1 + (forma.base < 120 ? 56 : 64));
  const estilo = { tam: 24, peso: 600, espaco: 2.5, alpha: 0.85 };
  if (site) p.texto(MAIUSC(site), 40, yCred, { ...estilo, max: garmin ? 560 : W - 80 });
  if (garmin) p.texto(MAIUSC(garmin), W - 40, yCred, { ...estilo, alinhar: "right", max: 440 });

  return {
    W, H, y1, acento, trechos, fundo, parada, xs, colunas, foto: !!foto,
    metros: D.a.m || 0,
    tempo: tempoDe(D.a) || 0,
    subida: D.a.el || 0,
    ritmo: MAIUSC(ritmo(D.a)),
    op,
  };
}

// o ponto da rota na fração `f` (entre dois pontos, na reta)
function pontaEm(trechos, f) {
  let ultimo = null;
  for (const tr of trechos) {
    for (let i = 0; i < tr.length; i++) {
      const q = tr[i];
      if (q.f >= f) {
        const a = i ? tr[i - 1] : ultimo;
        if (!a || q.f === a.f || !i) return q;
        const u = (f - a.f) / (q.f - a.f);
        return { x: a.x + (q.x - a.x) * u, y: a.y + (q.y - a.y) * u };
      }
      ultimo = q;
    }
  }
  return ultimo;
}

// o caminho já desenhado até `f`, trecho por trecho (os cortes de privacidade continuam cortados)
function caminhoAte(ctx, trechos, f) {
  ctx.beginPath();
  for (const tr of trechos) {
    if (!tr.length || tr[0].f > f) break;
    ctx.moveTo(tr[0].x, tr[0].y);
    let i = 1;
    for (; i < tr.length && tr[i].f <= f; i++) ctx.lineTo(tr[i].x, tr[i].y);
    if (i < tr.length) {
      const a = tr[i - 1];
      const q = tr[i];
      const u = (f - a.f) / (q.f - a.f || 1);
      ctx.lineTo(a.x + (q.x - a.x) * u, a.y + (q.y - a.y) * u);
      break;
    }
  }
}

// um quadro do vídeo no segundo `s`
function quadro(ctx, cena, s) {
  const { W, H, y1, acento, trechos, xs } = cena;
  ctx.globalAlpha = 1;
  ctx.drawImage(cena.fundo, 0, 0);
  ctx.globalAlpha = suave(s / ENTRA);
  ctx.drawImage(cena.parada, 0, 0);
  ctx.globalAlpha = 1;
  const f = suave((s - ENTRA) / DESENHA);
  const fim = s >= FIM;

  // o rastro: um brilho largo e o traço por cima
  if (f > 0) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    caminhoAte(ctx, trechos, f);
    ctx.strokeStyle = acento;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 20;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 7;
    ctx.shadowColor = acento;
    ctx.shadowBlur = 16;
    ctx.stroke();
    ctx.restore();
  }
  // a ponta (um ponto branco com um anel pulsando) e, no fim, a chegada
  const ponta = pontaEm(trechos, Math.max(f, 0.0001));
  if (ponta) {
    ctx.save();
    if (!fim) {
      const pulso = 0.5 + 0.5 * Math.sin(s * 7);
      ctx.beginPath();
      ctx.arc(ponta.x, ponta.y, 20 + 8 * pulso, 0, Math.PI * 2);
      ctx.fillStyle = acento;
      ctx.globalAlpha = 0.18 + 0.12 * (1 - pulso);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(ponta.x, ponta.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 8;
      ctx.fill();
    } else {
      const u = suave((s - FIM) / 0.45);
      const r = 16 * (0.6 + 0.4 * u) + 6 * Math.max(0, 1 - Math.abs((s - FIM) / 0.3 - 1));
      ctx.beginPath();
      ctx.arc(ponta.x, ponta.y, r + 6, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ponta.x, ponta.y, r, 0, Math.PI * 2);
      ctx.fillStyle = acento;
      ctx.fill();
    }
    ctx.restore();
  }

  // os números: a distância e o tempo sobem com a rota; o ritmo é o médio do treino
  const p = pincel(ctx.canvas, { cor: cena.op.cor, sombra: cena.foto ? "suave" : false, transparente: cena.foto });
  const v = distValor(cena.metros * f);
  const destaque = fim ? acento : "#FFFFFF";
  const wNum = p.texto(num(v, 2), 40, y1 - 120, { tam: 168, peso: 700, cor: destaque, max: W - 260 });
  p.texto(MAIUSC(rotuloDist()), 40 + wNum + 16, y1 - 120, { tam: 56, peso: 600, alpha: 0.9 });
  const valores = { tempo: relogio(Math.round(cena.tempo * f)), ritmo: cena.ritmo, subida: MAIUSC(elev(cena.subida * f)) };
  cena.colunas.forEach(([, chave], i) => p.texto(valores[chave], xs[i], y1 - 10, { tam: 50, peso: 700, max: (W - 80) / 3 - 24 }));
  ctx.globalAlpha = 1;
  return { W, H };
}

// A primeira imagem do cartão (o último quadro), em JPG, antes de gravar.
export async function capaDaRotaAnimada(D, op, opcoes) {
  const cena = prepararCena(D, op, opcoes);
  const c = Object.assign(document.createElement("canvas"), { width: cena.W, height: cena.H });
  quadro(c.getContext("2d"), cena, DURACAO);
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.86));
}

// Grava o vídeo e devolve { blob, tipo: "mp4" | "webm" }. `aoAndar(0..1)` acompanha a gravação.
// O desenho segue o relógio: se a aba ficar escondida, o navegador para de pintar e o vídeo engasga.
export async function gravarRotaAnimada(D, op, { aoAndar, ...opcoes }) {
  const tipo = tipoDeVideo();
  if (!tipo) throw new Error("sem gravação de vídeo");
  const cena = prepararCena(D, op, opcoes);
  const c = Object.assign(document.createElement("canvas"), { width: cena.W, height: cena.H });
  const ctx = c.getContext("2d");
  quadro(ctx, cena, 0);
  const fluxo = c.captureStream(FPS);
  const gravador = new MediaRecorder(fluxo, { mimeType: tipo, videoBitsPerSecond: 8_000_000 });
  const pedacos = [];
  gravador.ondataavailable = (e) => e.data?.size && pedacos.push(e.data);
  const parou = new Promise((r) => (gravador.onstop = r));
  gravador.start(500);
  const t0 = performance.now();
  await new Promise((pronto) => {
    const passo = (agora) => {
      const s = Math.min(DURACAO, (agora - t0) / 1000);
      quadro(ctx, cena, s);
      aoAndar?.(s / DURACAO);
      if (s < DURACAO) requestAnimationFrame(passo);
      else pronto();
    };
    requestAnimationFrame(passo);
  });
  // o último quadro fica um instante a mais, para o gravador pegar
  await new Promise((r) => setTimeout(r, 120));
  gravador.stop();
  await parou;
  fluxo.getTracks().forEach((x) => x.stop());
  const mp4 = tipo.startsWith("video/mp4");
  return { blob: new Blob(pedacos, { type: mp4 ? "video/mp4" : "video/webm" }), tipo: mp4 ? "mp4" : "webm" };
}
