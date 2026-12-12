# Meu Strava em números

Site pessoal com os treinos do Strava: recordes, treinos recentes, gráficos, calendário de constância, clima, mapa das rotas, equipamento e o plano para a próxima prova. Atualiza sozinho a cada treino registrado (com o aviso do Strava ligado) e, de qualquer forma, três vezes por dia.

São estas as páginas:

- `index.html`: a página principal (no celular, as listas compridas mostram as primeiras e um botão "Mostrar mais");
- `provas.html`: todas as provas, ano a ano, com as próximas no topo e a comparação com a edição anterior da mesma prova;
- `evolucao.html`: a evolução das marcas (cada recorde novo, por distância), a previsão para a prova principal, ritmo, frequência cardíaca, distância por batimento e cadência mês a mês, e o resumo de cada ano;
- `pontos.html` ("O ano em pontos"): a história "cada quilômetro, um ponto", que anda com a rolagem. Os mesmos pontos, um por km corrido no ano, mudam de lugar em 7 capítulos: rotas, montes perto de onde foram corridos, a meta do ano (com a projeção até 31/12), as semanas (constância), os horários, o ritmo de cada km e, no ano corrente, a previsão para a prova principal numa corrida de 42 pontos contra a meta. A previsão usa a mesma conta da página Evolução (`assets/js/previsao.js`);
- `atividade.html?id=...`: cada treino, com mapa, altimetria, ritmo e frequência cardíaca ao longo do percurso, parciais e melhores trechos. Quando o treino bate um recorde pessoal (1 km, 3 km, 5 km, 10 km, 15 km, 20 km, meia, 30 km, maratona ou 50 km), um quadro logo abaixo do título mostra a marca nova, quanto melhorou e o recorde de antes, e a janela de compartilhar ganha a figura "Recorde pessoal". A conta é feita na sincronização (`marcas_pessoais` em `scripts/sync_strava.py`), só com as corridas do site, na ordem em que foram feitas. O 3 km, que o Strava não mede, sai da série de cada corrida com relógio e é conferido com os trechos do Strava (`tres_km`); uma corrida inteira de uns 3 km sem paradas longas também vale pelo tempo total. Com "teste de 3 km" no título ("Teste 3k", "teste de 3km" e "3 km test" também servem), a corrida de 2,9 a 3,2 km vale pelo tempo total mesmo com paradas ou inserida à mão, como o teste na esteira, e a página e a figura avisam que foi teste. Corridas inseridas à mão valem pelo tempo total na distância em que foram lançadas (`marcas_manuais`: 5 km, 10 km, 15 km, meia, maratona etc., de 0,5% a menos até 3% a mais; na meia e na maratona, a faixa das provas); o 3 km delas só com "teste" no título. Esses tempos entram também na tabela de recordes, na Evolução e nas Conquistas. O Final Hundred continua sem contar atividades inseridas à mão, como no regulamento. No site publicado, cada treino também tem o seu endereço, `t/<id>.html` (veja "Prévia do link de cada treino");
- `plano.html`: o plano de treino, com contagem regressiva e o que já foi corrido;
- `saude.html`: suplementos, peso, sono, FC de repouso e exames, fechados por senha (veja "Página Saúde");
- `final-hundred.html`: o desafio The Final Hundred (100 km de corrida de 14 a 20/12/2026, número 083), com contagem até a largada, a estrada até os 100 km, o dia a dia contra o plano, os marcos e o que falta para o desafio valer (veja "The Final Hundred");
- `404.html`: a página de endereço que não existe, nos três idiomas.

O cabeçalho mostra as páginas; as seções da página principal ficam no botão "Seções" (no celular, tudo fica no botão "Menu"). O Plano só aparece com o plano publicado, e a Saúde com `"saude": true` no `perfil.json`.

Os nomes que o Strava dá sozinho ("Morning Run", "Caminhada matinal") aparecem no idioma de quem visita (`nomeTreino` em `assets/js/comum.js`); os nomes escritos à mão ficam como estão.

Tudo é HTML, CSS e JavaScript puros, sem `npm` e sem etapa de build. Os dados vêm de um script em Python que usa só a biblioteca padrão.

