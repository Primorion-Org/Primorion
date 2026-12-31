# Privacidade

O Primorion roda no seu computador. Ele não tem cadastro, não tem servidor próprio e não recebe os seus dados.

## O que fica no computador

Projetos, pedidos, conversas, resultados e preferências ficam em `%LOCALAPPDATA%\AgentHarness`. As chaves que você preenche nos MCPs e nas IAs por chave ficam na mesma pasta, cifradas pelo Windows para o seu usuário. A senha das suas contas de IA fica com o programa de cada IA: o Primorion não a lê nem guarda.

## O que sai, para quem e quando

| Quando | Vai para | O que vai |
| --- | --- | --- |
| Uma IA trabalha ou conversa | A empresa da IA que você escolheu: Anthropic, OpenAI, Google, ou opencode e quem hospeda o modelo escolhido | O seu pedido e as partes do projeto que ela lê, pela conta que você tem com aquela empresa |
| Você conversa com uma IA por chave | Groq, Google (AI Studio) ou NVIDIA | A conversa e o que você anexar nela (imagem, só se o modelo lê). Um resumo do projeto (documentos principais e nomes das pastas) só depois do seu "sim", projeto por projeto. Elas não abrem a pasta |
| Você conversa com um modelo do Ollama | Ninguém: ele roda neste computador | Nada. Baixar um modelo fala com ollama.com |
| Outra IA sua consulta o Primorion pela conexão que você criou (MCP do Primorion) | A empresa dessa outra IA | O que ela ler por ali: projetos, pedidos e resultados |
| O programa instalado procura versão nova, ao abrir e de hora em hora | GitHub | Só a pergunta. Dá para desligar em Configurações |
| Você clica para procurar atualizações das ferramentas | nodejs.org, npm, GitHub, Microsoft e go.dev | O nome da ferramenta |
| Você instala uma ferramenta ou uma IA | O site oficial dela | O pedido de baixar |
| Você conecta ou testa um MCP | O serviço que você escolheu | A chave que você preencheu |
| Os testes do seu projeto rodam | Depende do seu projeto | O que os comandos dele fizerem. Eles rodam no seu computador, com o seu acesso e com internet, inclusive o código que a IA acabou de escrever |
| A janela do programa abre | Microsoft | O componente que desenha a janela (WebView2) é do Windows: ele se atualiza sozinho e pode enviar dados de diagnóstico, conforme as configurações do seu Windows |

Como em qualquer acesso à internet, quem recebe vê também o endereço da sua conexão. O que cada empresa faz com o que recebe está nas regras dela.

## Qual IA recebe

- **Na conversa**, responde a IA que você escolheu. Se ela não puder responder (limite, conta), o Primorion não passa a conversa para outra: ele diz o motivo e espera você. Se você escolher outra, tudo o que foi dito naquela conversa passa a ir para a empresa da nova, e a tela avisa antes de enviar. As imagens e os PDFs de antes não vão junto: só vai o que você anexar de novo. Ao lado de cada anexo, a tela diz para quem ele vai.
- **Em um pedido**, podem trabalhar todas as IAs que você liberou para projetos, em Configurações, IAs. A revisão costuma ir de propósito para uma IA diferente da que escreveu. Liberar uma IA para projetos quer dizer que ela pode receber qualquer projeto em que você permitiu IAs.

## O que as empresas guardam, e onde mudar

O Primorion não controla isso. Vale a regra de cada empresa para a sua conta, e ela pode mudar: confira na página oficial.

- **Anthropic (Claude Code):** em contas pessoais, guarda por 30 dias, ou por até 5 anos e usa para treinar modelos se a opção de melhoria de modelos da sua conta estiver ligada. Muda em claude.ai, Configurações, Privacidade.
- **OpenAI (Codex):** em planos pessoais, o conteúdo pode ser usado para treinar se você não desligar. Muda nos controles de dados da sua conta do ChatGPT.
- **Google (Gemini, pelo Antigravity):** os termos dizem que as interações podem ser vistas por pessoas do Google e usadas para melhorar produtos, salvo ajuste seu. Muda nas configurações do Antigravity.
- **opencode:** depende do modelo. Alguns modelos grátis guardam e usam o que recebem. Veja a regra do modelo antes de escolher.

