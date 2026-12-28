# Guarda de chaves

A regra, para as tres IAs e para quem mais escrever aqui: a chave fica no cofre do lugar que usa, e o codigo so tem o nome da variavel. Sempre.

- GitHub Actions: Secrets do repositorio, lido com `${{ secrets.NOME }}`.
- Railway e Vercel: variaveis do servico, lidas com `os.environ` ou `process.env`.
- Supabase: o cofre do banco (Vault), ou os segredos da funcao, lidos com `Deno.env.get`.
- n8n: credencial do proprio n8n. O fluxo exportado leva so o nome dela.

Endereco de webhook, link que abre sem senha e convite de grupo contam como chave.

## O que roda no GitHub, em cada push e em cada PR (`.github/workflows/secret-guard.yml`)

1. A guarda funciona: `test_check.py`, com valores inventados que tem de reprovar e textos limpos que tem de passar.
2. Em todos os commits novos, na mensagem deles, no nome dos arquivos, no titulo e no texto do PR: nenhuma chave, nenhum endereco secreto, nenhum valor fixo onde deveria ter uma variavel e nenhum arquivo que guarda chaves (`.env`, `.pem`, conta de servico). O que entrou e saiu entre dois commits ainda conta, porque continua no historico.
3. So variavel no codigo, nos arquivos como estao agora.

Diz o lugar e o tipo, e nunca o valor. Nome de arquivo com chave sai como `[nome retirado]`. Roda depois do envio: impede juntar, e nao a exposicao. O que impede o envio e o gancho, ligado uma vez em cada copia:

    git config core.hooksPath .github/secret-guard/hooks

Se a copia ja tem gancho (`git config core.hooksPath`, ou algum em `.git/hooks`), nao troque: junte. No gancho que ja existe, ponha uma linha que chama o daqui e para se ele recusar. O de envio recebe a lista de commits pela entrada, entao guarde e repasse:

    .github/secret-guard/hooks/pre-commit || exit 1                       # no pre-commit
    lista=$(cat); echo "$lista" | .github/secret-guard/hooks/pre-push "$1" || exit 1   # no pre-push

O gancho e uma camada a mais. Ele nao liga sozinho em copia nova, e quem quer pula. Olha o que esta preparado para o commit, e nao o arquivo no disco, e no envio compara com o lugar de destino.

## O que conta para juntar

O `secret-guard` roda com os arquivos do proprio PR. Por isso e um aviso cedo, e nao a barreira. A barreira e a `protegida/segredo`, do `protecao.yml` do padrao das IAs: roda o codigo da `main`, le o PR so de dentro do git (`check.py pr`), e o PR nao muda quem o julga. So passa a barrar depois que esta pasta e aquele fluxo estiverem na `main`, e a `main` exigir a checagem.

## Quando reprova

- Chave de verdade: tire, troque no servico de origem no mesmo dia e avise o dono, sem repetir o valor. Depois comece uma branch limpa, porque o historico guarda o valor.
- Exemplo: escreva so EXEMPLO no lugar do valor, ou deixe vazio. Se sobrar mais do que umas letras ao lado da palavra, recusa, ainda que sejam so letras.
- Valor inventado que precisa existir num teste: escreva em pedacos, ou ponha a marca dele (sha256) em `invented`, num PR so para isso. A lista da `main` tambem confere, entao a marca so vale depois de juntada.

## Uma lista so

`patterns.json` e a unica lista. Os cinco repositorios levam uma copia igual desta pasta: mudou em um, copiar para os outros.

## O que fica fora

A guarda e uma camada, e nao a prova de que nada escapou. Nao pega:

- Senha so de letras escrita num texto ou no codigo, e chave sem formato conhecido e sem o nome do lado.
- Valor padrao de verdade escrito dentro de uma variavel no codigo, como `${SENHA:-valor}` ou `os.environ.get("SENHA", "valor")`. Entra na segunda etapa, quando a checagem ficar obrigatoria.
- Chave codificada (base64) ou montada com pedacos na mesma linha.
- Imagem, audio e arquivo compactado.
- Endereco secreto de servico que nao esta na lista e que nao tem numero.
- O que for escrito fora do GitHub e da central.
- CPF, cartao e conta: so a central procura. Aqui vale a regra 9.