## Como funciona

```
Strava ──► scripts/sync_strava.py ──► data/site.json, data/rotas.json, data/evolucao.json, data/pontos.json, data/atividades/*.json ──► páginas
              (GitHub Actions, 3x por dia)
```

| Pasta ou arquivo | O que é | Vai para o GitHub? |
|---|---|---|
| `config/perfil.json` | seus textos: frase, sobre, provas, conquistas, privacidade | sim |
| `config/plano.json` | o plano de treino | sim |
| `data/site.json`, `data/rotas.json`, `data/evolucao.json`, `data/pontos.json`, `data/atividades/` | o que o site lê (gerado). `pontos.json` tem um ponto por km de cada ano, com o lugar na rota e o ritmo daquele km | sim |
| `data/cache/` | detalhes, séries (altimetria, ritmo e FC), clima e cidades já baixados, sem coordenadas exatas | sim |
| `data/local/` | lista completa com as rotas sem corte, e `saude.json`, o original da página Saúde | **não** |
| `data/saude.json` | os dados da página Saúde, cifrados | sim |
| `.env` | suas chaves do Strava | **não** |

## Primeira vez

1. **Crie o app no Strava** em https://www.strava.com/settings/api
   - Category: Visualizer
   - Website: `http://localhost`
   - Authorization Callback Domain: `localhost`
2. **Autorize** (abre o navegador):
   ```
   python scripts/strava_auth.py
   ```
3. **Baixe seus dados.** Na primeira vez vale pedir muitos detalhes. O Strava libera 100 pedidos a cada 15 minutos, então o script espera sozinho entre um lote e outro; com muitos treinos isso leva umas horas:
   ```
   python scripts/sync_strava.py --max-detalhes 900
   ```
   Os dados de demonstração são apagados automaticamente nessa hora. Os gráficos de altimetria, ritmo e frequência cardíaca de cada treino vêm num pedido à parte: `--max-series` diz quantos treinos buscar por rodada (60 por padrão; os mais novos primeiro). Cada um é pedido uma vez só e fica guardado em `data/cache/series/`.
4. **Veja no navegador:**
   ```
   python -m http.server 8000
   ```
   e abra http://localhost:8000. Abrir o `index.html` direto com dois cliques não funciona: o navegador bloqueia a leitura dos dados.

## Publicar no GitHub Pages

1. Crie um repositório **público** (o Pages grátis exige) e suba esta pasta.
2. Em **Settings → Secrets and variables → Actions**, crie três segredos com os valores do seu `.env`: `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` e `STRAVA_REFRESH_TOKEN`.
3. Em **Settings → Pages**, escolha **Source: GitHub Actions**.
4. Em **Actions → Atualizar com o Strava**, clique em **Run workflow**. Depois disso ele roda sozinho às 6h, 13h e 21h.

A cada rodada, o robô guarda os dados novos na `main` com um commit. Antes de mexer no site, faça `git pull`. Se você publicar código enquanto ele roda, ou se dois avisos do Strava chegarem juntos, não tem problema: o robô sempre começa da ponta da `main`. Se a `main` mudar no meio da rodada, ele junta o que chegou e tenta guardar de novo, até 5 vezes. Num conflito dentro de `data/`, valem os dados que ele acabou de gerar. Se a publicação no Pages falhar por um problema do GitHub, ele tenta mais uma vez depois de 20 s.

**Domínio próprio:** crie um arquivo `CNAME` na raiz com o domínio (por exemplo `meusite.com.br`), configure o DNS como o GitHub explica em Settings → Pages e marque "Enforce HTTPS". Depois troque o endereço antigo nas etiquetas `og:image` e `og:url` do começo das três páginas, para a prévia de link usar o domínio novo.

## Atualizar a cada treino

Com o site já publicado, dá para ele se atualizar sozinho 2 a 3 minutos depois de cada atividade nova, editada ou apagada no Strava:

```
Strava ──aviso──► Cloudflare Worker (webhook/worker.js) ──► GitHub Actions ──► site no ar
```

Os horários fixos continuam valendo como rede de segurança.

