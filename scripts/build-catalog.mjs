import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const productsRoot = path.join(root, 'produtos');
const imageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

function parseProductText(text) {
  const fields = { nome: '', preco: '', descricao: '', ordem: '', capa: '', corte: '', zoom: '' };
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
  const availableImages = files
    .filter(file => file.isFile() && imageExtensions.has(path.extname(file.name).toLowerCase()))
    .map(file => file.name)
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  const imageSet = new Set(availableImages);
  const requestedOrder = fields.ordem.split(',').map(value => value.trim()).filter(Boolean);
  const missingOrderImages = requestedOrder.filter(name => !imageSet.has(name));
  if (missingOrderImages.length) {
    throw new Error(`Confira a ordem das fotos em produtos/${folder.name}/produto.txt`);
  }
  const imageFiles = [...new Set(requestedOrder), ...availableImages.filter(name => !requestedOrder.includes(name))];
  const price = parsePrice(fields.preco.trim());

  if (!fields.nome.trim() || !price || imageFiles.length === 0) {
    throw new Error(`Confira nome, preço e fotos em produtos/${folder.name}/produto.txt`);
  }

  const coverName = fields.capa.trim() || imageFiles[0];
  if (!imageSet.has(coverName)) throw new Error(`Confira a foto de capa em produtos/${folder.name}/produto.txt`);
  const cropParts = fields.corte.trim() ? fields.corte.split(',').map(value => Number(value.trim())) : [50, 50];
  if (cropParts.length !== 2 || cropParts.some(value => !Number.isFinite(value) || value < 0 || value > 100)) {
    throw new Error(`Confira o corte em produtos/${folder.name}/produto.txt`);
  }
  const zoom = fields.zoom.trim() ? Number(fields.zoom.trim()) : 100;
  if (!Number.isFinite(zoom) || zoom < 100 || zoom > 300) {
    throw new Error(`Confira o zoom em produtos/${folder.name}/produto.txt`);
  }

  catalog.push({
    id: folder.name,
    name: fields.nome.trim(),
    price,
    description: fields.descricao.trim(),
    createdAt: 0,
    cover: `./produtos/${encodePathSegment(folder.name)}/${encodePathSegment(coverName)}`,
    cropX: cropParts[0],
    cropY: cropParts[1],
    coverZoom: zoom,
    images: imageFiles.map(file => `./produtos/${encodePathSegment(folder.name)}/${encodePathSegment(file)}`)
  });
}

let whatsapp = '';
try {
  const settingsText = await readFile(path.join(root, 'loja.txt'), 'utf8');
  const phoneLine = settingsText.replace(/^\uFEFF/, '').split(/\r?\n/).find(line => line.trim().toLowerCase().startsWith('whatsapp='));
  whatsapp = phoneLine ? phoneLine.slice(phoneLine.indexOf('=') + 1).trim() : '';
} catch {
  // A blank WhatsApp setting keeps the header icon as a placeholder.
}

await writeFile(path.join(root, 'catalogo.js'), `window.CASA_CATALOG = ${JSON.stringify(catalog)};\nwindow.CASA_STORE = ${JSON.stringify({ whatsapp })};\n`, 'utf8');
process.stdout.write(`${catalog.length} produtos adicionados ao catálogo.\n`);
