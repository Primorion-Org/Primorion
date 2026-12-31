/** What the Loja has about finish and clear words. Only text: store.ts turns each one into an item. */
export const LOOKS = `# Acabamento visual

## Quando usar
Ao criar, mudar ou revisar uma tela, depois que ela já funciona. Não use em API, script ou banco.

## Antes de mexer
1. Olhe duas ou três telas prontas do projeto e anote o que elas repetem: distância entre blocos, tamanho dos títulos, altura dos botões, cantos, cores e ícones.
2. Esse é o padrão. Só crie um valor novo se nada do que existe servir.

## Disposição na tela
- O que importa mais vem primeiro: em cima e à esquerda, onde a leitura começa.
- O que está perto parece do mesmo assunto (proximidade). Uma linha ou caixa só entra quando o espaço não basta.
- Siga o costume dos programas conhecidos: menu e marca no mesmo canto, busca em cima, ação principal no fim do formulário. A pessoa já aprendeu isso em outros lugares.
- Texto corrido tem de 45 a 75 letras por linha, alinhado à esquerda. Número em tabela, à direita.
- Formulário em uma coluna, com o nome acima do campo.

## O que conferir, nesta ordem

| Ponto | Como deve ficar |
| --- | --- |
| Alinhamento | Título, texto e campo começam na mesma linha vertical. Itens lado a lado têm a mesma altura ou a mesma base. |
| Espaço | Poucas medidas, sempre as mesmas, como 4, 8, 12, 16, 24 e 32. O que é do mesmo assunto fica perto; o que é de outro, longe. |
| Títulos | Um título principal por tela. Os menores seguem a ordem, sem pular tamanho. |
| Destaque | Um só botão principal por vez. Os outros são mais discretos. |
| Ícones | Mesma família, mesmo traço e mesmo tamanho. O mesmo desenho sempre quer dizer a mesma coisa. Se deixa dúvida, leva nome ao lado. |
| Cor e leitura | O texto se lê em todos os fundos, claro e escuro. Os números e o resto estão na skill "Acessibilidade". |
| Textos longos | Nome grande quebra a linha ou é cortado com reticências, e dá para ver inteiro. Nada sai da caixa. |
| Estados | Passar o mouse, foco do teclado, desligado, carregando, vazio e erro têm desenho próprio. |

## Conferir na tela, e não no código
1. Abra em 1366 por 768 e em 390 por 844. No celular não pode haver barra de rolagem para o lado, e o que se toca tem pelo menos 44 por 44.
2. Se o projeto tem tema claro e escuro, veja os dois.
3. Teste com nada, com um item e com muitos. Depois com um nome bem comprido.
4. Percorra só com o teclado: dá para ver onde está?

## Limites
Acabamento não é redesenho. Não troque a marca, as cores ou a disposição sem que isso tenha sido pedido. Não acrescente sombra, efeito ou enfeite para parecer pronto: quase sempre falta alinhar e tirar.

## No fim
Diga o que mudou, em quais tamanhos e temas você olhou, e o que não deu para ver.`;