1. **Token do GitHub.** Em https://github.com/settings/personal-access-tokens/new crie um token *fine-grained*: em "Repository access", escolha só o repositório do site; em "Permissions → Repository permissions", dê **Contents: Read and write**. Anote a data de validade: quando vencer, o site volta a atualizar só nos horários fixos até você trocar o token no Worker.
2. **Senhas da ponte.** No PC:
   ```
   python scripts/strava_webhook.py preparar
   ```
   Ele grava duas senhas no `.env` e mostra o que vai no Worker.
3. **O Worker.** Crie uma conta grátis em https://dash.cloudflare.com. Em **Workers & Pages → Create → Worker**, dê um nome (por exemplo `strava-ponte`) e publique. Depois, em **Edit code**, troque tudo pelo conteúdo de `webhook/worker.js` e clique em **Deploy**. Em **Settings → Variables and Secrets**, crie `CAMINHO_SECRETO`, `STRAVA_VERIFY_TOKEN`, `STRAVA_ATHLETE_ID` e `GITHUB_REPO` (com os valores do passo 2) e `GITHUB_TOKEN` como **Secret**.
4. **Ligue o aviso do Strava** com o endereço do Worker:
   ```
   python scripts/strava_webhook.py criar https://strava-ponte.SEU-USUARIO.workers.dev/strava/CAMINHO_SECRETO
   ```
5. **Teste:** mude o título de uma atividade no Strava. Em **Actions** do GitHub aparece uma rodada nova e, em uns 3 minutos, o site mostra o título novo.

Para conferir ou desligar: `python scripts/strava_webhook.py ver` e `python scripts/strava_webhook.py apagar`. Se algo falhar, o Worker mostra o motivo em **Workers & Pages → strava-ponte → Logs**.

## Personalizar

**`config/perfil.json`**

