import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const productsRoot = path.join(root, 'produtos');
const imageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

function parseProductText(text) {
  const fields = { nome: '', preco: '', descricao: '' };
  let activeField = '';

  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const equalsAt = line.indexOf('=');
    if (equalsAt >= 0) {
      const key = line.slice(0, equalsAt).trim().toLocaleLowerCase('pt-BR');
      if (Object.hasOwn(fields, key)) {
        activeField = key;
        fields[key] = line.slice(equalsAt + 1).trim();
      } else {
        activeField = '';
      }
    } else if (activeField === 'descricao' && line.trim()) {
      fields.descricao += `${fields.descricao ? '\n' : ''}${line.trim()}`;
    }
  }

  return fields;
}

function parsePrice(value) {
  const normalized = value.includes(',')
    ? value.replace(/\./g, '').replace(',', '.')
    : value;
  const price = Number(normalized);
  return Number.isFinite(price) && price > 0 ? price : null;
}

function encodePathSegment(value) {
  return encodeURIComponent(value).replaceAll("'", '%27');
}

const entries = await readdir(productsRoot, { withFileTypes: true });
const folders = entries.filter(entry => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
const catalog = [];

for (const folder of folders) {
  const folderPath = path.join(productsRoot, folder.name);
  let text;
  try {
    text = await readFile(path.join(folderPath, 'produto.txt'), 'utf8');
  } catch {
    continue;
  }

  const fields = parseProductText(text);
  const hasAnyData = Object.values(fields).some(value => value.trim());
  if (!hasAnyData) continue;

  const files = await readdir(folderPath, { withFileTypes: true });
  const imageFiles = files
    .filter(file => file.isFile() && imageExtensions.has(path.extname(file.name).toLowerCase()))
    .map(file => file.name)
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  const price = parsePrice(fields.preco.trim());

  if (!fields.nome.trim() || !price || imageFiles.length === 0) {
    throw new Error(`Confira nome, preço e fotos em produtos/${folder.name}/produto.txt`);
  }

  catalog.push({
    id: folder.name,
    name: fields.nome.trim(),
    price,
    description: fields.descricao.trim(),
    createdAt: 0,
    images: imageFiles.map(file => `./produtos/${encodePathSegment(folder.name)}/${encodePathSegment(file)}`)
  });
}

await writeFile(path.join(root, 'catalogo.js'), `window.CASA_CATALOG = ${JSON.stringify(catalog)};\n`, 'utf8');
process.stdout.write(`${catalog.length} produtos adicionados ao catálogo.\n`);
