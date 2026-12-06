# Casa mágica

Vitrine estática para GitHub Pages. O catálogo público é gerado a partir de `produtos/`; não usa backend.

## Cadastrar um produto público

1. Crie uma pasta, como `produtos/produto-18/`.
2. Crie `produto.txt` dentro dela, com `nome=`, `preco=` e `descricao=`.
3. Coloque as fotos na mesma pasta. Nomes como `01.jpg`, `02.jpg` mantêm a ordem.
4. Envie as alterações para a branch `main`. O GitHub Actions gera e publica o catálogo.

As pastas vazias são ignoradas. Um produto só entra na vitrine quando tem nome, preço positivo e pelo menos uma foto. O produto 1 já está preenchido como exemplo.

## Publicar

No repositório, selecione **Settings → Pages → GitHub Actions** como origem de publicação. Depois disso, cada envio para `main` atualiza o site.

O cadastro pela engrenagem continua salvando localmente neste navegador. Para que todas as visitantes vejam um produto, adicione os arquivos dele em `produtos/` e envie-os ao GitHub.

O botão **Backup** baixa o catálogo com as fotos em JSON. **Restaurar backup** recupera esse arquivo no navegador.
