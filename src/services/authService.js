import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import AppError from '../errors/AppError.js';
import * as usuarioRepository from '../repositories/usuarioRepository.js';

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Hash de mentira: no login com e-mail inexistente ainda gastamos o mesmo tempo
// de bcrypt, para não revelar (pelo tempo de resposta) quais e-mails existem.
const HASH_FALSO = bcrypt.hashSync('senha-que-ninguem-usa', 10);

// Cadastro e login conferem campos: a verificação é escrita uma vez só.
function exigir(dados, campos) {
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new AppError(400, 'Corpo da requisição deve ser um objeto JSON');
  }
  for (const campo of campos) {
    if (typeof dados[campo] !== 'string' || dados[campo].trim() === '') {
      throw new AppError(400, `Campo obrigatório ausente: ${campo}`);
    }
  }
}

export function cadastrar(dados) {
  exigir(dados, ['nome', 'email', 'senha']);
  const nome = dados.nome.trim();
  const email = dados.email.trim().toLowerCase();

  if (nome.length > 100) {
    throw new AppError(400, 'O nome deve ter no máximo 100 caracteres');
  }
  if (!EMAIL_VALIDO.test(email) || email.length > 254) {
    throw new AppError(400, 'Email inválido');
  }
  if (dados.senha.length < 6) {
    throw new AppError(400, 'A senha deve ter pelo menos 6 caracteres');
  }
  // O bcrypt ignora tudo depois de 72 bytes; melhor recusar do que truncar calado.
  if (Buffer.byteLength(dados.senha) > 72) {
    throw new AppError(400, 'A senha deve ter no máximo 72 bytes');
  }
  if (usuarioRepository.findByEmail(email)) {
    throw new AppError(400, 'Email já cadastrado');
  }

  const senhaHash = bcrypt.hashSync(dados.senha, 10);
  return usuarioRepository.create({ nome, email, senhaHash });
}

export function login(dados) {
  exigir(dados, ['email', 'senha']);

  const usuario = usuarioRepository.findByEmail(dados.email.trim().toLowerCase());
  const senhaConfere = bcrypt.compareSync(
    dados.senha,
    usuario ? usuario.senha_hash : HASH_FALSO
  );

  // Mesma mensagem para "e-mail não existe" e "senha errada".
  if (!usuario || !senhaConfere) {
    throw new AppError(401, 'Email ou senha inválidos');
  }

  const token = jwt.sign(
    { sub: String(usuario.id), nome: usuario.nome },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
  );
  return { token };
}

export function perfil(id) {
  const usuario = usuarioRepository.findById(id);
  // Token válido de um usuário que não existe mais (ex.: banco recriado):
  // a API não sabe quem é, então é 401.
  if (!usuario) {
    throw new AppError(401, 'Token ausente ou inválido');
  }
  return usuario;
}
