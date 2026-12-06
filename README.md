# Casa mágica

Vitrine estática para GitHub Pages. Os produtos públicos vêm das pastas em `produtos/`.

## Produtos e fotos

Cada pasta de produto contém `produto.txt` e as fotos. Use `nome=`, `preco=` e `descricao=`. Fotos com nomes `01.jpg`, `02.jpg` aparecem nessa ordem; pastas sem dados completos são ignoradas.

Para ajustar a capa da grade, acrescente opções ao `produto.txt`:

- `capa=02.jpg` escolhe a foto da grade.
- `corte=60,35` ajusta a posição horizontal e vertical da prévia, em porcentagem.
- `zoom=120` aproxima a prévia; o padrão é `100`.
- `ordem=03.jpg,01.jpg,02.jpg` define a ordem da galeria. As demais fotos vêm depois.

Edite `loja.txt` para cadastrar o número do WhatsApp.

## Publicação

Envie as alterações para `main`. O GitHub Actions gera o catálogo e publica a vitrine. Na primeira publicação, selecione **Settings → Pages → GitHub Actions** como origem.
