# Baixa automática: o programa que lê o Gmail

## O que ele faz

Três vezes por dia, olha os e-mails de **Pix enviado** do C6 no marcador **Comprovantes** dos últimos 14 dias.
Só manda para o Corban os Pix feitos para **recebedores cadastrados**. Os outros não saem do seu Gmail.
De uma pessoa vai só o nome: CPF, chave Pix, agência e conta nunca são enviados.
Quem decide se dá baixa é o Corban, não este programa.
O e-mail de **Pix recebido** chega com o mesmo assunto: o programa deixa de lado, sem aviso. A exceção é dinheiro vindo
de um **recebedor cadastrado**: aí ele avisa, porque pode ser um pagamento voltando.

Ele **só lê** o Gmail: não envia, não apaga e não muda nada. Mesmo assim, o Google vai pedir permissão para
"ler, escrever, enviar e excluir e-mails", porque não oferece uma permissão só de leitura para este tipo de programa.

## Antes de começar

No Corban já publicado:

1. **Cadastros › Recebedores do Pix** (administrador): escolha a conta bancária, o grupo do Telegram e deixe em **Ensaio**.
   Preencha o número do grupo: **sem ele o Ensaio não avisa nada**. O robô e o número do Telegram são preparados
   junto com quem publica o sistema.
2. **Configuração › API**: crie uma chave com o uso **Comprovantes (baixa automática)**. Copie na hora: ela aparece uma vez.
   Não mande a chave para ninguém, nem em conversa.

No Gmail: o filtro que põe os e-mails do C6 no marcador **Comprovantes** precisa existir.

## Instalar (uma vez só)

1. Entre em <https://script.google.com> com a conta que recebe os e-mails do banco. Clique em **Novo projeto**
   e dê o nome `Corban comprovantes`.
2. No arquivo `Código.gs`, apague tudo e cole o conteúdo de `Code.js`.
3. Clique em **+** ao lado de "Arquivos", escolha **Script**, dê o nome `Leitor` e cole o conteúdo de `Leitor.js`.
4. Em **Configurações do projeto** (engrenagem), marque **Mostrar arquivo de manifesto "appsscript.json"**.
   Volte ao editor, abra `appsscript.json` e troque tudo pelo conteúdo do arquivo de mesmo nome.
5. Ainda em **Configurações do projeto**, em **Propriedades do script**, adicione:
   - `CORBAN_URL`: o endereço do Corban, começando com `https://`, sem nada depois do nome do site;
   - `CORBAN_KEY`: a chave que você copiou.
6. Clique no arquivo **Código.gs** (a lista de funções mostra só as do arquivo aberto), escolha **listarRecebedores**
   e clique em **Executar**. O Google pede a autorização.
   Como o programa é seu, aparece o aviso de "app não verificado": clique em **Avançado** e siga para o projeto.
7. Olhe o **Registro de execução**: ali está quem recebeu Pix nos últimos 60 dias. Nada foi enviado ao Corban.
   Cadastre em **Recebedores do Pix** só os fornecedores que têm conta a pagar. De empresa, preencha o **CNPJ**:
   o banco às vezes encurta o nome.
   Se aparecer "E-mails do C6 que o programa não lê", copie essas linhas e mostre para quem cuida do sistema.
8. Ainda em **Código.gs**, escolha **rodar** e clique em **Executar** para o primeiro teste. No Ensaio, o aviso chega no Telegram e
   nada é gravado.
9. Escolha **criarGatilho** e clique em **Executar**. Pronto: ele passa a rodar sozinho.
10. Opcional: em **Acionadores** (relógio), edite cada um para **notificar imediatamente** em caso de falha.

## Ensaio antes de valer

Deixe em **Ensaio** por pelo menos 1 semana ou 10 comprovantes e confira se o que o Telegram diz que faria está certo.

**Ainda não passe para Valendo:** o programa não reconhece Pix **devolvido**, porque falta um exemplo desse e-mail.

## Quando chega um e-mail de erro do Google

O programa para de propósito e o Google avisa você. A mensagem diz o motivo:

| Mensagem fala em | O que fazer |
|---|---|
| chave recusada | criar outra chave e trocar `CORBAN_KEY` |
| mensalidade em atraso | regularizar a mensalidade |
| falta configurar | conferir a conta bancária em Recebedores do Pix |
| entrou Pix de recebedor cadastrado | abrir o e-mail; se for devolução e a conta estiver paga no Corban, nos três pontinhos (⋯) da conta usar **Desfazer baixa** |
| texto que o programa não conhece | abrir o e-mail daquele dia e hora; dar a baixa à mão se for o caso; mostrar o texto a quem cuida do sistema |
| remetente ou assunto diferente | abrir o e-mail daquele dia e hora: pode ser Pix **devolvido**; mostrar a quem cuida do sistema |
| nenhum e-mail do C6 nos últimos 7 dias | se você fez Pix, conferir o filtro do Gmail e o marcador **Comprovantes** |
| sem a assinatura do banco | **desconfie**: pode ser e-mail falso. Não clique em nada dele |
| o sistema não aceitou | dar a baixa à mão e avisar quem cuida do sistema |

Cada e-mail problemático é avisado uma vez só.

## Desligar

Apague os três **Acionadores** no Google (o programa para de rodar). Em caso de dúvida sobre a chave, revogue-a também
em **Configuração › API**; só revogar a chave, sem apagar os acionadores, gera um aviso de erro a cada rodada.
