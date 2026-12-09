import AppError from '../errors/AppError.js';
import * as jogoRepository from '../repositories/jogoRepository.js';
import * as usuarioRepository from '../repositories/usuarioRepository.js';

function exigirObjeto(corpo) {
  if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw new AppError(400, 'Corpo da requisição deve ser um objeto JSON');
  }
  return corpo;
}

function exigirTexto(valor, campo, rotulo, maximo) {
  if (valor === undefined || valor === null || valor === '') {
    throw new AppError(400, `Campo obrigatório ausente: ${campo}`);
  }
  if (typeof valor !== 'string') {
    throw new AppError(400, `${rotulo} deve ser um texto`);
  }
  const texto = valor.trim();
  if (texto === '') {
    throw new AppError(400, `Campo obrigatório ausente: ${campo}`);
  }
  if (texto.length > maximo) {
    throw new AppError(400, `${rotulo} deve ter no máximo ${maximo} caracteres`);
  }
  return texto;
}

// Valida o corpo e devolve só os campos permitidos. Qualquer outra coisa que
// vier no JSON (id, usuarioId...) é ignorada: o dono vem do token, não do corpo.
function validarJogo(corpo) {
  const dados = exigirObjeto(corpo);

  const titulo = exigirTexto(dados.titulo, 'titulo', 'Título', 200);
  const plataforma = exigirTexto(dados.plataforma, 'plataforma', 'Plataforma', 100);

  let nota = null;
  if (dados.nota !== undefined && dados.nota !== null) {
    if (typeof dados.nota !== 'number' || !Number.isFinite(dados.nota)) {
      throw new AppError(400, 'Nota deve ser um número');
    }
    if (dados.nota < 0 || dados.nota > 10) {
      throw new AppError(400, 'Nota deve estar entre 0 e 10');
    }
    nota = dados.nota;
  }

  let zerado = false;
  if (dados.zerado !== undefined) {
    if (typeof dados.zerado !== 'boolean') {
      throw new AppError(400, 'Zerado deve ser verdadeiro ou falso');
    }
    zerado = dados.zerado;
  }

  return { titulo, plataforma, nota, zerado };
}

// O id chega como texto da URL. Algo que não é um inteiro positivo não pode
// existir no banco, então é tratado como "jogo não encontrado".
function buscarOuFalhar(idTexto) {
  const id = /^\d+$/.test(idTexto) ? Number(idTexto) : NaN;
  const jogo = Number.isSafeInteger(id) ? jogoRepository.findById(id) : undefined;
  if (!jogo) throw new AppError(404, 'Jogo não encontrado');
  return jogo;
}

export function listar() {
  return jogoRepository.findAll();
}

export function detalhar(id) {
  return buscarOuFalhar(id);
}

export function cadastrar(usuarioId, corpo) {
  const dados = validarJogo(corpo);

  // Token válido de usuário que não existe mais: 401, e não erro de FK (500).
  if (!usuarioRepository.findById(usuarioId)) {
    throw new AppError(401, 'Token ausente ou inválido');
  }

  return jogoRepository.create({ ...dados, usuarioId });
}

// Ordem das checagens: existe (404) -> é do usuário logado (403) -> dados válidos (400).
export function editar(id, usuarioId, corpo) {
  const jogo = buscarOuFalhar(id);

  if (jogo.usuarioId !== usuarioId) {
    throw new AppError(403, 'Sem permissão para alterar este jogo');
  }

  const dados = validarJogo(corpo);
  return jogoRepository.update(jogo.id, dados);
}

export function remover(id, usuarioId) {
  const jogo = buscarOuFalhar(id);

  if (jogo.usuarioId !== usuarioId) {
    throw new AppError(403, 'Sem permissão para remover este jogo');
  }

  jogoRepository.remove(jogo.id);
}
