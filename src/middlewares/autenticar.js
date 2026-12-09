import jwt from 'jsonwebtoken';
import AppError from '../errors/AppError.js';

// Exige "Authorization: Bearer <token>" e guarda quem é o usuário em req.usuario.
// O id do dono vem SEMPRE daqui, nunca do corpo da requisição.
export default function autenticar(req, res, next) {
  const [tipo, token] = (req.headers.authorization ?? '').split(' ');

  if (tipo !== 'Bearer' || !token) {
    throw new AppError(401, 'Token ausente ou inválido');
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new AppError(401, 'Token ausente ou inválido');
  }

  const id = Number(payload.sub);
  if (!Number.isInteger(id)) {
    throw new AppError(401, 'Token ausente ou inválido');
  }

  req.usuario = { id, nome: payload.nome };
  next();
}
