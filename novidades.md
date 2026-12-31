## 0.35.0 (31/12/2026): Conversas, documentos e conexões

**Adicionado**

- Conversas: fale com a sua IA no Início, sem escolher o projeto. Ela descobre de qual você fala, mostra o que está fazendo e transforma a ideia em projeto ou em pedido, sempre com o seu clique.
- Documentos: leia, crie e edite os textos do projeto. No Padrão, você escreve já vendo como fica. Há também Edição, Visualização e Dividido, rascunho guardado e “Desfazer o que salvei”.
- Pedido: as etapas viraram um caminho, com o tempo, as tentativas e o que cada uma fez. O que falta de você fica sempre no pé da tela, com o botão que resolve.
- Conexões: o Claude e o Codex conseguem ver os seus projetos e criar pedidos no Primorion. Aprovar e trazer para o projeto continua só com você.
- Conexões: “Ligar um banco” deixa o Claude Code consultar SQLite, PostgreSQL, MySQL e MariaDB, somente para leitura e com dados pessoais escondidos.
- Estúdio: quadro sem limite, em tela cheia. Puxe linhas de qualquer lado, arrume as setas à mão e exporte como imagem. O que você desenha fica guardado sozinho.
- Conversas: anexe imagens, PDF e textos, arrastando ou colando. A tela diz para quem o anexo vai e quais IAs leem imagem.
- IAs para conversar: use uma chave grátis da Groq, do Google ou da NVIDIA, ou o Ollama do seu computador. A chave fica cifrada pelo Windows.
- Projetos: “Novo projeto” começa do zero, e “Adicionar pasta que já existe” lê a pasta e diz o que achou, sem mudar nada. Cada projeto pode ter a própria imagem.
- Novo pedido: “Sugerir com a IA” lê o projeto, faz até três perguntas e propõe como saber que ficou pronto.
- Pedido: escolha quem trabalha em cada etapa, passe uma etapa para outra IA e escolha o limite: Econômico, Equilibrado ou Sem pressa.
- Biblioteca: Fluxos, Agentes, Skills, MCPs e Meus itens em um lugar só, com a explicação de cada um. O Estúdio fica só para desenhar.
- Erros e aprendizado: escreva uma regra, e os próximos pedidos já a levam. Dá para ver se o erro voltou.
- MCPs: 13 programas para conectar, como Neon, GitHub, Notion e Obsidian. Por enquanto a ligação é só testada: os agentes ainda não usam.
- Sons: um toque curto quando algo termina, precisa de você ou falha. Dá para desligar cada um.
- Temas: experimente por 15 segundos sem instalar, e crie o seu com enfeites e desenhos próprios. O menu recolhido também ganhou personagens.
- Canto da tela: tudo o que demora mostra o que está fazendo, há quanto tempo, e no fim diz se deu certo.
- Loja: agentes, skills e fluxos novos, como “Só planejamento” e “Capricho nas telas”.
- Início: “Desde a última vez” mostra o que terminou enquanto você estava fora.
- Cota de hoje: quanto cada IA conectada foi usada, em Configurações, IAs.
- Tema de Ano-novo: o ano que começa fica pendurado no fio de luzes do menu, com um Feliz Ano Novo na cidade e na abertura.

**Alterado**

- Menu: organizado em Trabalho e Criar, com a busca no alto. Ele recolhe, e a escolha fica.
- “Execuções” agora se chama “Pedidos”, em todas as telas. Nada do que você tinha mudou.
- Painel: a situação de cada projeto em palavras, e só conta como entrega o que você aprovou.
- Início: o que espera você vem primeiro, cada coisa com o motivo e o botão que resolve.
- Projeto: em Configurar, tudo muda na mesma tela, com Desfazer e Salvar no pé.
- Pedidos: se uma IA parar, o Primorion pergunta quem continua. Ele não troca sozinho.
- Configurações: o Diagnóstico foi refeito, com Windows e Linux separados e um botão que resolve cada falta.
- Aparência: tudo em uma página, com o tamanho da interface de 80% a 150% e a largura das telas.
- Perto do relógio: o clique direito abre uma janelinha do Primorion, com quem está trabalhando e o que espera você.
- Projetos: a ordem fica em uma lista só, “Ordenar por”.
- Clicar em um botão ou no texto não puxa mais a tela: quem rola é você.
- Temas animados e telas: o mesmo movimento, com muito menos trabalho para o computador.
- OpenRouter saiu, porque passou a pedir crédito para criar a chave. As conversas antigas continuam para ler.

**Corrigido**

- Instalador: não para mais quando o Claude, o Codex ou o VS Code estão ligados ao Primorion.
- Gemini: a ativação e a entrada na conta voltaram a funcionar com o programa novo do Google.
- Codex e Gemini não aparecem mais como “Não instalado” quando estão no computador.
- Pedidos: um pedido interrompido não fica mais preso, e o tempo com o programa fechado não conta como trabalho.
- Pedidos: um pedido não termina mais como concluído sem nenhum arquivo.
- Dados: abrir uma versão antiga ou outra pasta do código não troca nem apaga os seus dados.
- Backup: restaurar não deixa mais dois projetos na mesma pasta, e o seu nome volta junto.
- Estúdio: mover e dar zoom ficaram leves, e Desfazer não mexe mais em outra coisa.
- Conversas: trocar de conversa ou de IA não faz mais a caixa de escrever pular.
- Telas: não piscam nem andam para o lado ao trocar de aba, e as caixas abrem no meio.
- Um erro em um trabalho não fecha mais o programa com os outros rodando.

**Segurança**

- Senhas: o `.env`, as chaves e os bancos em arquivo ficam fora do Git e do que a IA recebe. Mais tipos de chave são reconhecidos e escondidos.
- Projetos: abrir um projeto baixado não roda mais nenhum programa que veio com ele.
- Conexões: nenhuma IA conectada aprova, apaga, instala ou mexe em contas e senhas. “Parar os agentes” recusa tudo na hora.
- Documentos: se outro programa mudar o arquivo enquanto você edita, o Primorion mostra a diferença, e você escolhe.
- Pedidos: os testes pedem o seu sim antes de rodar, e de novo se o comando mudar.
- Privacidade: a Ajuda diz tudo o que sai do computador, para quem e como desligar.

A lista completa, com cada detalhe, está em docs/novidades-0.35.0.md.