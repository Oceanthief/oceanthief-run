// Cifra os dados da página Saúde com a senha do .env.
//
//   node scripts/cifrar_saude.mjs
//
// Lê data/local/saude.json (o original, que fica só neste computador: data/local está no .gitignore) e
// escreve data/saude.json, que vai para o GitHub e para o site. Lá só aparece texto embaralhado:
// AES-256-GCM, com a chave tirada da senha por PBKDF2-SHA256 (600 mil rodadas, para cada tentativa de
// adivinhar a senha custar caro). A página saude.html faz a conta inversa no navegador.
//
// A senha fica no .env, numa linha SAUDE_SENHA=... (escrita por você, nunca no chat nem no GitHub).
// O sal se mantém entre uma rodada e outra, para quem marcou "Lembrar neste aparelho" não precisar
// digitar de novo só porque os dados mudaram. Ao trocar a senha, rode com --novo-sal.
//
// Opções (para testes): --entrada arquivo.json --saida arquivo.json; a senha também pode vir da
// variável de ambiente SAUDE_SENHA.
// Só módulos do Node, sem npm.
import { createCipheriv, pbkdf2Sync, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ITERACOES = 600_000;
const args = process.argv.slice(2);
const opcao = (nome, padrao) => {
  const i = args.indexOf(nome);
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : padrao;
};
const entrada = opcao("--entrada", join(RAIZ, "data", "local", "saude.json"));
const saida = opcao("--saida", join(RAIZ, "data", "saude.json"));
const novoSal = args.includes("--novo-sal");

function lerEnv() {
  const arq = join(RAIZ, ".env");
  if (!existsSync(arq)) return {};
  const env = {};
  for (const linha of readFileSync(arq, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linha);
    if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return env;
}

function sair(msg) {
  console.error(msg);
  process.exit(1);
}

// espaços no começo e no fim não contam ("SAUDE_SENHA= frase" vale "frase"); a página faz o mesmo
const senha = (process.env.SAUDE_SENHA || lerEnv().SAUDE_SENHA || "").trim().normalize("NFC");
if (!senha) sair("Falta a senha: escreva uma linha SAUDE_SENHA=sua frase no arquivo .env.");
if ([...senha].length < 12) sair("A senha precisa de pelo menos 12 caracteres. O arquivo cifrado é público: senha curta dá para adivinhar. Use uma frase de 4 palavras ou mais.");
if (!existsSync(entrada)) sair(`Não achei ${entrada}.`);

let dados;
try {
  dados = JSON.parse(readFileSync(entrada, "utf8"));
} catch (erro) {
  sair(`O arquivo ${entrada} não é um JSON válido: ${erro.message}`);
}

let sal = null;
if (!novoSal && existsSync(saida)) {
  try {
    const anterior = JSON.parse(readFileSync(saida, "utf8"));
    if (anterior.sal) sal = Buffer.from(anterior.sal, "base64");
  } catch {
    /* arquivo antigo ilegível: começa de novo */
  }
}
sal ||= randomBytes(16);
const iv = randomBytes(12); // nunca se repete: um novo a cada rodada
const chave = pbkdf2Sync(senha, sal, ITERACOES, 32, "sha256");
const cifra = createCipheriv("aes-256-gcm", chave, iv);
const texto = Buffer.concat([cifra.update(JSON.stringify(dados), "utf8"), cifra.final()]);
// o navegador (WebCrypto) espera a etiqueta de autenticação colada no fim do texto cifrado
const pacote = {
  v: 1,
  cifra: "AES-256-GCM",
  kdf: "PBKDF2-SHA256",
  iteracoes: ITERACOES,
  sal: sal.toString("base64"),
  iv: iv.toString("base64"),
  dados: Buffer.concat([texto, cifra.getAuthTag()]).toString("base64"),
};
writeFileSync(saida, JSON.stringify(pacote) + "\n");

const conta = (k) => (Array.isArray(dados[k]) ? dados[k].length : 0);
console.log(
  `Cifrado em ${saida}: ${conta("suplementos")} suplementos, ${conta("peso")} registros de peso, ${conta("sono")} noites de sono, ` +
    `${conta("fc_repouso")} de FC de repouso e ${conta("exames")} resultados de exame.`,
);