| Campo | Para quê |
|---|---|
| `nome_site` | o nome grande da abertura e da aba; vazio usa seu nome do Strava |
| `titulo` | como o nome se divide em duas linhas; a segunda fica em destaque. Vazio, a última palavra desce |
| `nome_topo` | o nome curto do cabeçalho; vazio vira "Nome S." |
| `esporte_principal` | `corrida`, `pedal`, `natacao` ou `caminhada`: guia os destaques e as conquistas |
| `frase` | a frase da abertura, uma linha por item. Uma linha entre travessões (`"— assim —"`) fica em destaque, com traços dos lados |
| `fotos` | as duas fotos dos lados do título (no celular, ficam em cima), cada uma com `arquivo` (por exemplo `assets/img/eu.jpg`, com 1000 px de largura) e `descricao` (lida por quem usa leitor de tela). `grande` é opcional: uma versão com 1920 px que só telas largas baixam. Fotos em pé ficam melhor |
| `altimetria_referencia` | a montanha usada para comparar a subida: `nome`, `plural`, `altura_m`, `detalhe` e as coordenadas `lat` e `lng` do cume, que aparecem no mapa de relevo |
| `sobre` | o texto de apresentação, um parágrafo por item. `*assim*` fica em destaque; um parágrafo inteiro entre asteriscos vira a frase grande |
| `assinatura` | nome e cidade que fecham o texto "sobre"; vazio usa o nome do Strava e a cidade onde você mais treina |
| `provas_alvo` | o calendário da temporada (seção "Provas alvo"): `nome`, `data`, `cidade`, `distancia_km`, `prioridade` (`A` principal, `B` secundária, `C` treino), `meta`, `link`, `nota` e `plano: true` na prova que tem o plano de treino. Sem data marcada, use `previsao`: um mês (`"2027-07"`), um semestre (`"2027-S2"`) ou só o ano (`"2027"`). `busca` é um pedaço do nome que a prova costuma ter no Strava (por exemplo `"fogueira"`): o cartão mostra os seus tempos nas edições anteriores e, sem `distancia_km`, a distância da última. Depois da data (ou do período previsto), o tempo vem sozinho do treino do Strava |
| `provas` | provas que não estão no Strava (ou com o tempo oficial), cada uma com `nome`, `data` (`"2025-07-19"`), `tempo` (`"1:42:10"`), `distancia_km` e, se quiser, `strava_id` e `nota`. As marcadas como "Prova" no Strava entram sozinhas, na página Provas e na página principal. Nos recordes de meia maratona e maratona, o tempo da prova vale mesmo quando o GPS marcou um pouco menos que a distância oficial |
| `nao_sao_provas` | ids de treinos marcados como "Prova" no Strava que não devem aparecer como prova (o id é o número no fim do link do treino) |
| `conquistas` | conquistas que os números não mostram (pódio, recorde de clube...) |
| `meta_anual_km` | a meta de quilômetros do ano no esporte principal: um número (`2000`) ou um por ano (`{"2026": 1800, "2027": 2200}`). Vazio, a comparação usa o total do ano anterior |
| `ficha` | linhas a mais na ficha ao lado do "Sobre", cada uma com `rotulo` e `valor` (por exemplo `{"rotulo": "Clube", "valor": "Oceanthief RC"}`). As linhas de sempre (desde quando está no Strava, cidade, melhores tempos e provas) vêm sozinhas |
| `goatcounter` | o código da sua conta no [GoatCounter](https://www.goatcounter.com) (o que vem antes de `.goatcounter.com`). Liga o contador de visitas, que aparece no rodapé. Vazio, nada é contado |
| `saude` | `true` põe a página Saúde no menu. Ela só vai ao ar quando existe `data/saude.json` |
| `secoes` | para trocar o título de uma seção, como `{"recordes": "Meus tempos"}` (em português, traduzido pelo dicionário, ou `{"pt": "...", "en": "...", "es": "..."}`). Com `["Título", "frase"]`, a frase aparece embaixo do título |
| `links` | Instagram e perfil do Strava (o botão "Follow me on Strava" leva a ele) |
| `feito_por` | uma assinatura "Made by: ..." acima do botão do Strava; vazio, não aparece |
| `casa` | `{"lat": -23.5, "lng": -46.6}` se quiser fixar a "casa"; vazio, ela é calculada |
| `privacidade.cortar_inicio_fim_m` | quantos metros do começo e do fim de cada rota esconder, no mínimo (hoje 0: a rota sai inteira; sem o campo, 400) |
| `privacidade.cortar_variacao_m` | quanto esse corte pode crescer, num valor diferente para cada treino (hoje 0; sem o campo, 200, ou seja, de 400 a 600 m) |
| `privacidade.zona_raio_m` | o raio das zonas de privacidade (padrão 1000). Nada do que passa dentro delas aparece no site. Como no Strava, o centro de cada zona fica deslocado do lugar real, numa direção sorteada, para o buraco no mapa não apontar para o endereço |
| `privacidade.zonas_automaticas` | quantas zonas o site cria sozinho nos lugares de onde mais saem treinos (hoje 0; sem o campo, 1, que costuma ser a casa). Mais que 1 pode esconder parques e pistas, que também aparecem muito |
| `privacidade.zonas_extras` | outros lugares para esconder, como `[{"lat": -21.75, "lng": -43.35}]` (trabalho, casa de alguém) |
| `privacidade.ocultar_somente_seguidores` | `true` tira do site os treinos visíveis só para seguidores |

Depois de mudar a privacidade ou `nao_sao_provas`, rode `python scripts/sync_strava.py --so-gerar` para refazer os arquivos.

**The Final Hundred** (`final_hundred` no `perfil.json`): `numero`, `inicio` e `fim` (as datas da semana), `meta_km`, `link` (o regulamento), `plano_km` (sete números, de segunda a domingo) e `feito`, com `true` ou `false` para `inscricao`, `clube_strava`, `story_largada` e `story_chegada`, que acendem a lista "Para o 100 valer". Os km vêm sozinhos do Strava: contam corridas (rua, trilha, esteira), nunca caminhadas nem atividades inseridas à mão. Da inscrição até 3 dias depois do fim, o cartão da abertura troca a próxima prova pelo desafio. Para ver a página em outro momento, sem mudar nada no site: `final-hundred.html?agora=2026-12-17T15:00` (finge a data) ou `?semana=2026-10-26` (usa outra semana, com treinos de verdade).

**Tela de carregamento:** cada página começa com uma tela escura ("Carregando os treinos…", nos três idiomas), escrita no próprio HTML para aparecer antes de tudo. Ela sai sozinha quando o aviso `data-carregando` da página é trocado pelo conteúdo (ou por uma mensagem de erro); depois de 6 s avisa que a conexão está lenta e, em 15 s, sai de qualquer jeito. Uma página nova precisa do mesmo bloco e de um aviso com `data-carregando`.

**`config/plano.json`**: a prova (`nome`, `data`, `cidade`, `link`, `meta`, `meta_pace`; os dois últimos podem ficar de fora), os nomes das fases e as semanas. Com `"rascunho": true`, as semanas ficam escondidas: a página do plano avisa que ele está sendo montado, e a contagem regressiva continua na abertura. Cada semana tem `inicio` (sempre uma segunda-feira), `fase`, `km`, `foco` e `treinos`. Em cada treino, `dia` vai de 0 (segunda) a 6 (domingo) e `chave: true` marca o treino importante da semana.

**Cores:** ficam no começo de `assets/css/site.css`, em `--destaque` (tema escuro e tema claro).

**Prévia do link de cada treino:** o WhatsApp não roda JavaScript, então a prévia de um link sai das etiquetas do HTML. No workflow, `scripts/previas.py` cria `t/<id>.html` para cada treino: uma cópia da `atividade.html` com o nome, a distância, o tempo, o ritmo, o dia e a cidade nas etiquetas, e `<base href="../">` para os arquivos continuarem vindo da raiz. As páginas publicadas ganham `<meta name="previas">`, e aí os links do site passam a apontar para `t/<id>.html` (no computador, sem esse passo, continuam `atividade.html?id=...`, que também segue funcionando no site).

**Ícones e prévia de link:** `assets/img/compartilhar.jpg` (1200 × 630) é a imagem que aparece quando o link é colado no WhatsApp, Instagram ou X. `assets/img/icone-180.png`, `icone-192.png` e `icone-512.png` são o ícone de quem salva o site na tela inicial do celular, descritos em `assets/site.webmanifest`. `icone-strava.png` é o mesmo desenho para o app em https://www.strava.com/settings/api.

## Idiomas

O site existe em português, inglês e espanhol. A troca fica no botão de preferências do cabeçalho (o que mostra PT, EN ou ES), junto com km ou milhas e o tema escuro ou claro; as escolhas ficam guardadas no navegador. Na primeira visita, vale o idioma do navegador (português, inglês ou espanhol; qualquer outro abre em inglês). Para mandar um link já num idioma, acrescente `?lang=en` ou `?lang=es` ao endereço.

- **Textos do site** (títulos, botões, gráficos, dicas): ficam em `assets/js/traducoes.js`. A frase em português é a chave, seguida da versão em inglês e em espanhol. Marcadores como `{n}` ou `{data}` precisam aparecer nas três.
- **Os seus textos** no `perfil.json` e no `plano.json`: qualquer texto pode virar `{"pt": "...", "en": "...", "es": "..."}`, como já estão o `sobre` e as descrições das fotos. Um texto só em português é procurado no dicionário e, se não estiver lá, aparece em português nos três idiomas.
- **Os nomes dos treinos** vêm do Strava e ficam como você escreveu.

Depois de mudar textos, confira se nada ficou sem tradução:

```
python scripts/checar_traducoes.py
```

## Privacidade

- O site pede ao Strava só a permissão `activity:read`. Treinos marcados como "Só eu" e os trechos dentro das zonas de privacidade que você criar no próprio Strava nunca chegam aqui. Para esconder um lugar, o caminho mais simples é criar a zona lá.
- Desde 24/11/2026 as rotas saem inteiras, como vêm do Strava, inclusive perto de casa (antes, o site cortava de 400 a 600 m de cada ponta e escondia 1 km em volta da casa). Para voltar a esconder, mude os campos `privacidade` acima e rode `python scripts/sync_strava.py --so-gerar`; a página de cada treino passa a avisar quando a rota foi cortada.
- As cidades e os pontos do mapa geral são arredondados.

## Vídeo para LinkedIn e Instagram

A história "cada quilômetro, um ponto" também sai em vídeo, com um número grande e uma frase curta por capítulo. Precisa do Google Chrome e do ffmpeg (`winget install Gyan.FFmpeg`). Com os dados atualizados (`git pull`), rode:

```
node scripts/gravar_video.mjs --formato 45 --roteiro completo --lang pt --saida video.mp4
```

- `--formato`: `45` (4:5, 1080 × 1350, o feed do LinkedIn e do Instagram), `916` (9:16, 1080 × 1920, Reels e Stories) ou `11` (quadrado);
- `--roteiro`: `completo` (6 capítulos, 37 s) ou `curto` (rotas, quilômetros, meta e semanas, 26 s). A previsão da maratona fica só na página, não no vídeo;
- `--lang`: `pt`, `en` ou `es`.

Leva uns 2 minutos e não depende da velocidade do computador: a página `video.html` só anda um quadro quando o script pede, então cada quadro sai igual. Para ver o vídeo tocando antes de gravar, abra `video.html?formato=45&roteiro=completo` com o site servido localmente (`python -m http.server`). O tempo de cada capítulo fica no começo de `assets/js/video.js`. `video.html` não vai para o site publicado.

## Figuras para compartilhar

Na página de cada corrida e caminhada, o botão "Compartilhar" abre as métricas do treino em 23 figuras PNG de fundo transparente (1080 px de largura), no estilo das artes da Coros, para pôr por cima de uma foto: resumo, distância em destaque, resumo técnico, parciais, ritmo por km, altimetria e FC, curva de FC, zonas, rota com marcos, melhor trecho, melhores esforços, antes e agora (a edição anterior da prova ou os recordes batidos), cadência e potência, condições, dados do percurso, últimos 30 dias, rota pelo ritmo, rota e números, painel do percurso, rota vertical, esforço (o esforço relativo entre os treinos dos últimos 90 dias), splits por km e melhor km (estes dois no estilo das placas de transmissão de pista, na letra Barlow: a posição de cada km pelo ritmo e o mais rápido em verde). Cada figura só aparece quando o treino tem o que ela precisa.

- **Baixar** salva o PNG; **Copiar** põe na área de transferência (no iPhone, depois é só colar no story do Instagram); **Compartilhar** abre a folha do celular.
- A cor de destaque (verde-limão, laranja, creme, branco, amarelo ou âmbar), a grade técnica e a sombra ficam guardadas no navegador.
- A prévia pode ficar sobre uma foto escolhida na hora; a foto não sai do navegador e o PNG continua transparente.
- Uma figura nova pode entrar escondida, com `nova: true` em `assets/js/figuras.js`: ela só aparece com `?figuras=novas` no endereço do treino, até ser aprovada.

Os dados vêm do sync: a lista do Strava já traz esforço relativo, potência máxima e ponderada, energia, altitudes e temperatura (`re`, `wx`, `wp`, `kj`, `altx`, `altn`, `temp` no arquivo de cada treino), e as séries guardam também o tempo, a cadência e a potência (`t`, `cad`, `w`). As séries antigas dos treinos feitos com relógio são baixadas de novo aos poucos, dentro do limite de `--max-series` de cada rodada.

### Resumos do mês e do ano

Na página inicial, o botão "Compartilhar resumo" (ao lado das abas da Constância) abre oito modelos de resumo do mês e do ano no tamanho do story (1080 × 1920), em `assets/js/resumos.js`: ficha do período, retrato (a foto de ponta a ponta, desmanchando no fundo), constância (calendário do mês ou pontos do ano), duelo (os dois períodos frente a frente), curva acumulada, rotas (o desenho de cada treino do período), destaques (os melhores do período contra os do anterior) e ritmo (cada treino como um ponto, na posição do ritmo). Um modelo novo pode entrar com `nova: true`: só aparece com `?resumos=novos` no endereço.

- Os números são calculados na hora, com os treinos que já estão no site: acompanham cada atualização do Strava, sem passo extra.
- O mês é comparado com o mês anterior (janeiro com dezembro do ano anterior) e o ano com o ano anterior. Mês ou ano que ainda não acabou vai até hoje e é comparado com os mesmos dias do anterior (1 a 25 de novembro contra 1 a 25 de outubro); período fechado entra inteiro. Nada de projeção.
- Os dias antes do primeiro treino no Strava não contam, nem como descanso.
- As imagens não levam o nome do site nem o endereço.
- Escolhe-se o período, o esporte (corrida, caminhada ou tudo), a cor, a grade, o fundo (café ou transparente) e a foto do retrato (a do site, ou uma escolhida na hora, que não sai do navegador). Duelo e curva só aparecem quando existe período anterior.

## Página Saúde

`saude.html` mostra suplementos, peso, sono, FC de repouso e exames, só para quem tem a senha. O site e o repositório são públicos, então a senha não é uma tela na frente dos dados: os dados ficam cifrados (AES-256-GCM, com a chave tirada da senha por PBKDF2-SHA256, 600 mil rodadas) e só viram texto no navegador de quem digita a senha certa.

1. Escreva a senha no `.env`, numa linha `SAUDE_SENHA=uma frase de quatro palavras ou mais` (pelo menos 12 caracteres; o arquivo cifrado é público, então senha curta dá para adivinhar).
2. Ponha os dados em `data/local/saude.json` (essa pasta nunca vai para o GitHub).
3. Rode `node scripts/cifrar_saude.mjs`. Ele escreve `data/saude.json`, que é o que vai para o site.
4. Para pôr a página no menu, `"saude": true` no `perfil.json`.

Formato de `data/local/saude.json` (todas as listas podem ficar vazias; textos aceitam `{"pt", "en", "es"}`):

```json
{
  "atualizado": "2026-11-30",
  "suplementos": [{ "nome": "Creatina", "dose": "5 g", "quando": "no café da manhã", "para": "força", "desde": "2026-03", "obs": "" }],
  "peso": [{ "data": "2026-11-29", "kg": 70.4 }],
  "sono": [{ "data": "2026-11-29", "horas": 7.3 }],
  "fc_repouso": [{ "data": "2026-11-29", "bpm": 49 }],
  "exames": [{ "data": "2026-10-14", "lab": "Laboratório", "nome": "Ferritina", "valor": 62, "unidade": "ng/mL", "min": 30, "max": 400, "obs": "" }]
}
```

- **Sono, FC de repouso e peso da Garmin:** peça a exportação no Garmin Connect (Conta → Gerenciamento de dados → Exportar dados), descompacte numa pasta fora do GitHub e rode `python -I scripts/importar_garmin.py "pasta"` e depois `node scripts/cifrar_saude.mjs`. O importador junta por data com o que já estava em `data/local/saude.json`. O peso do perfil da Garmin não conta como pesagem (ali fica o valor de fábrica, 68,04 kg, e as correções de digitação): só entra o último, e só quando não há pesagem nenhuma.
- **Lembrar neste aparelho** guarda a chave (nunca a senha) no navegador, num formato que nem o próprio site consegue exportar. "Fechar" apaga.
- O sal fica o mesmo entre uma atualização e outra, para ninguém precisar digitar de novo só porque os dados mudaram. Ao trocar a senha, rode `node scripts/cifrar_saude.mjs --novo-sal`.
- A mesma senha vale para todo mundo: não dá para tirar o acesso de uma pessoa só. As versões antigas de `data/saude.json` continuam no histórico do GitHub e abrem com a senha que valia na época.

## Ver com dados de mentira

```
python scripts/gerar_demo.py
```

Cria uns 2.300 treinos falsos para testar o visual. A primeira sincronização de verdade apaga tudo.

## Créditos

Dados do [Strava](https://www.strava.com). Mapas © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright), com [Leaflet](https://leafletjs.com); relevo do [OpenTopoMap](https://opentopomap.org). Globos com [d3-geo](https://d3js.org/d3-geo) e o contorno dos continentes do [Natural Earth](https://www.naturalearthdata.com) (pacote world-atlas). Clima do [Open-Meteo](https://open-meteo.com). Cidades pelo Nominatim (OpenStreetMap). Fontes: [Forum](https://fonts.google.com/specimen/Forum) e [Manrope](https://fonts.google.com/specimen/Manrope). Visitas contadas pelo [GoatCounter](https://www.goatcounter.com), sem cookies.
