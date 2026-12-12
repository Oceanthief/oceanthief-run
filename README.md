# Meu Strava em números

Site pessoal com os treinos do Strava: recordes, treinos recentes, gráficos, calendário de constância, clima, mapa das rotas, equipamento e o plano para a próxima prova. Atualiza sozinho a cada treino registrado (com o aviso do Strava ligado) e, de qualquer forma, três vezes por dia.

São estas as páginas:

- `index.html`: a página principal. Os números da abertura são só de corrida (a linha de baixo soma caminhadas e os outros esportes); logo depois, "Comece aqui" mostra três cartões: o último treino, o treino de hoje no plano (ou a próxima prova, quando o plano não está publicado) e os recordes. O "Sobre" aparece curto, com "Ler mais". Os "Recentes" abrem na corrida, com o tempo por tipo de treino (leve, longão, limiar, intervalado, prova), e "Tudo" volta para todos os esportes. No celular, Números, Clima, Lugares e Equipamento começam fechados, com uma linha do que tem dentro e o botão "Abrir"; as listas compridas mostram as primeiras e um botão "Mostrar mais";
- `provas.html`: todas as provas, ano a ano, com as próximas no topo e a comparação com a edição anterior da mesma prova;
- `evolucao.html`: a evolução das marcas (cada recorde novo, por distância), a previsão para a prova principal (uma faixa provável e a conta pelo VDOT), as equivalências e os ritmos de treino pelo VDOT (Daniels), o ano contra o anterior, forma e fadiga (a carga de 42 e de 7 dias, a monotonia e a relação aguda:crônica), a intensidade mês a mês (o 80/20 pelo tempo nas zonas de FC), o desacoplamento dos longões (quanto a FC sobe para o mesmo ritmo no fim), o efeito do calor no ritmo, e ritmo, frequência cardíaca, distância por batimento e cadência mês a mês, com o resumo de cada ano. As contas ficam em `assets/js/analise.js` e as seções em `assets/js/evolucao-treino.js`;
- `pontos.html` ("O ano em pontos"): a história "cada quilômetro, um ponto", que anda com a rolagem. Os mesmos pontos, um por km corrido no ano, mudam de lugar em 7 capítulos: rotas, montes perto de onde foram corridos, a meta do ano (com a projeção até 31/12 pelo ritmo das últimas 8 semanas, a mesma conta da linha "fecha perto de" no quadro do ano da página inicial), as semanas (constância), os horários, o ritmo de cada km e, no ano corrente, a previsão para a prova principal numa corrida de 42 pontos contra a meta. A previsão usa a mesma conta da página Evolução (`assets/js/previsao.js`);
- `atividade.html?id=...`: cada treino, com mapa, altimetria, ritmo e frequência cardíaca ao longo do percurso, parciais e melhores trechos. Quando o treino bate um recorde pessoal (1 km, 3 km, 5 km, 10 km, 15 km, 20 km, meia, 30 km, maratona ou 50 km), um quadro logo abaixo do título mostra a marca nova, quanto melhorou e o recorde de antes, e a janela de compartilhar ganha a figura "Recorde pessoal". A conta é feita na sincronização (`marcas_pessoais` em `scripts/sync_strava.py`), só com as corridas do site, na ordem em que foram feitas. O 3 km, que o Strava não mede, sai da série de cada corrida com relógio e é conferido com os trechos do Strava (`tres_km`); uma corrida inteira de uns 3 km sem paradas longas também vale pelo tempo total. Com "teste de 3 km" no título ("Teste 3k", "teste de 3km" e "3 km test" também servem), a corrida de 2,9 a 3,2 km vale pelo tempo total mesmo com paradas ou inserida à mão, como o teste na esteira, e a página e a figura avisam que foi teste. Corridas inseridas à mão valem pelo tempo total na distância em que foram lançadas (`marcas_manuais`: 5 km, 10 km, 15 km, meia, maratona etc., de 0,5% a menos até 3% a mais; na meia e na maratona, a faixa das provas); o 3 km delas só com "teste" no título. Esses tempos entram também na tabela de recordes, na Evolução e nas Conquistas. O Final Hundred continua sem contar atividades inseridas à mão, como no regulamento. Nas corridas, a "Análise" mostra o tipo de treino, o tempo em cada zona de FC, as voltas do relógio (quando não são só as automáticas de 1 km) e a descrição escrita no Strava. No site publicado, cada treino também tem o seu endereço, `t/<id>.html` (veja "Prévia do link de cada treino");
- `plano.html`: o plano de treino, com contagem regressiva, o ritmo alvo de cada treino (pelo VDOT), a corrida do Strava que corresponde a cada um, a aderência e o calendário para assinar no celular (veja "O plano: alvos, aderência, calendário e relógio");
- `saude.html`: suplementos, peso, sono, FC de repouso e exames, fechados por senha (veja "Página Saúde");
- `final-hundred.html`: o desafio The Final Hundred (100 km de corrida de 14 a 20/12/2026, número 083), com contagem até a largada, a estrada até os 100 km, o dia a dia contra o plano, os marcos e o que falta para o desafio valer (veja "The Final Hundred");
- `404.html`: a página de endereço que não existe, nos três idiomas;
- `visitas.html`: escondida (fora do menu, do sitemap e dos buscadores), só para o dono do site. Mostra as visitas do GoatCounter (total, últimos 30 e 7 dias, por página, nos 40 treinos mais recentes), os cliques no "Follow me on Strava" (por página) e no "Compartilhar", um gerador de link com `?utm_source` e `?utm_campaign` (para saber se a visita veio do Instagram, do WhatsApp ou do Strava; aparece em "Campaigns" no GoatCounter) e o botão "Não contar este navegador". Os números do GoatCounter levam até 4 horas para mudar.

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
| `fotos` | as duas fotos dos lados do título (no celular, ficam em cima), cada uma com `arquivo` (por exemplo `assets/img/eu.jpg`, com 1000 px de largura) e `descricao` (lida por quem usa leitor de tela). `grande` é opcional: uma versão com 1920 px que só telas largas baixam. `webp` também: as versões WebP (bem mais leves) que `python scripts/fotos_webp.py` grava ao lado da foto, com as larguras (`{"1000": "...", "1440": "...", "1920": "..."}`); o script mostra o que pôr aqui. Com `webp`, o navegador baixa o WebP e o JPG fica de reserva. Fotos em pé ficam melhor |
| `altimetria_referencia` | a montanha usada para comparar a subida: `nome`, `plural`, `altura_m`, `detalhe` e as coordenadas `lat` e `lng` do cume, que aparecem no mapa de relevo |
| `sobre` | o texto de apresentação, um parágrafo por item. `*assim*` fica em destaque; um parágrafo inteiro entre asteriscos vira a frase grande |
| `assinatura` | nome e cidade que fecham o texto "sobre"; vazio usa o nome do Strava e a cidade onde você mais treina |
| `provas_alvo` | o calendário da temporada (seção "Provas alvo"): `nome`, `data`, `cidade`, `distancia_km`, `prioridade` (`A` principal, `B` secundária, `C` treino), `meta`, `link`, `nota` e `plano: true` na prova que tem o plano de treino. Sem data marcada, use `previsao`: um mês (`"2027-07"`), um semestre (`"2027-S2"`) ou só o ano (`"2027"`). `busca` é um pedaço do nome que a prova costuma ter no Strava (por exemplo `"fogueira"`): o cartão mostra os seus tempos nas edições anteriores e, sem `distancia_km`, a distância da última. Depois da data (ou do período previsto), o tempo vem sozinho do treino do Strava |
| `provas` | provas que não estão no Strava (ou com o tempo oficial), cada uma com `nome`, `data` (`"2025-07-19"`), `tempo` (`"1:42:10"`), `distancia_km` e, se quiser, `strava_id` e `nota`. As marcadas como "Prova" no Strava entram sozinhas, na página Provas e na página principal. Nos recordes de meia maratona e maratona, o tempo da prova vale mesmo quando o GPS marcou um pouco menos que a distância oficial |
| `nao_sao_provas` | ids de treinos marcados como "Prova" no Strava que não devem aparecer como prova (o id é o número no fim do link do treino) |
| `conquistas` | conquistas que os números não mostram (pódio, recorde de clube...) |
| `meta_anual_km` | a meta de quilômetros do ano no esporte principal: um número (`2000`) ou um por ano (`{"2026": 1800, "2027": 2200}`). Vazio, a comparação usa o total do ano anterior |
| `ficha` | linhas a mais na ficha ao lado do "Sobre", cada uma com `rotulo` e `valor` (por exemplo `{"rotulo": "Clube", "valor": "Oceanthief RC"}`). As linhas de sempre (desde quando está no Strava, cidade, melhores tempos e provas) vêm sozinhas |
| `goatcounter` | o código da sua conta no [GoatCounter](https://www.goatcounter.com) (o que vem antes de `.goatcounter.com`). Liga o contador de visitas (sem cookies). Cada treino conta como `t/<id>.html`, venha de onde vier, e o endereço contado fica sem `?lang` e sem `?utm_`. Vazio, nada é contado |
| `visitas_a_partir_de` | o total de visitas a partir do qual o número aparece no rodapé (padrão 1000; um número pequeno diz pouco). Os números ficam sempre na página `visitas.html` |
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

**`config/plano.json`**: a prova (`nome`, `data`, `cidade`, `link`, `meta`, `meta_pace`; os dois últimos podem ficar de fora), os nomes das fases e as semanas. Com `"rascunho": true`, as semanas ficam escondidas: a página do plano avisa que ele está sendo montado, e a contagem regressiva continua na abertura. Cada semana tem `inicio` (sempre uma segunda-feira), `fase`, `km`, `foco` e `treinos`. Em cada treino, `dia` vai de 0 (segunda) a 6 (domingo) e `chave: true` marca o treino importante da semana. Dois campos opcionais: `tipo` (`leve`, `regenerativo`, `longao`, `maratona`, `limiar`, `intervalado`, `fartlek`, `subidas` ou `prova`), quando o título não deixa claro, e `alvo` (`"4:40"` ou `"4:30-4:40"`, em min/km), que vale mais que a conta pelo VDOT. Para ver o plano em rascunho sem publicar: `plano.html?rascunho=ver`.

**Cores:** ficam no começo de `assets/css/site.css`, em `--destaque` (tema escuro e tema claro).

**Prévia do link de cada treino:** o WhatsApp não roda JavaScript, então a prévia de um link sai das etiquetas do HTML. No workflow, `scripts/previas.py` cria `t/<id>.html` para cada treino: uma cópia da `atividade.html` com o nome, a distância, o tempo, o ritmo, o dia e a cidade nas etiquetas, e `<base href="../">` para os arquivos continuarem vindo da raiz. As páginas publicadas ganham `<meta name="previas">`, e aí os links do site passam a apontar para `t/<id>.html` (no computador, sem esse passo, continuam `atividade.html?id=...`, que também segue funcionando no site). Cada página dessas tem também a sua imagem de prévia, `og/<id>.jpg` (1200 × 630, com a rota e os números), desenhada por `scripts/imagens_previa.py` (Pillow, com as letras Forum e Manrope de `scripts/fontes/`); o workflow guarda as imagens em cache e só desenha as dos treinos novos ou mudados. No fim, `previas.py` grava o `sitemap.xml` (as páginas da raiz e as de cada treino) e o `robots.txt`; eles só ajudam de verdade com o site cadastrado no Google Search Console ou com domínio próprio.

**Endereço da API do Strava:** o Strava avisou que a API sai de `https://www.strava.com/api/v3` e vai para `https://api-v3.strava.com`, que passa a existir em 04/01/2027; o antigo continua valendo, sem data para acabar. `scripts/strava_api.py` cuida disso sozinho: até 03/01/2027 usa o antigo; a partir de 04/01/2027 tenta o novo e, se ele não responder, volta para o antigo e avisa no registro da rodada. Para forçar um endereço, crie o segredo `STRAVA_API` no GitHub (ou a linha `STRAVA_API=` no `.env`). O login (`/oauth/token`) não muda.

**Ícones e prévia de link:** `assets/img/compartilhar.jpg` (1200 × 630) é a imagem que aparece quando o link é colado no WhatsApp, Instagram ou X. `assets/img/icone-180.png`, `icone-192.png` e `icone-512.png` são o ícone de quem salva o site na tela inicial do celular, descritos em `assets/site.webmanifest`. `icone-strava.png` é o mesmo desenho para o app em https://www.strava.com/settings/api.

## O plano: alvos, aderência, calendário e relógio

A página do plano junta o `config/plano.json` com os treinos do Strava. As contas ficam em `assets/js/treinos-plano.js` (a página) e, iguais, em `scripts/plano_comum.py` (o calendário e o relógio): mudou uma regra, mude as duas.

- **Tipo de cada treino:** vem de `tipo` no plano ou do título ("Rodagem leve", "Regenerativo", "Longão de 20 km", "Tempo run 3x3 km", "5x1600 m no ritmo de meia", "3x5 km no ritmo de maratona", "Fartlek...", "Subidas...", a prova). Título desconhecido vira rodagem leve.
- **Ritmo alvo:** sai do VDOT (o "VO2máx de desempenho" de Jack Daniels), calculado com a melhor marca de 5 km para cima dos últimos 12 meses (`assets/js/analise.js`). Leve: a faixa de Daniels; regenerativo: 15 a 30 s mais lento que o leve; longão: leve; ritmo de maratona e limiar: 5 s para cada lado; "no ritmo de meia" e "no ritmo de 10K": o ritmo equivalente dessas distâncias; tiros e fartlek: o ritmo de intervalado; subidas: pelo esforço; a prova: `meta_pace`. A zona de frequência cardíaca (as zonas do Strava) aparece ao lado. Uma marca nova muda o VDOT e os alvos; as semanas que já passaram ficam com o alvo da época.
- **O que foi feito:** cada treino é casado com uma corrida da mesma semana (segunda a domingo): primeiro a do mesmo dia; se o dia foi trocado, outra corrida da semana que combine com o tipo e tenha pelo menos metade da distância. Cada corrida serve a um treino só. A situação: feito, trocado (feito em outro dia), parcial (menos de 80% da distância), perdido (o dia passou sem corrida), hoje. Corridas que não casaram aparecem como "fora do plano".
- **Aderência:** km corridos contra o planejado até hoje (dias que ainda não chegaram não contam), treinos-chave feitos e, quando o relógio manda as voltas (`voltas` no arquivo de cada treino), o tempo no ritmo alvo: a parte do tempo de qualidade dos treinos-chave com o ritmo da volta a até 10 s/km do alvo.
- **Hoje:** com a data dentro do plano, um quadro no topo mostra o treino do dia (ou o descanso e o próximo treino). A página inicial pode usar `treinoDeHoje` do mesmo arquivo.
- **Conferir antes de abril:** `plano.html?rascunho=ver&hoje=2026-12-09&inicio=2026-09-07` finge a data de hoje (`hoje`) e desloca o plano inteiro para começar em outra segunda (`inicio`), casando com corridas que já existem. Nada muda no site.

**Calendário do celular.** O workflow escreve `plano.ics` (`scripts/plano_ics.py`), e o botão "Assinar no calendário do celular", no fim da página do plano, abre o endereço `webcal://` dele: no iPhone, o Calendário pergunta se quer assinar; no Android, o link do Google Agenda faz o mesmo. Cada treino vira um evento de dia inteiro ("Rodagem leve · 9 km"), com o ritmo alvo, a zona de FC, o detalhe e o foco da semana na descrição. Os alvos são calculados na hora, a cada rodada, com o VDOT do momento (nada fica guardado); quando o plano muda, a agenda se atualiza sozinha, no tempo do aplicativo (o Google pode levar horas). Com `"rascunho": true`, o calendário sai com "(rascunho)" no nome. Para ver o arquivo no computador: `python scripts/plano_ics.py pasta`.

### Treinos no relógio (intervals.icu e Garmin)

O workflow também manda os treinos dos próximos 14 dias para o [intervals.icu](https://intervals.icu) (`scripts/intervals_icu.py`), que os passa ao Garmin Connect e ao Forerunner 165: aquecimento, tiros, trotes e desaquecimento, cada passo com o ritmo alvo, e o relógio avisa quando sai da faixa. O Garmin recebe só os próximos 7 dias; os outros entram conforme a semana anda. Uma vez só:

1. **Conta.** Crie uma conta grátis em https://intervals.icu (dá para entrar com o Strava).
2. **Garmin.** Em **Settings**, na caixa do **Garmin Connect**, conecte a conta da Garmin e marque **Upload planned workouts** (enviar treinos planejados). Deixe o filtro de tipos vazio ou só com corrida: um filtro com "Not" chegou a bloquear todos os treinos.
3. **Limiar de ritmo.** Em **Settings**, na parte da corrida (**Run**), preencha **Threshold pace** com o ritmo de limiar que a página do plano mostra em "Ritmos de treino" (hoje, 4:12 /km). Sem ele, o intervals.icu manda os passos ao relógio sem o alvo de ritmo.
4. **Chave.** Em **Settings → Developer Settings** (perto do fim da página), gere a **API key** e anote também o **Athlete ID** (algo como `i123456`).
5. **Segredos do GitHub.** No repositório, em **Settings → Secrets and variables → Actions → New repository secret**, crie `INTERVALS_API_KEY` (a chave) e `INTERVALS_ATHLETE_ID` (o id; `0` também serve).
6. **Teste.** Em **Actions → Atualizar com o Strava → Run workflow**. O passo "Treinos no relógio (intervals.icu)" diz quantos treinos criou, atualizou ou apagou. Os treinos aparecem no calendário do intervals.icu, depois no do Garmin Connect e, ao sincronizar o relógio, no calendário do Forerunner (Treino → Calendário).

Como funciona: cada treino vai com um código fixo (`oceanthief-plano-` + data + posição no dia). A cada rodada, o script cria o que falta, atualiza o que mudou (um título, um alvo novo pelo VDOT) e apaga o que ele mesmo criou e saiu do plano; treinos criados à mão no intervals.icu nunca são tocados. Sem os segredos, o passo só avisa e segue; uma falha do intervals.icu nunca impede a publicação do site. O plano em rascunho também vai: quem liga o envio são os segredos. Para ver o que seria mandado, sem chave e sem enviar nada: `python scripts/intervals_icu.py --dry-run --hoje 2027-05-10`.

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

Na página de cada corrida e caminhada, o botão "Compartilhar" abre as métricas do treino em 32 figuras PNG de fundo transparente (1080 px de largura), no estilo das artes da Coros, para pôr por cima de uma foto: resumo, distância em destaque, resumo técnico, parciais, ritmo por km, altimetria e FC, curva de FC, zonas, rota com marcos, melhor trecho, melhores esforços, antes e agora (a edição anterior da prova ou os recordes batidos), cadência e potência, condições, dados do percurso, últimos 30 dias, rota pelo ritmo, rota e números, painel do percurso, rota vertical, esforço (o esforço relativo entre os treinos dos últimos 90 dias), splits por km e melhor km (estes dois no estilo das placas de transmissão de pista, na letra Barlow: a posição de cada km pelo ritmo e o mais rápido em verde). Nove figuras leem o treino em vez de só mostrar números: tiros (as voltas rápidas do intervalado), mesmo percurso (contra a última vez na mesma rota), base (a corrida contra os treinos parecidos), ranking (a posição entre as corridas da mesma distância), ritmo ajustado pela subida (GAP), a semana do treino, "hoje eu faria" (os tempos equivalentes pelo VDOT), o 80/20 do mês e forma e fadiga. Cada figura só aparece quando o treino tem o que ela precisa.

- **Rota animada (vídeo):** um cartão a mais, logo depois de "Rota e números", grava um vídeo de 8 s da rota se desenhando, com a distância, o tempo e a subida subindo junto (`assets/js/rota-animada.js`). Só grava quando se clica em "Gravar o vídeo", e leva os mesmos 8 s (deixe a aba aberta). Sai em MP4 (o que o Instagram aceita) no Chrome, no Edge e no Safari recentes, e em WebM nos outros. Usa o formato escolhido (o "Original" vira story 9:16), a cor e, se houver, a foto de fundo. O mapa da página do treino não muda.

- **Baixar** salva o PNG; **Copiar** põe na área de transferência (no iPhone, depois é só colar no story do Instagram); **Compartilhar** abre a folha do celular.
- A cor de destaque (verde-limão, laranja, creme, branco, amarelo ou âmbar), a grade técnica e a sombra ficam guardadas no navegador.
- A prévia pode ficar sobre uma foto escolhida na hora; a foto não sai do navegador e o PNG continua transparente.
- Uma figura nova pode entrar escondida, com `nova: true` em `assets/js/figuras.js`: ela só aparece com `?figuras=novas` no endereço do treino, até ser aprovada.

Os dados vêm do sync: a lista do Strava já traz esforço relativo, potência máxima e ponderada, energia, altitudes e temperatura (`re`, `wx`, `wp`, `kj`, `altx`, `altn`, `temp` no arquivo de cada treino), e as séries guardam também o tempo, a cadência e a potência (`t`, `cad`, `w`). O arquivo de cada treino traz ainda as voltas do relógio (`voltas`) e a descrição do Strava (`desc`); na lista do site, cada corrida tem o tipo de treino (`tp`: `leve`, `longao`, `limiar`, `intervalado` ou `prova`), o tempo em cada zona de FC (`z`) e, nas de 40 minutos ou mais que não são tiros, o desacoplamento em % (`dc`). As séries antigas dos treinos feitos com relógio são baixadas de novo aos poucos, dentro do limite de `--max-series` de cada rodada.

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