## Números de uso dos programas das IAs

Além do seu pedido, os programas das IAs costumam enviar às empresas deles números de uso e relatórios de erro. O Primorion pede que não enviem, onde o programa tem essa opção:

- **Claude Code:** o Primorion abre o programa com o envio de números de uso, relatórios de erro e pesquisas desligado, e com a publicação de artefatos desligada.
- **Codex:** o Primorion abre o programa com os números de uso e o envio de avaliações desligados.
- **Gemini (Antigravity):** a escolha fica na sua conta do Google, e não em uma opção que o Primorion possa passar. Desligue em "Enable Telemetry", nas configurações do Antigravity.
- **opencode:** não encontramos na documentação dele uma opção para desligar. Não sabemos dizer o que ele envia.

Isso vale para o que o Primorion abre. O programa da IA aberto por você, fora do Primorion, segue as suas próprias configurações.

## O que o Primorion deixa de fora

Arquivos que costumam guardar senhas, como `.env`, chaves e `credentials.json`, não vão para a cópia em que as IAs trabalham. Bancos de dados em arquivo (`.sqlite`, `.db`) e arquivos com nome de cópia de dados (`dump.sql`, `backup.sql`, `clientes.csv`) também ficam fora, porque costumam ter dados de outras pessoas. O pedido e a conversa mostram o que ficou de fora. O reconhecimento é pelo nome do arquivo e pelo formato das chaves mais conhecidas. Uma senha escrita no meio do código ou em um arquivo de configuração comum (como `appsettings.json` ou `application.properties`), ou dados pessoais em um arquivo com outro nome, podem passar.

Nas conversas, os arquivos de configuração que podem ter uma senha no meio, como `appsettings.json`, `application.properties`, `database.yml` e `docker-compose.yml`, vão com os valores das senhas trocados por `[REDIGIDO]`. Nos pedidos eles vão inteiros, porque a IA precisa rodar e mudar o projeto: prefira guardar a senha no `.env`.

## Os limites desta proteção

A página do Primorion só abre com um endereço que serve uma vez, dado pelo próprio programa. Isso impede outra pessoa ou outro programa de entrar só pedindo a página. Não impede um programa mal-intencionado que já rode com o seu usuário, porque ele alcança tudo o que você alcança, inclusive o navegador e a pasta de dados. Os testes do seu projeto também rodam com o seu acesso e com internet, fora da cópia em que as IAs ficam presas. Por isso o Primorion pede a sua autorização antes do primeiro teste de cada pedido, em qualquer ritmo, e de novo se o comando mudar.

As pastas temporárias em que um pedido fica enquanto a IA trabalha são apagadas no fim. Se o programa fechar no meio, as que sobrarem saem em uma abertura seguinte, quando já tiverem mais de um dia.

## Ver, levar e apagar

- **Ver:** está tudo nas telas do programa.
- **Levar:** Configurações, Backup.
- **Apagar:** ao desinstalar, marque a opção de apagar os dados, ou apague a pasta acima com o Primorion fechado. O que já foi enviado a uma empresa de IA se apaga na conta que você tem com ela.

## Sua parte

- O Primorion é para maiores de 18 anos, que é a idade mais alta pedida pelas IAs que ele conduz. Valem também as regras de cada IA que você usar.
- Se o projeto tem dados de outras pessoas (clientes, cadastros), enviar isso a uma empresa de IA, em geral fora do Brasil, é decisão e responsabilidade sua, pela LGPD.
- O programa é grátis, de código aberto (licença MIT) e oferecido como está, sem garantia. Confira o resultado antes de usar.
- O Primorion não é afiliado à Anthropic, à OpenAI nem ao Google.

Dúvidas: https://github.com/Primorion-Org/Primorion/issues
