# Guarda de chaves

A regra, para as tres IAs e para quem mais escrever aqui: a chave fica no cofre do lugar que usa, e o codigo so tem o nome da variavel. Sempre.

- GitHub Actions: Secrets do repositorio, lido com `${{ secrets.NOME }}`.
- Railway e Vercel: variaveis do servico, lidas com `os.environ` ou `process.env`.
- Supabase: o cofre do banco (Vault), ou os segredos da funcao, lidos com `Deno.env.get`.
- n8n: credencial do proprio n8n. O fluxo exportado leva so o nome dela.

Endereco de webhook, link que abre sem senha e convite de grupo contam como chave.

## O que roda no GitHub, em cada push e em cada PR (`.github/workflows/secret-guard.yml`)

1. A guarda funciona: `test_check.py`, com valores inventados que tem de reprovar e textos limpos que tem de passar.
2. Nenhuma chave e nenhum endereco secreto: todos os commits novos, o titulo e o texto do PR. O que foi tirado depois ainda conta, porque continua no historico.
3. So variavel no codigo: valor fixo onde deveria ter uma variavel, e arquivo que guarda chaves (`.env`, `.pem`, conta de servico).

Diz o lugar e o tipo, e nunca o valor. Roda depois do envio: impede juntar, e nao a exposicao. O que impede o envio e o gancho, ligado uma vez em cada copia:

    git config core.hooksPath .github/secret-guard/hooks

## Quando reprova

- Chave de verdade: tire, troque no servico de origem no mesmo dia e avise o dono, sem repetir o valor. Depois comece uma branch limpa, porque o historico guarda o valor.
- Exemplo: escreva EXEMPLO dentro do proprio valor, ou deixe vazio.

## Uma lista so

`patterns.json` e a unica lista. Os cinco repositorios levam uma copia igual desta pasta: mudou em um, copiar para os outros.

Nao pega: senha solta, sem formato conhecido e sem o nome do lado; imagem; o que for escrito fora do GitHub.