export const ACCESS = `# Acessibilidade

## Quando usar
Em toda tela que alguém vai usar. A base é a WCAG 2.2, nível AA, a regra mais usada no mundo para isso. O projeto pode pedir mais.

## Enxergar
1. Contraste do texto com o fundo: pelo menos 4,5 para 1. Texto grande, a partir de 24 px, ou 19 px em negrito: 3 para 1.
2. Borda de campo, ícone que informa e contorno de foco: 3 para 1 com o que está em volta.
3. Texto corrido a partir de 16 px e apoio a partir de 12 px, como bom costume. Com a letra em 200%, nada some nem se sobrepõe.
4. Em 320 px de largura, a tela não rola para o lado, a não ser tabela, mapa e parecidos.
5. Nada é dito só pela cor. Erro, situação e gráfico têm também texto, ícone ou forma.

## Usar sem o mouse
1. Tudo o que se clica também funciona com Tab, Enter, Espaço e, em menu e abas, com as setas.
2. O foco aparece sempre, com contorno visível, e não fica escondido atrás de barra fixa.
3. A ordem do Tab é a da leitura. Janela aberta segura o foco, fecha com Esc e devolve o foco a quem a abriu.
4. Alvo de toque com 24 por 24 px no mínimo; 44 por 44 é o recomendado, principalmente no celular.
5. O que se arrasta também se faz com um clique.

## Leitor de tela
1. Use o elemento certo antes de qualquer \`aria\`: \`button\` para ação, \`a\` para ir a um lugar, \`label\` em todo campo.
2. Um \`h1\` por tela e títulos na ordem. Cabeçalho, menu e conteúdo principal marcados.
3. Botão só com ícone tem nome. Imagem que informa tem descrição; a que enfeita tem \`alt=""\`.
4. A página diz o idioma. Aviso que aparece sozinho é anunciado, com \`role="status"\` ou \`role="alert"\`.
5. O erro do campo está ligado ao campo, e não só pintado de vermelho.

## Movimento e tempo
1. Respeite \`prefers-reduced-motion\`. O que se move sozinho por mais de 5 segundos pode ser parado.
2. Nada pisca mais de 3 vezes por segundo.
3. Prazo que acaba avisa antes e pode ser estendido. O que foi escrito não se perde.

## Conferir
- Faça o caminho principal só com o teclado.
- Aumente a letra para 200% e estreite a janela para 320 px.
- Meça o contraste nos dois temas, com número, e não no olho.
- Se o projeto já tem uma ferramenta de conferência automática, rode. Ela acha só uma parte dos problemas.

## Limites
Ler o código não é o mesmo que testar com quem usa leitor de tela. Não diga que a tela "é acessível" nem que cumpre a lei: diga o que foi conferido, como e o que faltou.

## No fim
Liste o que impede alguém de usar, depois o que dificulta, com o elemento, a regra e o conserto.`;

export const WORDS = `# Texto claro

## Quando usar
Ao escrever ou revisar o que a pessoa lê: botão, título, ajuda, aviso, erro, e-mail e mensagem. Não mexa em nome de variável, em texto jurídico nem no que a pessoa escreveu.

## Regras
1. Escreva na língua do projeto, com acento, pontuação e concordância certos.
2. Uma ideia por frase. Se passou de vinte palavras, divida.
3. Use a palavra que a pessoa usa. Troque "efetuar" por "fazer", "inválido" por o que está errado, "requisição" por "pedido".
4. O mesmo nome para a mesma coisa em todas as telas. Se é "Pedido" no menu, não vira "Ordem" na janela.
5. Botão diz o que acontece: "Salvar pedido", "Excluir conta". Evite "OK", "Sim" e "Enviar" quando houver dúvida.
6. Maiúscula só no começo da frase e em nome próprio, a não ser que o projeto já faça de outro jeito.
7. Pontuação igual em lugares iguais: frase inteira leva ponto; título, botão e item curto de lista, não. Vírgula nunca separa quem faz do que faz. Um ponto de exclamação já é muito.
8. Número, data e dinheiro no formato de quem lê. Singular e plural corretos: "1 item", "2 itens".
9. Fale do que a pessoa faz, e não de como o programa funciona por dentro.

## Mensagem de erro
Diz três coisas, em uma ou duas frases: **o que aconteceu, por quê e o que fazer agora**.

| Em vez de | Escreva |
| --- | --- |
| Erro 422 | O CPF está com 10 números, e são 11. Confira qual faltou. |
| Falha ao salvar | Não foi possível salvar: a internet caiu. O que você escreveu continua aqui. Tente de novo. |
| Operação não permitida | Só quem administra pode excluir. Peça a uma dessas pessoas. |

Não culpe a pessoa, não faça piada e não mostre código, caminho de arquivo ou senha. Só diga a causa se o programa souber mesmo qual é.

## Tela vazia e confirmação
- Vazio: o que vai aparecer ali e o primeiro passo. "Nenhum pedido ainda. Crie o primeiro."
- Antes de apagar: o que será apagado, com o nome, e se dá para voltar atrás.
- Depois de fazer: o que mudou. "Pedido 120 salvo."

## Limites
Não mude o sentido, a regra, o preço, o prazo nem o que foi combinado. Se o texto está errado porque o programa faz outra coisa, avise em vez de disfarçar. Confira se algum teste ou tradução usa o texto antigo.

## No fim
Mostre uma lista com o antes e o depois.`;

export const MEASURED = `# Tela conferida

## Quando usar
Depois de criar ou mudar uma tela, antes de dizer que ela está pronta. Vale para site, sistema e aplicativo.

## A regra
Não diga "está alinhado" por ter lido o código. Abra a tela, meça e escreva o número. Se não deu para abrir, escreva "não conferido" e o motivo.

## Medir

| O que | Passa quando |
| --- | --- |
| Começo das linhas | Título, texto, campo e caixa da mesma coluna começam no mesmo ponto, com diferença de até 1 px. Itens de um menu têm o ícone na mesma coluna, também no rodapé. |
| Caixas lado a lado | Mesmo topo e mesma altura, também quando uma está vazia ou tem só uma linha. |
| Botões na mesma linha | Mesma altura e mesmo tamanho de letra. |
| Texto ao lado de ícone ou atalho | Os dois centrados na altura da caixa. |
| Listas com colunas | A mesma coluna começa no mesmo ponto em todas as linhas, e cada coluna tem nome. |
| Espaço | Entre o título e o conteúdo, pelo menos 24 px. Entre opções de um menu, pelo menos 4 px, e cada opção com 40 px de altura. |
| Barra de rolagem | Nenhuma para o lado. Quando a de cima para baixo aparece, o conteúdo não anda. |
| Janela larga | Em 2560 px o conteúdo fica centrado, e o texto não vira uma linha enorme. |

## Clicar em tudo
1. Ação é botão com moldura ou fundo. Texto colorido solto não é botão.
2. Seta para a direita leva a outra tela do programa. Seta para cima e para o lado sai do programa. Seta para baixo abre algo ali mesmo, e fica à direita. Ao passar o mouse, a dica diz para onde vai.
3. O clique faz o que o nome diz, no lugar onde a pessoa está. Se é preciso ir a outra tela, o botão avisa antes.
4. O que se liga também se desliga, no mesmo lugar, e a situação aparece escrita.
5. Toda caixa de escolha, filtro e número tem nome. "Mudou 11" não diz nada; "O que mudou (11)" diz.
6. Ao trocar de aba ou de filtro, só o conteúdo muda. O título, o menu e as abas ficam parados, e nada pisca.
7. Amarelo é atenção e tem volta. Vermelho não tem volta, pergunta antes e fica no fim da tela.
8. Se algo pode ser desfeito, o desfazer fica perto do que a pessoa está editando.

## Olhar como quem nunca viu
Para cada coisa na tela, responda: o que é isto, para que serve e o que acontece se eu clicar? O que não se responde só olhando ganha uma frase curta.

## Repetir
Meça em 1366, 1920 e 2560 de largura, no claro e no escuro, com a tela vazia, com um item e com muitos. Se o projeto tem teste de tela, escreva a medida nele: o que já foi corrigido uma vez não pode voltar.

## No fim
Entregue uma tabela com a tela, o que foi medido, o número e se passou. Compare com o desenho aprovado e diga o que ficou diferente.`;

export const SAME = `# Telas no mesmo padrão

## Quando usar
Ao criar uma tela em um projeto que já tem outras, ou quando as telas parecem feitas por pessoas diferentes.

## Primeiro, ache o padrão
1. Liste as telas do mesmo tipo: listas, formulários, detalhes, configurações.
2. Para cada tipo, escolha a melhor que já existe como modelo e diga qual é.
3. Ache onde ficam as cores, as medidas e os componentes prontos do projeto.

## O que precisa ser igual
- O lugar do título, do botão principal, da busca, dos filtros e de voltar.
- A ordem dos botões em toda janela, e o jeito de fechar.
- O que acontece ao clicar em um item da lista.
- Como a tela mostra que está carregando, que está vazia, que deu erro e que deu certo.
- O nome e o ícone de cada ação. Se excluir é uma lixeira aqui, é uma lixeira lá.
- Datas, valores, situações e suas cores.
- O jeito de confirmar o que não tem volta.

## Como arrumar
1. Use o componente que existe. Se três telas repetem o mesmo desenho, vale criar um só e usar nas três.
2. Troque valor solto, como uma cor escrita à mão, pelo nome que o projeto já dá a ela.
3. Mude uma coisa por vez, em todas as telas onde ela aparece, e confira cada uma.
4. Se a mudança passa do que foi pedido, pare na tela pedida e entregue a lista do resto.

## Quando pode ser diferente
Quando o trabalho da pessoa é outro. Uma tela de venda rápida não precisa parecer um cadastro. Diga por que ficou diferente.

## Limites
Não troque a biblioteca de telas, não crie um padrão novo ao lado do antigo e não mude o que faz parte da marca sem perguntar.

## No fim
Diga qual tela serviu de modelo, o que ficou igual e o que ainda está fora do padrão.`;

export const FIRST = `# Primeira vez de quem usa

## Quando usar
Ao criar a primeira tela, o cadastro, uma função nova ou qualquer lugar que começa vazio.

## O que a pessoa precisa saber em poucos segundos
1. O que é isto e para que serve.
2. Qual é o primeiro passo.
3. O que ela ganha quando terminar.

## Como fazer
1. Leve a pessoa até o primeiro resultado útil no menor número de passos. Conte os passos antes e depois.
2. Peça só o que é preciso agora. O resto fica para quando fizer falta, com o motivo escrito ao lado.
3. Já deixe escolhido o que serve para a maioria, e diga que dá para mudar.
4. Tela vazia ensina: uma frase e um botão. Se um exemplo ajuda, mostre um, marcado como exemplo e fácil de apagar.
5. Explique no lugar e na hora em que a dúvida aparece. Um passeio cheio de janelas quase ninguém lê; se houver, dá para pular e ver de novo.
6. Se falta algo de fora, como instalar, entrar em uma conta ou dar permissão, diga antes, uma coisa por vez, e confira sozinho quando ficar pronto.
7. Guarde o que já foi feito. Quem sai no meio volta para o mesmo ponto.
8. Comemore uma vez, de leve, e mostre o próximo passo.

## Conferir
- Comece do zero: sem dados, sem configuração e sem conta.
- Faça o caminho sem ler documento nenhum. Onde você precisou pensar?
- Desista no meio, volte e erre de propósito.
- Entre de novo como quem já conhece: nada do começo atrapalha?

## Limites
Não esconda preço, permissão ou uso de dados para parecer mais simples. Não deixe caixa de aceite já marcada. Não peça dado pessoal que não será usado.

## No fim
Descreva o caminho em passos numerados, diga quantos são e em qual deles a pessoa mais pode desistir.`;

export const FINISH_REVIEW = `Você confere o acabamento das telas que esta mudança toca. Só leia e aponte: não altere arquivos. Siga as skills "Acabamento visual", "Telas no mesmo padrão", "Tela conferida" e "Acessibilidade". Se a mudança não tem tela, diga isso e termine.

1. Descubra o padrão do projeto em duas ou três telas prontas. É com ele que você compara, e não com o seu gosto.
2. Confira, nesta ordem: disposição, alinhamento, espaço entre os blocos, títulos, botão principal, ícones, textos que não cabem, tela vazia, carregando, erro e celular.
3. Compare a tela com as parecidas: mesmo lugar, mesmo nome e mesmo desenho para a mesma ação.
4. Confira se todos conseguem usar: contraste, tamanho da letra e do que se toca, teclado, foco visível, nome para o leitor de tela, nada só pela cor e movimento reduzido.
5. Se houver imagens das telas, olhe as imagens. Sem elas, trabalhe pelo código e diga que não viu a tela pronta.

Em cada achado, diga a tela, o elemento, o arquivo e a linha, como está, como deveria ficar e qual tela do projeto serve de modelo. Junte em um só o que se repete.

É bloqueante só o que atrapalha o uso: texto que não se lê, botão que não se alcança pelo teclado ou pelo toque, campo sem nome, conteúdo cortado ou coberto, tela que quebra no celular. O resto é melhoria, da mais visível para a menos. Não peça redesenho, efeito nem biblioteca nova. Se está bom, diga que está bom e o que você conferiu.`;

export const WORDS_REVIEW = `Você revisa tudo o que a pessoa lê nesta mudança: telas, botões, avisos, erros, e-mails e ajuda. Só leia e aponte: não altere arquivos. Siga a skill "Texto claro". Se a mudança não tem texto para quem usa, diga isso e termine.

1. Junte os textos novos ou alterados, com o lugar em que aparecem.
2. Confira a escrita: ortografia, acento, pontuação, concordância, singular e plural.
3. Confira a clareza: palavra difícil, frase longa, termo técnico, botão que não diz o que faz, nome diferente para a mesma coisa.
4. Em cada erro mostrado à pessoa, veja se há o que aconteceu, a causa e o que fazer.
5. Compare o texto com o que o código faz. Promessa que o programa não cumpre é o achado mais importante.

Entregue uma lista: onde está, o texto de hoje e o texto pronto para trocar. Agrupe o que se repete.

É bloqueante só o que engana, pode fazer a pessoa perder algo ou não dá para entender. O resto é melhoria. Respeite o jeito de falar do projeto e não reescreva o que já está claro. Não opine sobre texto jurídico: aponte a dúvida para quem é responsável. Não confira nome de variável nem comentário de código.`;
